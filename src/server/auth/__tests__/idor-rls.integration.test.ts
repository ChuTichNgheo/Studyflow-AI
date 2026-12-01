import { existsSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "@/db/pg/schema";
import { ApiError } from "@/lib/http/errors";
import { ensureUserAndDefaultWorkspace } from "../bootstrap";
import { resolveWorkspaceContextForUser } from "../workspace-context";
import {
  createWorkspaceForUser,
  findOwnedWorkspaceById,
} from "@/server/repositories/workspaces.repository";
import {
  getPreferencesByWorkspace,
  getPreferencesByIdInWorkspace,
  updatePreferencesByIdInWorkspace,
} from "@/server/repositories/preferences.repository";

if (existsSync(".env.local") && typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // Optional local env
  }
}

const PG_URL =
  process.env.DATABASE_URL && /^postgres(ql)?:\/\//i.test(process.env.DATABASE_URL)
    ? process.env.DATABASE_URL
    : null;

const EXPECTED_17_TABLES = [
  "ai_usage_logs",
  "chat_messages",
  "fixed_blocks",
  "goals",
  "graduation_milestones",
  "notification_logs",
  "public_profiles",
  "push_subscriptions",
  "study_sessions",
  "subject_items",
  "subjects",
  "tasks",
  "user_ai_keys",
  "user_preferences",
  "users",
  "workspace_quotas",
  "workspaces",
];

describe.skipIf(!PG_URL)(
  "Live Supabase Postgres: RLS Hardening, IDOR Matrix & Zero-Overlap Integration",
  () => {
    let client: ReturnType<typeof postgres>;
    let db: PostgresJsDatabase<typeof schema>;
    const createdUserIds: string[] = [];

    const userAId = crypto.randomUUID();
    const userBId = crypto.randomUUID();
    const userAEmail = `idor-a-${userAId.slice(0, 8)}@test.invalid`;
    const userBEmail = `idor-b-${userBId.slice(0, 8)}@test.invalid`;

    beforeAll(() => {
      client = postgres(PG_URL!, { prepare: false, max: 5 });
      db = drizzle(client, { schema });
      createdUserIds.push(userAId, userBId);
    });

    afterAll(async () => {
      try {
        if (createdUserIds.length > 0) {
          await db
            .delete(schema.users)
            .where(inArray(schema.users.id, createdUserIds));
        }
      } finally {
        await client.end({ timeout: 5 });
      }
    });

    it("verifies 17/17 tables exist with RLS enabled and zero privileges for anon/authenticated", async () => {
      const tableRows = await client<{ tablename: string; rowsecurity: boolean }[]>`
        SELECT tablename, rowsecurity
        FROM pg_tables
        WHERE schemaname = 'public'
        ORDER BY tablename
      `;

      const names = tableRows.map((r) => r.tablename);
      for (const expected of EXPECTED_17_TABLES) {
        expect(names, `Missing table ${expected}`).toContain(expected);
        const row = tableRows.find((r) => r.tablename === expected);
        expect(row?.rowsecurity, `RLS disabled on ${expected}`).toBe(true);
      }

      const privRows = await client<
        {
          tablename: string;
          anon_any: boolean;
          auth_any: boolean;
        }[]
      >`
        SELECT
          tablename,
          (
            has_table_privilege('anon', 'public.' || quote_ident(tablename), 'SELECT')
            OR has_table_privilege('anon', 'public.' || quote_ident(tablename), 'INSERT')
            OR has_table_privilege('anon', 'public.' || quote_ident(tablename), 'UPDATE')
            OR has_table_privilege('anon', 'public.' || quote_ident(tablename), 'DELETE')
          ) AS anon_any,
          (
            has_table_privilege('authenticated', 'public.' || quote_ident(tablename), 'SELECT')
            OR has_table_privilege('authenticated', 'public.' || quote_ident(tablename), 'INSERT')
            OR has_table_privilege('authenticated', 'public.' || quote_ident(tablename), 'UPDATE')
            OR has_table_privilege('authenticated', 'public.' || quote_ident(tablename), 'DELETE')
          ) AS auth_any
        FROM pg_tables
        WHERE schemaname = 'public'
      `;

      for (const expected of EXPECTED_17_TABLES) {
        const p = privRows.find((r) => r.tablename === expected);
        expect(p?.anon_any, `Role anon still has privileges on ${expected}`).toBe(
          false
        );
        expect(
          p?.auth_any,
          `Role authenticated still has privileges on ${expected}`
        ).toBe(false);
      }

      // Live role-switch enforcement check
      await expect(
        client.begin(async (tx) => {
          await tx.unsafe("SET LOCAL ROLE anon");
          await tx.unsafe("SELECT count(*) FROM public.workspaces");
        })
      ).rejects.toThrow(/permission denied/i);

      await expect(
        client.begin(async (tx) => {
          await tx.unsafe("SET LOCAL ROLE authenticated");
          await tx.unsafe("SELECT count(*) FROM public.users");
        })
      ).rejects.toThrow(/permission denied/i);
    }, 20000);

    it("handles 5 concurrent first-login bootstrap calls cleanly with zero duplicates", async () => {
      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          ensureUserAndDefaultWorkspace(db, {
            id: userAId,
            email: userAEmail,
            fullName: "User A",
          })
        )
      );

      const wsIds = new Set(results.map((r) => r.defaultWorkspace.id));
      expect(wsIds.size).toBe(1);

      const userWsCount = await db
        .select({ c: sql<number>`count(*)::int` })
        .from(schema.workspaces)
        .where(inArray(schema.workspaces.userId, [userAId]));
      expect(userWsCount[0]?.c).toBe(1);

      const pref = await getPreferencesByWorkspace(
        db,
        results[0].defaultWorkspace.id
      );
      expect(pref).not.toBeNull();
      expect(pref?.displayName).toBe("User A");
    }, 20000);

    it("enforces complete IDOR Matrix: User A cannot read, switch to, enumerate, or mutate User B resources", async () => {
      const bootA = await ensureUserAndDefaultWorkspace(db, {
        id: userAId,
        email: userAEmail,
        fullName: "User A",
      });
      const bootB = await ensureUserAndDefaultWorkspace(db, {
        id: userBId,
        email: userBEmail,
        fullName: "User B Secret",
      });

      const wsA2 = await createWorkspaceForUser(db, userAId, {
        name: "Work Space A2",
        slug: "work-a2",
        persona: "pro",
        displayName: "User A Pro",
      });

      // 1. User A can access own workspaces A1 & A2
      const ctxA1 = await resolveWorkspaceContextForUser(
        db,
        { id: userAId, email: userAEmail },
        { requestedWorkspaceId: bootA.defaultWorkspace.id }
      );
      expect(ctxA1.workspaceId).toBe(bootA.defaultWorkspace.id);
      expect(ctxA1.persona).toBe("student");

      const ctxA2 = await resolveWorkspaceContextForUser(
        db,
        { id: userAId, email: userAEmail },
        { requestedWorkspaceId: wsA2.id }
      );
      expect(ctxA2.workspaceId).toBe(wsA2.id);
      expect(ctxA2.persona).toBe("pro");

      // 2. User A requesting User B's workspaceId MUST throw 404 NOT_FOUND (never 403)
      try {
        await resolveWorkspaceContextForUser(
          db,
          { id: userAId, email: userAEmail },
          { requestedWorkspaceId: bootB.defaultWorkspace.id }
        );
        expect.fail("Expected 404 NOT_FOUND for cross-tenant workspaceId");
      } catch (err) {
        expect(err).toBeInstanceOf(ApiError);
        expect((err as ApiError).status).toBe(404);
        expect((err as ApiError).code).toBe("NOT_FOUND");
      }

      // 3. Malformed workspaceId also returns 404 NOT_FOUND
      await expect(
        resolveWorkspaceContextForUser(
          db,
          { id: userAId, email: userAEmail },
          { requestedWorkspaceId: "not-a-valid-uuid" }
        )
      ).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });

      // 4. Repository ownership check denies cross-tenant lookup
      const crossWs = await findOwnedWorkspaceById(
        db,
        userAId,
        bootB.defaultWorkspace.id
      );
      expect(crossWs).toBeNull();

      // 5. User A cannot read or mutate User B's user_preferences even if knowing preferenceId
      const prefB = await getPreferencesByWorkspace(
        db,
        bootB.defaultWorkspace.id
      );
      expect(prefB).not.toBeNull();

      const crossReadPref = await getPreferencesByIdInWorkspace(
        db,
        ctxA1.workspaceId,
        prefB!.id
      );
      expect(crossReadPref).toBeNull();

      const crossMutatePref = await updatePreferencesByIdInWorkspace(
        db,
        ctxA1.workspaceId,
        prefB!.id,
        { displayName: "HACKED BY A" }
      );
      expect(crossMutatePref).toBeNull();

      const verifyPrefB = await getPreferencesByWorkspace(
        db,
        bootB.defaultWorkspace.id
      );
      expect(verifyPrefB?.displayName).toBe("User B Secret");

      // 6. DB-level Composite FK blocks linking Task in Workspace B to Goal in Workspace A
      const [goalA] = await db
        .insert(schema.goals)
        .values({
          userId: userAId,
          workspaceId: ctxA1.workspaceId,
          title: "Goal A",
          deadlineAt: new Date(Date.now() + 86_400_000 * 7),
        })
        .returning();

      await expect(
        db.insert(schema.tasks).values({
          userId: userBId,
          workspaceId: bootB.defaultWorkspace.id,
          goalId: goalA.id,
          title: "Cross-tenant attack task",
          estimatedMinutes: 60,
        })
      ).rejects.toThrow();
    }, 20000);

    it("enforces Postgres btree_gist Zero-Overlap constraint on scheduled study_sessions", async () => {
      const bootA = await ensureUserAndDefaultWorkspace(db, {
        id: userAId,
        email: userAEmail,
      });
      const bootB = await ensureUserAndDefaultWorkspace(db, {
        id: userBId,
        email: userBEmail,
      });

      const [goalA] = await db
        .insert(schema.goals)
        .values({
          userId: userAId,
          workspaceId: bootA.defaultWorkspace.id,
          title: "Overlap Test Goal A",
          deadlineAt: new Date("2026-12-20T12:00:00Z"),
        })
        .returning();

      const [taskA] = await db
        .insert(schema.tasks)
        .values({
          userId: userAId,
          workspaceId: bootA.defaultWorkspace.id,
          goalId: goalA.id,
          title: "Task A",
          estimatedMinutes: 120,
        })
        .returning();

      const [goalB] = await db
        .insert(schema.goals)
        .values({
          userId: userBId,
          workspaceId: bootB.defaultWorkspace.id,
          title: "Overlap Test Goal B",
          deadlineAt: new Date("2026-12-20T12:00:00Z"),
        })
        .returning();

      const [taskB] = await db
        .insert(schema.tasks)
        .values({
          userId: userBId,
          workspaceId: bootB.defaultWorkspace.id,
          goalId: goalB.id,
          title: "Task B",
          estimatedMinutes: 60,
        })
        .returning();

      // Session 1: 19:00-20:00 UTC in Workspace A -> ALLOWED
      await db.insert(schema.studySessions).values({
        userId: userAId,
        workspaceId: bootA.defaultWorkspace.id,
        goalId: goalA.id,
        taskId: taskA.id,
        startAt: new Date("2026-12-01T19:00:00Z"),
        endAt: new Date("2026-12-01T20:00:00Z"),
        status: "scheduled",
      });

      // Overlapping Session: 19:30-20:30 UTC in Workspace A -> MUST FAIL (study_sessions_no_overlap_excl)
      await expect(
        db.insert(schema.studySessions).values({
          userId: userAId,
          workspaceId: bootA.defaultWorkspace.id,
          goalId: goalA.id,
          taskId: taskA.id,
          startAt: new Date("2026-12-01T19:30:00Z"),
          endAt: new Date("2026-12-01T20:30:00Z"),
          status: "scheduled",
        })
      ).rejects.toThrow();

      // Back-to-back Session: 20:00-21:00 UTC in Workspace A -> ALLOWED (half-open [start, end))
      await expect(
        db.insert(schema.studySessions).values({
          userId: userAId,
          workspaceId: bootA.defaultWorkspace.id,
          goalId: goalA.id,
          taskId: taskA.id,
          startAt: new Date("2026-12-01T20:00:00Z"),
          endAt: new Date("2026-12-01T21:00:00Z"),
          status: "scheduled",
        })
      ).resolves.toBeDefined();

      // Same 19:00-20:00 slot in Workspace B -> ALLOWED (isolated per workspace)
      await expect(
        db.insert(schema.studySessions).values({
          userId: userBId,
          workspaceId: bootB.defaultWorkspace.id,
          goalId: goalB.id,
          taskId: taskB.id,
          startAt: new Date("2026-12-01T19:00:00Z"),
          endAt: new Date("2026-12-01T20:00:00Z"),
          status: "scheduled",
        })
      ).resolves.toBeDefined();
    }, 20000);

    it("handles recreated Supabase Auth user with same email (new UUID) without 23505 conflict or cross-tenant leak", async () => {
      const oldUserId = crypto.randomUUID();
      const newUserId = crypto.randomUUID();
      const sharedEmail = `recreated-${crypto.randomUUID().slice(0, 8)}@example.com`;

      try {
        const firstBoot = await ensureUserAndDefaultWorkspace(db, {
          id: oldUserId,
          email: sharedEmail,
          fullName: "Old Auth User",
        });

        // Recreated in Supabase Auth with a new UUID for the same email
        const secondBoot = await ensureUserAndDefaultWorkspace(db, {
          id: newUserId,
          email: sharedEmail,
          fullName: "New Auth User",
        });

        expect(secondBoot.user.id).toBe(newUserId);
        expect(secondBoot.user.email).toBe(sharedEmail);
        expect(secondBoot.defaultWorkspace.id).not.toBe(
          firstBoot.defaultWorkspace.id
        );

        // Old row is archived non-destructively and new user cannot access old workspace
        const [archivedOld] = await db
          .select()
          .from(schema.users)
          .where(eq(schema.users.id, oldUserId));
        expect(archivedOld?.status).toBe("deleted");
        expect(archivedOld?.email).toContain("archived+");

        const crossCheck = await findOwnedWorkspaceById(
          db,
          newUserId,
          firstBoot.defaultWorkspace.id
        );
        expect(crossCheck).toBeNull();
      } finally {
        await db
          .delete(schema.users)
          .where(inArray(schema.users.id, [oldUserId, newUserId]));
      }
    }, 20000);
  }
);
