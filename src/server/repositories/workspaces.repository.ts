import { and, asc, desc, eq, ne, sql, type SQL } from "drizzle-orm";
import type { PgDatabase, PgExecutor } from "@/db/pg";
import {
  workspaces,
  users,
  userPreferences,
  type User,
  type Workspace,
  type WORKSPACE_PERSONAS,
} from "@/db/pg/schema";
import {
  conflictError,
  notFoundError,
  validationError,
} from "@/lib/http/errors";
import type { WorkspaceSummaryDTO } from "@/types/studyflow";
import { getPgErrorCode, PG_ERROR_CODES } from "./pg-errors";

export type WorkspacePersona = (typeof WORKSPACE_PERSONAS)[number];

export interface CreateWorkspaceInput {
  name: string;
  slug: string;
  persona: WorkspacePersona;
  timezone?: string;
  displayName?: string;
}

export interface UpdateWorkspacePatch {
  name?: string;
  persona?: WorkspacePersona;
  timezone?: string;
  personaConfig?: Record<string, unknown>;
}

export function toWorkspaceSummaryDTO(row: Workspace): WorkspaceSummaryDTO {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    persona: row.persona,
    timezone: row.timezone,
    isDefault: row.isDefault,
    createdAt: row.createdAt.getTime(),
  };
}

export interface ActiveWorkspaceWithOwner {
  workspaceId: string;
  userId: string;
  workspaceName: string;
  persona: WorkspacePersona;
  timezone: string;
  ownerEmail: string;
  ownerFullName: string | null;
}

export async function listAllWorkspaces(
  db: PgExecutor
): Promise<Workspace[]> {
  return db.select().from(workspaces).orderBy(asc(workspaces.createdAt));
}

/**
 * Single-query active workspace loader for Cloud Cron jobs (avoids N+1 user lookups
 * and skips suspended/deleted accounts).
 */
export async function listActiveWorkspacesWithOwners(
  db: PgExecutor,
  options?: { workspaceId?: string }
): Promise<ActiveWorkspaceWithOwner[]> {
  const conditions: SQL[] = [eq(users.status, "active")];
  if (options?.workspaceId) {
    conditions.push(eq(workspaces.id, options.workspaceId));
  }

  return db
    .select({
      workspaceId: workspaces.id,
      userId: workspaces.userId,
      workspaceName: workspaces.name,
      persona: workspaces.persona,
      timezone: workspaces.timezone,
      ownerEmail: users.email,
      ownerFullName: users.fullName,
    })
    .from(workspaces)
    .innerJoin(users, eq(workspaces.userId, users.id))
    .where(and(...conditions))
    .orderBy(asc(workspaces.createdAt));
}

export async function listUserWorkspaces(
  db: PgExecutor,
  userId: string
): Promise<Workspace[]> {
  return db
    .select()
    .from(workspaces)
    .where(eq(workspaces.userId, userId))
    .orderBy(desc(workspaces.isDefault), asc(workspaces.createdAt));
}

export async function countUserWorkspaces(
  db: PgExecutor,
  userId: string
): Promise<number> {
  const rows = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(workspaces)
    .where(eq(workspaces.userId, userId));

  return rows[0]?.total ?? 0;
}

export async function findOwnedWorkspaceById(
  db: PgExecutor,
  userId: string,
  workspaceId: string
): Promise<Workspace | null> {
  const rows = await db
    .select()
    .from(workspaces)
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.userId, userId)))
    .limit(1);

  return rows[0] ?? null;
}

/**
 * Single-query read-only fast-path loader for `resolveWorkspaceContextForUser`.
 * Eliminates write transactions & 6+ sequential Postgres roundtrips on already-bootstrapped users
 * while preserving exact Zero-IDOR ownership semantics.
 */
export async function findUserWithWorkspaceForAuth(
  db: PgExecutor,
  userId: string,
  requestedWorkspaceId?: string | null
): Promise<{ user: User; workspace: Workspace | null } | null> {
  const joinCondition = requestedWorkspaceId
    ? and(
        eq(workspaces.userId, users.id),
        eq(workspaces.id, requestedWorkspaceId)
      )
    : eq(workspaces.userId, users.id);

  const baseQuery = db
    .select({
      user: users,
      workspace: workspaces,
    })
    .from(users)
    .leftJoin(workspaces, joinCondition)
    .where(eq(users.id, userId));

  const rows = requestedWorkspaceId
    ? await baseQuery.limit(1)
    : await baseQuery
        .orderBy(desc(workspaces.isDefault), asc(workspaces.createdAt))
        .limit(1);

  const row = rows[0];
  if (!row) return null;
  return {
    user: row.user,
    workspace: row.workspace ?? null,
  };
}

export async function findDefaultWorkspaceForUser(
  db: PgExecutor,
  userId: string
): Promise<Workspace | null> {
  const rows = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.userId, userId))
    .orderBy(desc(workspaces.isDefault), asc(workspaces.createdAt))
    .limit(1);

  return rows[0] ?? null;
}

export async function updateWorkspaceTimezone(
  db: PgExecutor,
  userId: string,
  workspaceId: string,
  timezone: string
): Promise<Workspace | null> {
  return updateOwnedWorkspace(db, userId, workspaceId, { timezone });
}

export async function updateOwnedWorkspace(
  db: PgExecutor,
  userId: string,
  workspaceId: string,
  patch: UpdateWorkspacePatch
): Promise<Workspace | null> {
  const updateSet: Partial<typeof workspaces.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (patch.name !== undefined) {
    updateSet.name = patch.name.trim();
  }
  if (patch.persona !== undefined) {
    updateSet.persona = patch.persona;
  }
  if (patch.timezone !== undefined) {
    updateSet.timezone = patch.timezone.trim();
  }
  if (patch.personaConfig !== undefined) {
    updateSet.personaConfig = patch.personaConfig;
  }

  const rows = await db
    .update(workspaces)
    .set(updateSet)
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.userId, userId)))
    .returning();

  return rows[0] ?? null;
}

export async function createWorkspaceForUser(
  db: PgDatabase,
  userId: string,
  input: CreateWorkspaceInput
): Promise<Workspace> {
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(eq(workspaces.userId, userId))
        .limit(1);

      const [created] = await tx
        .insert(workspaces)
        .values({
          userId,
          name: input.name,
          slug: input.slug,
          persona: input.persona,
          timezone: input.timezone ?? "Asia/Ho_Chi_Minh",
          isDefault: existing.length === 0,
        })
        .returning();

      await tx
        .insert(userPreferences)
        .values({
          userId,
          workspaceId: created.id,
          displayName: input.displayName ?? "Người dùng",
        })
        .onConflictDoNothing({ target: userPreferences.workspaceId });

      return created;
    });
  } catch (err: unknown) {
    if (getPgErrorCode(err) === PG_ERROR_CODES.UNIQUE_VIOLATION) {
      throw conflictError("Workspace slug đã tồn tại trong tài khoản của bạn.");
    }
    throw err;
  }
}

export async function deleteOwnedWorkspaceAtomic(
  db: PgDatabase,
  userId: string,
  workspaceId: string
): Promise<{ deleted: Workspace; fallbackWorkspace: Workspace }> {
  return db.transaction(async (tx) => {
    const ownedRows = await tx
      .select()
      .from(workspaces)
      .where(and(eq(workspaces.id, workspaceId), eq(workspaces.userId, userId)))
      .limit(1);

    const target = ownedRows[0];
    if (!target) {
      throw notFoundError("Không tìm thấy không gian làm việc yêu cầu.");
    }

    const otherWorkspaces = await tx
      .select()
      .from(workspaces)
      .where(and(eq(workspaces.userId, userId), ne(workspaces.id, workspaceId)))
      .orderBy(desc(workspaces.isDefault), asc(workspaces.createdAt));

    if (otherWorkspaces.length === 0) {
      throw validationError(
        "Không thể xóa không gian làm việc duy nhất còn lại của tài khoản."
      );
    }

    const [deleted] = await tx
      .delete(workspaces)
      .where(and(eq(workspaces.id, workspaceId), eq(workspaces.userId, userId)))
      .returning();

    if (!deleted) {
      throw notFoundError("Không tìm thấy không gian làm việc yêu cầu.");
    }

    let fallbackWorkspace = otherWorkspaces[0];
    if (deleted.isDefault && !fallbackWorkspace.isDefault) {
      const [promoted] = await tx
        .update(workspaces)
        .set({ isDefault: true, updatedAt: new Date() })
        .where(
          and(
            eq(workspaces.id, fallbackWorkspace.id),
            eq(workspaces.userId, userId)
          )
        )
        .returning();
      if (promoted) {
        fallbackWorkspace = promoted;
      }
    }

    return { deleted, fallbackWorkspace };
  });
}
