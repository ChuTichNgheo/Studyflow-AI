import crypto from "node:crypto";
import { existsSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inArray } from "drizzle-orm";
import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "@/db/pg/schema";
import { ensureUserAndDefaultWorkspace } from "@/server/auth/bootstrap";
import { resolveWorkspaceContextForUser } from "@/server/auth/workspace-context";
import { getOrCreateGraduationMilestonesForWorkspace } from "@/server/repositories/graduation.repository";
import {
  createSubjectInWorkspace,
  listSubjectsWithItemsByWorkspace,
} from "@/server/repositories/subjects.repository";
import { findUserById } from "@/server/repositories/users.repository";
import { listUserWorkspaces } from "@/server/repositories/workspaces.repository";
import {
  completeOnboardingForUser,
  createWorkspaceWithLimitCheck,
  deleteWorkspaceWithCleanup,
  updateWorkspaceSettings,
} from "@/server/services/workspace.service";

if (existsSync(".env.local") && typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // Optional local env
  }
}

const DATABASE_URL = process.env.DATABASE_URL?.trim();
const describeLive = DATABASE_URL ? describe : describe.skip;

describeLive(
  "Phase 7: Adaptive Persona, Onboarding & Multi-Workspace Isolation — Live Supabase Postgres",
  () => {
    let sqlClient: postgres.Sql;
    let db: PostgresJsDatabase<typeof schema>;
    const createdUserIds: string[] = [];

    beforeAll(() => {
      sqlClient = postgres(DATABASE_URL!, {
        max: 3,
        prepare: false,
        max_pipeline: 1,
      });
      db = drizzle(sqlClient, { schema });
    });

    afterAll(async () => {
      if (createdUserIds.length > 0) {
        await db
          .delete(schema.users)
          .where(inArray(schema.users.id, createdUserIds));
      }
      await sqlClient.end({ timeout: 5 });
    });

    it("completes first-time onboarding, switches untouched default milestones to chosen persona, and isolates multiple workspaces", async () => {
      const userAId = crypto.randomUUID();
      const userBId = crypto.randomUUID();
      createdUserIds.push(userAId, userBId);

      const authA = {
        id: userAId,
        email: `phase7-a-${userAId.slice(0, 8)}@example.test`,
        fullName: "Phase 7 User A",
      };
      const authB = {
        id: userBId,
        email: `phase7-b-${userBId.slice(0, 8)}@example.test`,
        fullName: "Phase 7 User B",
      };

      const bootA = await ensureUserAndDefaultWorkspace(db, authA);
      const bootB = await ensureUserAndDefaultWorkspace(db, authB);

      expect(bootA.user.onboardingCompletedAt).toBeNull();
      expect(bootA.defaultWorkspace.persona).toBe("student");

      // Simulate HomePage seeding student milestones before onboarding runs
      const beforeOnboardMilestones =
        await getOrCreateGraduationMilestonesForWorkspace(
          db,
          bootA.defaultWorkspace.id,
          userAId,
          "student"
        );
      expect(beforeOnboardMilestones.map((m) => m.key)).toContain(
        "community_service"
      );

      // 1. Complete onboarding choosing "pro" persona
      const onboarded = await completeOnboardingForUser(
        db,
        {
          userId: userAId,
          workspaceId: bootA.defaultWorkspace.id,
        },
        {
          persona: "pro",
          workspaceName: "Freelance Studio",
          displayName: "Minh Pro",
          timezone: "Asia/Tokyo",
        }
      );

      expect(onboarded.user.onboardingCompletedAt).not.toBeNull();
      expect(onboarded.activeWorkspace.persona).toBe("pro");
      expect(onboarded.activeWorkspace.name).toBe("Freelance Studio");
      expect(onboarded.activeWorkspace.timezone).toBe("Asia/Tokyo");

      const persistedUserA = await findUserById(db, userAId);
      expect(persistedUserA?.onboardingCompletedAt).toBeInstanceOf(Date);

      // Untouched default milestones were cleanly swapped to Pro Career milestones
      const proMilestones = await getOrCreateGraduationMilestonesForWorkspace(
        db,
        bootA.defaultWorkspace.id,
        userAId,
        "pro"
      );
      expect(proMilestones.map((m) => m.key)).toContain("flagship_projects");
      expect(proMilestones.map((m) => m.key)).not.toContain(
        "community_service"
      );

      // 2. Create 3 more workspaces (student, educator, team) -> reaches Free limit (4/4)
      const wsStudent = await createWorkspaceWithLimitCheck(
        db,
        { userId: userAId, plan: "free" },
        {
          name: "Đại học LHU",
          persona: "student",
          timezone: "Asia/Ho_Chi_Minh",
        }
      );
      const wsEducator = await createWorkspaceWithLimitCheck(
        db,
        { userId: userAId, plan: "free" },
        {
          name: "Khoa CNTT",
          persona: "educator",
          timezone: "Asia/Ho_Chi_Minh",
        }
      );
      const wsTeam = await createWorkspaceWithLimitCheck(
        db,
        { userId: userAId, plan: "free" },
        {
          name: "Startup Core",
          persona: "team",
          timezone: "UTC",
        }
      );

      expect(wsTeam.workspaces).toHaveLength(4);
      expect(wsTeam.maxWorkspaces).toBe(4);

      // 5th workspace on free plan must fail with 402 QUOTA_EXCEEDED
      await expect(
        createWorkspaceWithLimitCheck(
          db,
          { userId: userAId, plan: "free" },
          { name: "Extra Workspace", persona: "pro" }
        )
      ).rejects.toMatchObject({
        code: "QUOTA_EXCEEDED",
        status: 402,
      });

      // 3. Multi-workspace data isolation within the SAME user account
      await createSubjectInWorkspace(db, bootA.defaultWorkspace.id, userAId, {
        name: "Client Alpha Project",
      });
      await createSubjectInWorkspace(db, wsStudent.workspace.id, userAId, {
        name: "Toán rời rạc",
      });

      const proSubjects = await listSubjectsWithItemsByWorkspace(
        db,
        bootA.defaultWorkspace.id
      );
      const studentSubjects = await listSubjectsWithItemsByWorkspace(
        db,
        wsStudent.workspace.id
      );

      expect(proSubjects.map((s) => s.name)).toEqual(["Client Alpha Project"]);
      expect(studentSubjects.map((s) => s.name)).toEqual(["Toán rời rạc"]);

      // 4. Zero-IDOR: User B cannot resolve, update, or delete User A's workspaces (always 404)
      await expect(
        resolveWorkspaceContextForUser(db, authB, {
          requestedWorkspaceId: wsStudent.workspace.id,
        })
      ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });

      await expect(
        updateWorkspaceSettings(
          db,
          { userId: userBId },
          wsEducator.workspace.id,
          { name: "Hijacked" }
        )
      ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });

      await expect(
        deleteWorkspaceWithCleanup(
          db,
          { userId: userBId, requestId: "test-idor-delete" },
          wsEducator.workspace.id
        )
      ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });

      // 5. Updating User A's own workspace works cleanly
      const renamed = await updateWorkspaceSettings(
        db,
        { userId: userAId },
        wsEducator.workspace.id,
        { name: "Bộ môn Kỹ thuật Phần mềm", timezone: "Asia/Singapore" }
      );
      expect(renamed.workspace.name).toBe("Bộ môn Kỹ thuật Phần mềm");
      expect(renamed.workspace.timezone).toBe("Asia/Singapore");

      // 6. Deleting User A's default workspace promotes another workspace to isDefault = true
      const deletedDefault = await deleteWorkspaceWithCleanup(
        db,
        { userId: userAId, requestId: "test-delete-default" },
        bootA.defaultWorkspace.id
      );
      expect(deletedDefault.deletedWorkspaceId).toBe(bootA.defaultWorkspace.id);
      expect(deletedDefault.fallbackWorkspace.isDefault).toBe(true);
      expect(deletedDefault.workspaces).toHaveLength(3);

      // 7. Deleting the ONLY workspace of User B must be blocked (400 VALIDATION_ERROR)
      await expect(
        deleteWorkspaceWithCleanup(
          db,
          { userId: userBId, requestId: "test-delete-last" },
          bootB.defaultWorkspace.id
        )
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

      const remainingA = await listUserWorkspaces(db, userAId);
      expect(remainingA).toHaveLength(3);
      expect(remainingA.filter((w) => w.isDefault)).toHaveLength(1);
    }, 30_000);
  }
);
