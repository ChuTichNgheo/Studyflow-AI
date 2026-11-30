import { getPlanWorkspaceLimit } from "@/config/ai-plans";
import {
  getPersonaConfig,
  isValidIanaTimezone,
  slugifyWorkspaceName,
  type PersonaId,
} from "@/config/personas";
import type { PgDatabase } from "@/db/pg";
import {
  notFoundError,
  quotaExceededError,
  validationError,
} from "@/lib/http/errors";
import type { WorkspaceContext } from "@/server/auth/workspace-context";
import {
  getOrCreateGraduationMilestonesForWorkspace,
  reseedUntouchedMilestonesForPersona,
} from "@/server/repositories/graduation.repository";
import { updatePreferencesByWorkspace } from "@/server/repositories/preferences.repository";
import { getPublicProfileByWorkspace } from "@/server/repositories/public-profiles.repository";
import { listSubjectItemsByWorkspace } from "@/server/repositories/subject-items.repository";
import {
  completeUserOnboarding,
  findUserById,
  toCurrentUserSummaryDTO,
} from "@/server/repositories/users.repository";
import {
  countUserWorkspaces,
  createWorkspaceForUser,
  deleteOwnedWorkspaceAtomic,
  findOwnedWorkspaceById,
  listUserWorkspaces,
  toWorkspaceSummaryDTO,
  updateOwnedWorkspace,
} from "@/server/repositories/workspaces.repository";
import { deleteWorkspaceAssetsAndReleaseQuota } from "@/server/services/media.service";
import type {
  CurrentUserSummaryDTO,
  WorkspaceSummaryDTO,
} from "@/types/studyflow";

export interface CreateWorkspaceServiceInput {
  name: string;
  slug?: string;
  persona: PersonaId;
  timezone?: string;
}

export interface UpdateWorkspaceServiceInput {
  name?: string;
  persona?: PersonaId;
  timezone?: string;
}

export interface CompleteOnboardingServiceInput {
  persona: PersonaId;
  workspaceName?: string;
  displayName?: string;
  timezone?: string;
  skip?: boolean;
}

export async function createWorkspaceWithLimitCheck(
  db: PgDatabase,
  ctx: Pick<WorkspaceContext, "userId" | "plan">,
  input: CreateWorkspaceServiceInput
): Promise<{
  workspace: WorkspaceSummaryDTO;
  workspaces: WorkspaceSummaryDTO[];
  maxWorkspaces: number;
}> {
  const maxWorkspaces = getPlanWorkspaceLimit(ctx.plan);
  const currentCount = await countUserWorkspaces(db, ctx.userId);
  if (currentCount >= maxWorkspaces) {
    throw quotaExceededError(
      `Gói hiện tại cho phép tối đa ${maxWorkspaces} không gian làm việc. Hãy xóa bớt hoặc nâng cấp gói.`
    );
  }

  const timezone = (input.timezone ?? "Asia/Ho_Chi_Minh").trim();
  if (!isValidIanaTimezone(timezone)) {
    throw validationError(`Múi giờ không hợp lệ: ${timezone}`);
  }

  const user = await findUserById(db, ctx.userId);
  const resolvedSlug = input.slug?.trim()
    ? input.slug.trim().toLowerCase()
    : slugifyWorkspaceName(
        input.name,
        getPersonaConfig(input.persona).defaultWorkspaceSlug
      );

  const created = await createWorkspaceForUser(db, ctx.userId, {
    name: input.name.trim(),
    slug: resolvedSlug,
    persona: input.persona,
    timezone,
    displayName: user?.fullName || "Người dùng",
  });

  await getOrCreateGraduationMilestonesForWorkspace(
    db,
    created.id,
    ctx.userId,
    created.persona
  );

  const all = await listUserWorkspaces(db, ctx.userId);
  return {
    workspace: toWorkspaceSummaryDTO(created),
    workspaces: all.map(toWorkspaceSummaryDTO),
    maxWorkspaces,
  };
}

export async function updateWorkspaceSettings(
  db: PgDatabase,
  ctx: Pick<WorkspaceContext, "userId">,
  targetWorkspaceId: string,
  patch: UpdateWorkspaceServiceInput
): Promise<{
  workspace: WorkspaceSummaryDTO;
  workspaces: WorkspaceSummaryDTO[];
}> {
  const existing = await findOwnedWorkspaceById(
    db,
    ctx.userId,
    targetWorkspaceId
  );
  if (!existing) {
    throw notFoundError("Không tìm thấy không gian làm việc yêu cầu.");
  }

  if (patch.timezone !== undefined && !isValidIanaTimezone(patch.timezone)) {
    throw validationError(`Múi giờ không hợp lệ: ${patch.timezone}`);
  }

  const updated = await updateOwnedWorkspace(db, ctx.userId, targetWorkspaceId, {
    name: patch.name,
    persona: patch.persona,
    timezone: patch.timezone,
  });

  if (!updated) {
    throw notFoundError("Không tìm thấy không gian làm việc yêu cầu.");
  }

  if (patch.persona && patch.persona !== existing.persona) {
    await reseedUntouchedMilestonesForPersona(
      db,
      updated.id,
      ctx.userId,
      patch.persona
    );
  }

  const all = await listUserWorkspaces(db, ctx.userId);
  return {
    workspace: toWorkspaceSummaryDTO(updated),
    workspaces: all.map(toWorkspaceSummaryDTO),
  };
}

export async function deleteWorkspaceWithCleanup(
  db: PgDatabase,
  ctx: Pick<WorkspaceContext, "userId" | "requestId">,
  targetWorkspaceId: string
): Promise<{
  deletedWorkspaceId: string;
  fallbackWorkspace: WorkspaceSummaryDTO;
  workspaces: WorkspaceSummaryDTO[];
  cleanedMediaCount: number;
}> {
  const existing = await findOwnedWorkspaceById(
    db,
    ctx.userId,
    targetWorkspaceId
  );
  if (!existing) {
    throw notFoundError("Không tìm thấy không gian làm việc yêu cầu.");
  }

  // Thu thập danh sách assetKey (subject_items + public_profiles avatar) trước khi xóa cascade DB
  const [itemsInWorkspace, publicProfileInWorkspace] = await Promise.all([
    listSubjectItemsByWorkspace(db, targetWorkspaceId),
    getPublicProfileByWorkspace(db, targetWorkspaceId),
  ]);
  const assetsToDelete: Array<{
    assetKey: string | null;
    assetSizeBytes: number | null;
  }> = itemsInWorkspace
    .filter((item) => Boolean(item.assetKey))
    .map((item) => ({
      assetKey: item.assetKey,
      assetSizeBytes: item.assetSizeBytes,
    }));

  if (publicProfileInWorkspace?.avatarAssetKey) {
    assetsToDelete.push({
      assetKey: publicProfileInWorkspace.avatarAssetKey,
      assetSizeBytes: null,
    });
  }

  const { deleted, fallbackWorkspace } = await deleteOwnedWorkspaceAtomic(
    db,
    ctx.userId,
    targetWorkspaceId
  );

  // Chỉ xóa R2 object SAU KHI transaction DB đã commit thành công
  let cleanedMediaCount = 0;
  if (assetsToDelete.length > 0) {
    const cleanup = await deleteWorkspaceAssetsAndReleaseQuota(
      db,
      deleted.id,
      assetsToDelete,
      ctx.requestId
    );
    cleanedMediaCount = cleanup.deletedCount;
  }

  const all = await listUserWorkspaces(db, ctx.userId);
  return {
    deletedWorkspaceId: deleted.id,
    fallbackWorkspace: toWorkspaceSummaryDTO(fallbackWorkspace),
    workspaces: all.map(toWorkspaceSummaryDTO),
    cleanedMediaCount,
  };
}

export async function completeOnboardingForUser(
  db: PgDatabase,
  ctx: Pick<WorkspaceContext, "userId" | "workspaceId">,
  input: CompleteOnboardingServiceInput
): Promise<{
  user: CurrentUserSummaryDTO;
  activeWorkspace: WorkspaceSummaryDTO;
  workspaces: WorkspaceSummaryDTO[];
}> {
  const currentWorkspace = await findOwnedWorkspaceById(
    db,
    ctx.userId,
    ctx.workspaceId
  );
  if (!currentWorkspace) {
    throw notFoundError("Không tìm thấy không gian làm việc yêu cầu.");
  }

  if (input.timezone !== undefined && !isValidIanaTimezone(input.timezone)) {
    throw validationError(`Múi giờ không hợp lệ: ${input.timezone}`);
  }

  let activeWorkspace = currentWorkspace;

  if (!input.skip) {
    const personaConfig = getPersonaConfig(input.persona);
    const nextName =
      input.workspaceName?.trim() ||
      (currentWorkspace.persona !== input.persona
        ? personaConfig.defaultWorkspaceName
        : currentWorkspace.name);

    const updatedWs = await updateOwnedWorkspace(
      db,
      ctx.userId,
      currentWorkspace.id,
      {
        name: nextName,
        persona: input.persona,
        timezone: input.timezone ?? currentWorkspace.timezone,
      }
    );

    if (updatedWs) {
      activeWorkspace = updatedWs;
    }

    if (input.displayName?.trim()) {
      await updatePreferencesByWorkspace(db, activeWorkspace.id, {
        displayName: input.displayName.trim(),
      });
    }

    if (input.persona !== currentWorkspace.persona) {
      await reseedUntouchedMilestonesForPersona(
        db,
        activeWorkspace.id,
        ctx.userId,
        input.persona
      );
    }
  }

  const updatedUser = await completeUserOnboarding(db, ctx.userId, {
    fullName: input.skip ? undefined : input.displayName,
  });

  if (!updatedUser) {
    throw notFoundError("Không tìm thấy hồ sơ người dùng.");
  }

  const all = await listUserWorkspaces(db, ctx.userId);
  return {
    user: toCurrentUserSummaryDTO(updatedUser),
    activeWorkspace: toWorkspaceSummaryDTO(activeWorkspace),
    workspaces: all.map(toWorkspaceSummaryDTO),
  };
}
