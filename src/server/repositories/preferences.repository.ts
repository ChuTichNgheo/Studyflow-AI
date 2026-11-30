import { and, eq } from "drizzle-orm";
import type { PgExecutor } from "@/db/pg";
import { userPreferences, type UserPreference } from "@/db/pg/schema";

export interface UpdatePreferencesPatch {
  displayName?: string;
  sleepStart?: string;
  sleepEnd?: string;
  preferredSlots?: string[];
  defaultSessionMinutes?: number;
  maxDailyStudyMinutes?: number;
  breakMinutes?: number;
  remindBeforeMinutes?: number;
  morningBriefTime?: string;
  eveningCheckinTime?: string;
}

export async function getPreferencesByWorkspace(
  db: PgExecutor,
  workspaceId: string
): Promise<UserPreference | null> {
  const rows = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.workspaceId, workspaceId))
    .limit(1);

  return rows[0] ?? null;
}

export async function getOrCreatePreferencesForWorkspace(
  db: PgExecutor,
  workspaceId: string,
  userId: string
): Promise<UserPreference> {
  const existing = await getPreferencesByWorkspace(db, workspaceId);
  if (existing) return existing;

  await db
    .insert(userPreferences)
    .values({
      userId,
      workspaceId,
    })
    .onConflictDoNothing({ target: userPreferences.workspaceId });

  const created = await getPreferencesByWorkspace(db, workspaceId);
  if (!created) {
    throw new Error("Unable to initialize workspace preferences.");
  }
  return created;
}

export async function getPreferencesByIdInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  preferenceId: string
): Promise<UserPreference | null> {
  const rows = await db
    .select()
    .from(userPreferences)
    .where(
      and(
        eq(userPreferences.id, preferenceId),
        eq(userPreferences.workspaceId, workspaceId)
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

export async function updatePreferencesByWorkspace(
  db: PgExecutor,
  workspaceId: string,
  patch: UpdatePreferencesPatch
): Promise<UserPreference | null> {
  const rows = await db
    .update(userPreferences)
    .set({
      ...patch,
      updatedAt: new Date(),
    })
    .where(eq(userPreferences.workspaceId, workspaceId))
    .returning();

  return rows[0] ?? null;
}

export async function updatePreferencesByIdInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  preferenceId: string,
  patch: UpdatePreferencesPatch
): Promise<UserPreference | null> {
  const rows = await db
    .update(userPreferences)
    .set({
      ...patch,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(userPreferences.id, preferenceId),
        eq(userPreferences.workspaceId, workspaceId)
      )
    )
    .returning();

  return rows[0] ?? null;
}
