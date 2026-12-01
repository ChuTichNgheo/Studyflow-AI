import { and, desc, eq, ne, sql } from "drizzle-orm";
import type { User as SupabaseAuthUser } from "@supabase/supabase-js";
import type { PgDatabase } from "@/db/pg";
import {
  users,
  workspaces,
  userPreferences,
  type User,
  type Workspace,
} from "@/db/pg/schema";

export interface AuthUserProfile {
  id: string;
  email: string;
  fullName?: string | null;
  avatarUrl?: string | null;
}

export interface BootstrapResult {
  user: User;
  defaultWorkspace: Workspace;
  bootstrapped: boolean;
}

export function extractAuthUserProfile(
  authUser: SupabaseAuthUser
): AuthUserProfile {
  const meta = (authUser.user_metadata ?? {}) as Record<string, unknown>;
  const fullNameRaw =
    typeof meta.full_name === "string"
      ? meta.full_name
      : typeof meta.name === "string"
        ? meta.name
        : null;
  const avatarRaw =
    typeof meta.avatar_url === "string"
      ? meta.avatar_url
      : typeof meta.picture === "string"
        ? meta.picture
        : null;

  return {
    id: authUser.id,
    email: (authUser.email ?? `${authUser.id}@placeholder.local`).toLowerCase(),
    fullName: fullNameRaw?.trim() || null,
    avatarUrl: avatarRaw?.trim() || null,
  };
}

export function parseAdminBootstrapEmails(
  rawValue: string | undefined = process.env.ADMIN_BOOTSTRAP_EMAILS
): Set<string> {
  if (!rawValue) return new Set();
  return new Set(
    rawValue
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter((item) => item.length > 3 && item.includes("@"))
  );
}

export function isBootstrapAdminEmail(
  email: string,
  rawEnv: string | undefined = process.env.ADMIN_BOOTSTRAP_EMAILS
): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return parseAdminBootstrapEmails(rawEnv).has(normalized);
}

/**
 * Concurrency-safe, idempotent bootstrap for first-time authenticated users.
 * Guarantees 1 `users` row, >= 1 default `workspaces` row, and 1 `user_preferences` row.
 */
export async function ensureUserAndDefaultWorkspace(
  db: PgDatabase,
  authUser: AuthUserProfile
): Promise<BootstrapResult> {
  const normalizedEmail = authUser.email.toLowerCase();
  const shouldElevateToAdmin = isBootstrapAdminEmail(normalizedEmail);

  return db.transaction(async (tx) => {
    // Handle the case where a user was deleted & recreated in Supabase Auth with the
    // same email (new UUID). Supabase Auth guarantees unique emails in auth.users, so
    // any stale public.users row holding this email under a different UUID is archived
    // non-destructively to free users_email_uq while keeping tenant isolation strict.
    const conflictingRows = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, normalizedEmail), ne(users.id, authUser.id)));

    for (const stale of conflictingRows) {
      await tx
        .update(users)
        .set({
          email: `archived+${stale.id}+${normalizedEmail}`,
          status: "deleted",
          updatedAt: new Date(),
        })
        .where(eq(users.id, stale.id));
    }

    const [upsertedUser] = await tx
      .insert(users)
      .values({
        id: authUser.id,
        email: normalizedEmail,
        fullName: authUser.fullName ?? null,
        avatarUrl: authUser.avatarUrl ?? null,
        role: shouldElevateToAdmin ? "admin" : "user",
      })
      .onConflictDoUpdate({
        target: users.id,
        set: {
          email: normalizedEmail,
          fullName: sql`COALESCE(${users.fullName}, EXCLUDED.full_name)`,
          avatarUrl: sql`COALESCE(${users.avatarUrl}, EXCLUDED.avatar_url)`,
          ...(shouldElevateToAdmin ? { role: "admin" as const } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();

    const existingWorkspaces = await tx
      .select()
      .from(workspaces)
      .where(eq(workspaces.userId, upsertedUser.id))
      .orderBy(desc(workspaces.isDefault))
      .limit(1);

    let defaultWorkspace = existingWorkspaces[0];
    let bootstrapped = false;

    if (!defaultWorkspace) {
      const inserted = await tx
        .insert(workspaces)
        .values({
          userId: upsertedUser.id,
          name: "Không gian học tập",
          slug: "default",
          persona: "student",
          timezone: "Asia/Ho_Chi_Minh",
          isDefault: true,
        })
        .onConflictDoNothing({
          target: [workspaces.userId, workspaces.slug],
        })
        .returning();

      if (inserted[0]) {
        defaultWorkspace = inserted[0];
        bootstrapped = true;
      } else {
        const refetched = await tx
          .select()
          .from(workspaces)
          .where(eq(workspaces.userId, upsertedUser.id))
          .orderBy(desc(workspaces.isDefault))
          .limit(1);
        defaultWorkspace = refetched[0];
      }
    }

    if (!defaultWorkspace) {
      throw new Error("Failed to bootstrap default workspace for user.");
    }

    await tx
      .insert(userPreferences)
      .values({
        userId: upsertedUser.id,
        workspaceId: defaultWorkspace.id,
        displayName: upsertedUser.fullName || "Người dùng",
      })
      .onConflictDoNothing({ target: userPreferences.workspaceId });

    return {
      user: upsertedUser,
      defaultWorkspace,
      bootstrapped,
    };
  });
}
