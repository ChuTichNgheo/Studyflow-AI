import { eq } from "drizzle-orm";
import type { PgExecutor } from "@/db/pg";
import { users, type User } from "@/db/pg/schema";
import type { CurrentUserSummaryDTO } from "@/types/studyflow";

export function toCurrentUserSummaryDTO(row: User): CurrentUserSummaryDTO {
  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    avatarUrl: row.avatarUrl,
    role: row.role,
    plan: row.plan,
    onboardingCompletedAt: row.onboardingCompletedAt
      ? row.onboardingCompletedAt.getTime()
      : null,
  };
}

export async function findUserById(
  db: PgExecutor,
  userId: string
): Promise<User | null> {
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return rows[0] ?? null;
}

export async function completeUserOnboarding(
  db: PgExecutor,
  userId: string,
  patch?: {
    fullName?: string | null;
    completedAt?: Date;
  }
): Promise<User | null> {
  const now = patch?.completedAt ?? new Date();
  const updateSet: Partial<typeof users.$inferInsert> = {
    onboardingCompletedAt: now,
    updatedAt: now,
  };

  if (patch?.fullName !== undefined) {
    const trimmed = patch.fullName?.trim() || null;
    if (trimmed) {
      updateSet.fullName = trimmed;
    }
  }

  const rows = await db
    .update(users)
    .set(updateSet)
    .where(eq(users.id, userId))
    .returning();

  return rows[0] ?? null;
}
