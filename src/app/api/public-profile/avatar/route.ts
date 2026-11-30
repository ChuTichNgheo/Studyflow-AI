import { getPgDb } from "@/db/pg";
import { validationError } from "@/lib/http/errors";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import {
  getPublicProfileByWorkspace,
  updatePublicProfileAvatarInWorkspace,
} from "@/server/repositories/public-profiles.repository";
import {
  deleteWorkspaceAssetsAndReleaseQuota,
  rollbackUploadedWorkspaceMedia,
  uploadWorkspaceMedia,
} from "@/server/services/media.service";
import {
  ensureDraftPublicProfileForAvatar,
  toOwnerPublicProfileDTO,
} from "@/server/services/public-portfolio.service";

const ROUTE = "/api/public-profile/avatar";

export async function POST(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  let userId: string | undefined;
  let workspaceId: string | undefined;

  try {
    const ctx = await requireWorkspaceContext(request);
    userId = ctx.userId;
    workspaceId = ctx.workspaceId;

    const formData = await request.formData().catch(() => null);
    const file = formData?.get("file");
    if (!(file instanceof File)) {
      throw validationError("Vui lòng chọn tệp ảnh đại diện hợp lệ (PNG/JPEG/WebP).");
    }

    const pgDb = getPgDb();
    const uploaded = await uploadWorkspaceMedia(pgDb, ctx, {
      file,
      category: "avatars",
      allowedKinds: ["image"],
    });

    try {
      const { profile, previousAvatarAssetKey } =
        await ensureDraftPublicProfileForAvatar(pgDb, ctx, uploaded.assetKey);

      if (
        previousAvatarAssetKey &&
        previousAvatarAssetKey !== uploaded.assetKey
      ) {
        await deleteWorkspaceAssetsAndReleaseQuota(
          pgDb,
          ctx.workspaceId,
          [{ assetKey: previousAvatarAssetKey, assetSizeBytes: null }],
          ctx.requestId
        );
      }

      logEvent({
        level: "info",
        requestId: ctx.requestId,
        route: `POST ${ROUTE}`,
        userId,
        workspaceId,
        status: 200,
        latencyMs: Date.now() - startedAtMs,
      });

      return okResponse(
        {
          profile,
          storageQuota: uploaded.storageQuota,
        },
        { requestId: ctx.requestId }
      );
    } catch (err) {
      await rollbackUploadedWorkspaceMedia(
        pgDb,
        ctx.workspaceId,
        uploaded,
        ctx.requestId
      );
      throw err;
    }
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `POST ${ROUTE}`,
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}

export async function DELETE(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  let userId: string | undefined;
  let workspaceId: string | undefined;

  try {
    const ctx = await requireWorkspaceContext(request);
    userId = ctx.userId;
    workspaceId = ctx.workspaceId;

    const pgDb = getPgDb();
    const existing = await getPublicProfileByWorkspace(pgDb, ctx.workspaceId);
    if (!existing) {
      return okResponse({ profile: null }, { requestId: ctx.requestId });
    }

    const previousKey = existing.avatarAssetKey;
    const updated = await updatePublicProfileAvatarInWorkspace(
      pgDb,
      ctx.workspaceId,
      null
    );

    if (previousKey) {
      await deleteWorkspaceAssetsAndReleaseQuota(
        pgDb,
        ctx.workspaceId,
        [{ assetKey: previousKey, assetSizeBytes: null }],
        ctx.requestId
      );
    }

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: `DELETE ${ROUTE}`,
      userId,
      workspaceId,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse(
      { profile: updated ? toOwnerPublicProfileDTO(updated) : null },
      { requestId: ctx.requestId }
    );
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `DELETE ${ROUTE}`,
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}
