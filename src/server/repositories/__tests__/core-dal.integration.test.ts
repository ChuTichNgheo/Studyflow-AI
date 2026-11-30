import { existsSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inArray } from "drizzle-orm";
import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "@/db/pg/schema";
import { ApiError } from "@/lib/http/errors";
import { ensureUserAndDefaultWorkspace } from "@/server/auth/bootstrap";
import {
  createFixedBlockInWorkspace,
  deleteFixedBlockInWorkspace,
  listFixedBlocksByWorkspace,
  replaceOcrFixedBlocksInWorkspace,
} from "../fixed-blocks.repository";
import {
  createGoalInWorkspace,
  deleteGoalInWorkspace,
  getGoalByIdInWorkspace,
  listGoalsByWorkspace,
  updateGoalInWorkspace,
} from "../goals.repository";
import {
  getOrCreatePreferencesForWorkspace,
  updatePreferencesByWorkspace,
} from "../preferences.repository";
import {
  createSessionsBatchInWorkspace,
  deleteSessionAndSyncParentsInWorkspace,
  listSessionsByWorkspace,
  updateSessionAndSyncParentsInWorkspace,
} from "../sessions.repository";
import {
  archiveSemesterInWorkspace,
  createSubjectInWorkspace,
  deleteSubjectInWorkspace,
  listSubjectsWithItemsByWorkspace,
  syncSubjectsFromTimetableInWorkspace,
  updateSubjectInWorkspace,
} from "../subjects.repository";
import {
  createTaskInWorkspace,
  deleteTaskInWorkspace,
  getTaskByIdInWorkspace,
  listTasksByWorkspace,
  updateTaskInWorkspace,
} from "../tasks.repository";
import { updateWorkspaceTimezone } from "../workspaces.repository";
import {
  executeRescheduleForWorkspace,
  generateIcsForWorkspace,
  getScheduleSnapshotForWorkspace,
  saveBulkTimetableForWorkspace,
} from "@/server/services/schedule.service";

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

describe.skipIf(!PG_URL)(
  "Phase 3 Core DAL & Schedule Service: Live Supabase Postgres CRUD + IDOR Integration",
  () => {
    let client: ReturnType<typeof postgres>;
    let db: PostgresJsDatabase<typeof schema>;

    const userAId = crypto.randomUUID();
    const userBId = crypto.randomUUID();
    const userAEmail = `p3-a-${userAId.slice(0, 8)}@test.invalid`;
    const userBEmail = `p3-b-${userBId.slice(0, 8)}@test.invalid`;

    let wsAId = "";
    let wsBId = "";

    beforeAll(async () => {
      client = postgres(PG_URL!, { prepare: false, max: 5 });
      db = drizzle(client, { schema });

      const [bootA, bootB] = await Promise.all([
        ensureUserAndDefaultWorkspace(db, {
          id: userAId,
          email: userAEmail,
          fullName: "Phase3 User A",
        }),
        ensureUserAndDefaultWorkspace(db, {
          id: userBId,
          email: userBEmail,
          fullName: "Phase3 User B",
        }),
      ]);

      wsAId = bootA.defaultWorkspace.id;
      wsBId = bootB.defaultWorkspace.id;
    }, 20000);

    afterAll(async () => {
      try {
        await db
          .delete(schema.users)
          .where(inArray(schema.users.id, [userAId, userBId]));
      } finally {
        await client.end({ timeout: 5 });
      }
    });

    it("scopes preferences & workspace timezone per workspace (no singleton id=1)", async () => {
      const prefA = await getOrCreatePreferencesForWorkspace(db, wsAId, userAId);
      const prefB = await getOrCreatePreferencesForWorkspace(db, wsBId, userBId);

      expect(prefA.id).not.toBe(prefB.id);
      expect(prefA.workspaceId).toBe(wsAId);
      expect(prefB.workspaceId).toBe(wsBId);

      const updatedA = await updatePreferencesByWorkspace(db, wsAId, {
        sleepStart: "22:30",
        maxDailyStudyMinutes: 240,
        preferredSlots: ["morning", "evening"],
      });
      expect(updatedA?.sleepStart).toBe("22:30");
      expect(updatedA?.maxDailyStudyMinutes).toBe(240);

      const updatedWsA = await updateWorkspaceTimezone(
        db,
        userAId,
        wsAId,
        "Asia/Tokyo"
      );
      expect(updatedWsA?.timezone).toBe("Asia/Tokyo");

      // Cross-tenant timezone update must fail silently (return null)
      const crossWsUpdate = await updateWorkspaceTimezone(
        db,
        userBId,
        wsAId,
        "UTC"
      );
      expect(crossWsUpdate).toBeNull();

      // Restore timezone for subsequent VN scheduler tests
      await updateWorkspaceTimezone(db, userAId, wsAId, "Asia/Ho_Chi_Minh");

      const freshB = await getOrCreatePreferencesForWorkspace(db, wsBId, userBId);
      expect(freshB.sleepStart).toBe("23:00");
      expect(freshB.maxDailyStudyMinutes).toBe(180);
    }, 15000);

    it("enforces workspace isolation for fixed_blocks CRUD & bulk OCR replacement", async () => {
      const blockA = await createFixedBlockInWorkspace(db, wsAId, userAId, {
        title: "Toán rời rạc",
        category: "class",
        isRecurring: true,
        dayOfWeek: 1,
        startTime: "07:30",
        endTime: "09:30",
        source: "ocr_timetable",
      });

      const blockB = await createFixedBlockInWorkspace(db, wsBId, userBId, {
        title: "Cấu trúc dữ liệu",
        category: "class",
        isRecurring: true,
        dayOfWeek: 2,
        startTime: "13:00",
        endTime: "15:00",
        source: "ocr_timetable",
      });

      // User B cannot delete User A's block
      const crossDelete = await deleteFixedBlockInWorkspace(db, wsBId, blockA.id);
      expect(crossDelete).toBeNull();

      // User A replaces OCR blocks -> must NOT touch User B's OCR blocks
      await replaceOcrFixedBlocksInWorkspace(
        db,
        wsAId,
        userAId,
        [
          {
            title: "Nhập môn ngành CNTT",
            category: "class",
            dayOfWeek: 3,
            startTime: "08:00",
            endTime: "10:00",
          },
        ],
        true
      );

      const listA = await listFixedBlocksByWorkspace(db, wsAId);
      const listB = await listFixedBlocksByWorkspace(db, wsBId);

      expect(listA.map((b) => b.title)).toEqual(["Nhập môn ngành CNTT"]);
      expect(listB.map((b) => b.id)).toEqual([blockB.id]);

      // Cleanup User B block
      const deletedB = await deleteFixedBlockInWorkspace(db, wsBId, blockB.id);
      expect(deletedB?.id).toBe(blockB.id);
    }, 15000);

    it("enforces workspace isolation and Composite FK on goals & tasks", async () => {
      const deadline = new Date(Date.now() + 10 * 86_400_000);
      const goalA = await createGoalInWorkspace(db, wsAId, userAId, {
        title: "Đồ án Cloud SaaS",
        deadlineAt: deadline,
        priority: "high",
      });

      // User B cannot read/update/delete User A's goal
      expect(await getGoalByIdInWorkspace(db, wsBId, goalA.id)).toBeNull();
      expect(
        await updateGoalInWorkspace(db, wsBId, goalA.id, { title: "Hijacked" })
      ).toBeNull();
      expect(await deleteGoalInWorkspace(db, wsBId, goalA.id)).toBeNull();

      // Composite FK blocks User B from attaching a task to User A's goal -> 404 NOT_FOUND
      await expect(
        createTaskInWorkspace(db, wsBId, userBId, {
          goalId: goalA.id,
          title: "Cross-tenant injected task",
          estimatedMinutes: 60,
        })
      ).rejects.toSatisfy((err: unknown) => {
        expect(err).toBeInstanceOf(ApiError);
        expect((err as ApiError).code).toBe("NOT_FOUND");
        expect((err as ApiError).status).toBe(404);
        return true;
      });

      // User A creates task normally
      const taskA = await createTaskInWorkspace(db, wsAId, userAId, {
        goalId: goalA.id,
        title: "Viết Repository DAL",
        estimatedMinutes: 90,
        orderIndex: 0,
      });

      expect(await getTaskByIdInWorkspace(db, wsBId, taskA.id)).toBeNull();
      expect(
        await updateTaskInWorkspace(db, wsBId, taskA.id, { status: "done" })
      ).toBeNull();
      expect(await deleteTaskInWorkspace(db, wsBId, taskA.id)).toBeNull();

      const tasksA = await listTasksByWorkspace(db, wsAId, { goalId: goalA.id });
      const goalsB = await listGoalsByWorkspace(db, wsBId);
      expect(tasksA).toHaveLength(1);
      expect(goalsB).toHaveLength(0);

      // Cleanup
      expect((await deleteGoalInWorkspace(db, wsAId, goalA.id))?.id).toBe(
        goalA.id
      );
    }, 15000);

    it("maps Postgres Zero-Overlap (23P01) to 409 CONFLICT, syncs parent statuses, and executes atomic reschedule", async () => {
      // Base timestamp far enough in the future (2026-12-10 08:00 VN = 01:00 UTC)
      const nowMs = Date.UTC(2026, 11, 10, 1, 0, 0);
      const deadlineA = new Date(nowMs + 7 * 86_400_000);

      const goalA = await createGoalInWorkspace(db, wsAId, userAId, {
        title: "Ôn thi Cấu trúc dữ liệu",
        deadlineAt: deadlineA,
        priority: "high",
      });
      const taskA = await createTaskInWorkspace(db, wsAId, userAId, {
        goalId: goalA.id,
        title: "Cây nhị phân & Đồ thị",
        estimatedMinutes: 120,
      });

      const goalB = await createGoalInWorkspace(db, wsBId, userBId, {
        title: "Đồ án User B",
        deadlineAt: deadlineA,
        priority: "medium",
      });
      const taskB = await createTaskInWorkspace(db, wsBId, userBId, {
        goalId: goalB.id,
        title: "Task User B",
        estimatedMinutes: 60,
      });

      // Slot 1: 2026-12-10 19:00-20:00 VN (12:00-13:00 UTC)
      // Slot 2: 2026-12-10 20:30-21:30 VN (13:30-14:30 UTC)
      const s1Start = new Date(Date.UTC(2026, 11, 10, 12, 0, 0));
      const s1End = new Date(Date.UTC(2026, 11, 10, 13, 0, 0));
      const s2Start = new Date(Date.UTC(2026, 11, 10, 13, 30, 0));
      const s2End = new Date(Date.UTC(2026, 11, 10, 14, 30, 0));

      const [sessionA1, sessionA2] = await createSessionsBatchInWorkspace(
        db,
        wsAId,
        userAId,
        [
          { taskId: taskA.id, goalId: goalA.id, startAt: s1Start, endAt: s1End },
          { taskId: taskA.id, goalId: goalA.id, startAt: s2Start, endAt: s2End },
        ]
      );

      // User B can schedule the EXACT same time slot (isolation per workspace!)
      const [sessionB1] = await createSessionsBatchInWorkspace(
        db,
        wsBId,
        userBId,
        [{ taskId: taskB.id, goalId: goalB.id, startAt: s1Start, endAt: s1End }]
      );
      expect(sessionB1.id).toBeTruthy();

      // Updating sessionA2 to overlap sessionA1 -> 409 CONFLICT from Postgres 23P01
      await expect(
        updateSessionAndSyncParentsInWorkspace(db, wsAId, sessionA2.id, {
          startAt: new Date(Date.UTC(2026, 11, 10, 12, 30, 0)),
          endAt: new Date(Date.UTC(2026, 11, 10, 13, 30, 0)),
        })
      ).rejects.toSatisfy((err: unknown) => {
        expect(err).toBeInstanceOf(ApiError);
        expect((err as ApiError).code).toBe("CONFLICT");
        expect((err as ApiError).status).toBe(409);
        return true;
      });

      // Cross-tenant session mutation must return null
      expect(
        await updateSessionAndSyncParentsInWorkspace(db, wsBId, sessionA1.id, {
          status: "completed",
        })
      ).toBeNull();
      expect(
        await deleteSessionAndSyncParentsInWorkspace(db, wsBId, sessionA1.id)
      ).toBeNull();

      // Add a busy_once block for User A overlapping sessionA1 (19:00-20:00 VN on 2026-12-10)
      await createFixedBlockInWorkspace(db, wsAId, userAId, {
        title: "Họp nhóm đột xuất",
        category: "busy_once",
        isRecurring: false,
        specificDate: "2026-12-10",
        startTime: "18:30",
        endTime: "20:15",
        source: "chat",
      });

      const rescheduleReport = await executeRescheduleForWorkspace(
        db,
        { userId: userAId, workspaceId: wsAId, timezone: "Asia/Ho_Chi_Minh" },
        "affected_only",
        nowMs
      );
      expect(rescheduleReport.invariantValid).toBe(true);
      // Both chunks of taskA are rescheduled to preserve dependency order
      expect(rescheduleReport.cancelledCount).toBe(2);
      expect(rescheduleReport.createdCount).toBeGreaterThanOrEqual(2);

      // User B's session at 19:00-20:00 must remain completely untouched
      const sessionsB = await listSessionsByWorkspace(db, wsBId);
      expect(sessionsB).toHaveLength(1);
      expect(sessionsB[0].status).toBe("scheduled");

      // Complete all scheduled sessions of User A -> Task becomes `done` and Goal becomes `completed`
      const activeSessionsA = await listSessionsByWorkspace(db, wsAId, {
        status: "scheduled",
      });
      for (const s of activeSessionsA) {
        await updateSessionAndSyncParentsInWorkspace(db, wsAId, s.id, {
          status: "completed",
        });
      }

      const freshTaskA = await getTaskByIdInWorkspace(db, wsAId, taskA.id);
      const freshGoalA = await getGoalByIdInWorkspace(db, wsAId, goalA.id);
      expect(freshTaskA?.status).toBe("done");
      expect(freshGoalA?.status).toBe("completed");

      // Snapshot & ICS export are strictly tenant-isolated
      const snapA = await getScheduleSnapshotForWorkspace(db, {
        userId: userAId,
        workspaceId: wsAId,
        timezone: "Asia/Ho_Chi_Minh",
      });
      expect(snapA.goals.every((g) => g.id !== goalB.id)).toBe(true);

      const icsA = await generateIcsForWorkspace(db, {
        userId: userAId,
        workspaceId: wsAId,
        timezone: "Asia/Ho_Chi_Minh",
      });
      expect(icsA).toContain("Cây nhị phân");
      expect(icsA).not.toContain("Task User B");
    }, 25000);

    it("scopes subjects CRUD, timetable sync, bulk save, and semester archiving per workspace", async () => {
      const bulkRes = await saveBulkTimetableForWorkspace(
        db,
        { userId: userAId, workspaceId: wsAId, timezone: "Asia/Ho_Chi_Minh" },
        {
          replaceExistingOcr: true,
          autoRescheduleConflicts: false,
          autoSyncSubjects: true,
          blocks: [
            {
              title: "Mạng máy tính",
              category: "class",
              dayOfWeek: 4,
              startTime: "07:30",
              endTime: "09:30",
              room: "B302",
              lecturer: "ThS. Nguyễn Văn A",
              code: "NET101",
            },
          ],
        }
      );
      expect(bulkRes.insertedCount).toBe(1);
      expect(bulkRes.syncedSubjects.createdCount).toBe(1);

      const subjB = await createSubjectInWorkspace(db, wsBId, userBId, {
        name: "Mạng máy tính",
        semester: "HK1 2026-2027",
      });

      // Sync from timetable is idempotent for User A
      const syncAgain = await syncSubjectsFromTimetableInWorkspace(
        db,
        wsAId,
        userAId
      );
      expect(syncAgain.createdCount).toBe(0);

      // Archive semester for User A must NOT archive User B's subject in same semester
      const archived = await archiveSemesterInWorkspace(
        db,
        wsAId,
        "HK1 2026-2027"
      );
      expect(archived.updatedCount).toBeGreaterThanOrEqual(1);

      const subjectsA = await listSubjectsWithItemsByWorkspace(db, wsAId);
      const subjectsB = await listSubjectsWithItemsByWorkspace(db, wsBId);

      expect(subjectsA.every((s) => s.status === "completed")).toBe(true);
      expect(subjectsB.find((s) => s.id === subjB.id)?.status).toBe("active");

      // Cross-tenant subject update & delete return null
      expect(
        await updateSubjectInWorkspace(db, wsAId, subjB.id, { name: "Pwned" })
      ).toBeNull();
      expect(await deleteSubjectInWorkspace(db, wsAId, subjB.id)).toBeNull();

      // Owner delete succeeds
      const deletedB = await deleteSubjectInWorkspace(db, wsBId, subjB.id);
      expect(deletedB?.deletedId).toBe(subjB.id);
    }, 20000);
  }
);
