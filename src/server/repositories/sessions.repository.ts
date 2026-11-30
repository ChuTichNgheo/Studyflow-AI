import { and, asc, eq, gte, inArray, isNull, lte, type SQL } from "drizzle-orm";
import type { PgDatabase, PgExecutor } from "@/db/pg";
import { goals, studySessions, tasks, type StudySession } from "@/db/pg/schema";
import { conflictError, notFoundError, validationError } from "@/lib/http/errors";
import { getPgErrorCode, PG_ERROR_CODES } from "./pg-errors";

export type SessionStatus = "scheduled" | "completed" | "missed" | "rescheduled";

export interface CreateSessionInput {
  taskId: string;
  goalId: string;
  startAt: Date;
  endAt: Date;
  status?: SessionStatus;
  aiMotivationNote?: string | null;
  remindedAt?: Date | null;
  rescheduleCount?: number;
}

export interface UpdateSessionPatch {
  status?: SessionStatus;
  startAt?: Date;
  endAt?: Date;
}

export async function listSessionsByWorkspace(
  db: PgExecutor,
  workspaceId: string,
  options?: { status?: SessionStatus; goalId?: string; taskId?: string }
): Promise<StudySession[]> {
  const conditions: SQL[] = [eq(studySessions.workspaceId, workspaceId)];
  if (options?.status) {
    conditions.push(eq(studySessions.status, options.status));
  }
  if (options?.goalId) {
    conditions.push(eq(studySessions.goalId, options.goalId));
  }
  if (options?.taskId) {
    conditions.push(eq(studySessions.taskId, options.taskId));
  }

  return db
    .select()
    .from(studySessions)
    .where(and(...conditions))
    .orderBy(asc(studySessions.startAt));
}

export async function getSessionByIdInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  sessionId: string
): Promise<StudySession | null> {
  const rows = await db
    .select()
    .from(studySessions)
    .where(
      and(
        eq(studySessions.id, sessionId),
        eq(studySessions.workspaceId, workspaceId)
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

export async function createSessionsBatchInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  userId: string,
  rows: CreateSessionInput[]
): Promise<StudySession[]> {
  if (rows.length === 0) return [];

  for (const r of rows) {
    if (r.endAt.getTime() <= r.startAt.getTime()) {
      throw validationError("Giờ kết thúc phải lớn hơn giờ bắt đầu.");
    }
  }

  try {
    return await db
      .insert(studySessions)
      .values(
        rows.map((r) => ({
          userId,
          workspaceId,
          taskId: r.taskId,
          goalId: r.goalId,
          startAt: r.startAt,
          endAt: r.endAt,
          status: r.status ?? "scheduled",
          aiMotivationNote: r.aiMotivationNote ?? null,
          remindedAt: r.remindedAt ?? null,
          rescheduleCount: r.rescheduleCount ?? 0,
        }))
      )
      .returning();
  } catch (err: unknown) {
    const code = getPgErrorCode(err);
    if (code === PG_ERROR_CODES.EXCLUSION_VIOLATION) {
      throw conflictError(
        "Khung giờ phiên học bị trùng với một phiên học khác trong lịch."
      );
    }
    if (code === PG_ERROR_CODES.FOREIGN_KEY_VIOLATION) {
      throw notFoundError(
        "Không tìm thấy mục tiêu hoặc đầu việc thuộc không gian làm việc này."
      );
    }
    throw err;
  }
}

export async function markSessionsRescheduledInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  sessionIds: string[]
): Promise<void> {
  if (sessionIds.length === 0) return;

  await db
    .update(studySessions)
    .set({
      status: "rescheduled",
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(studySessions.workspaceId, workspaceId),
        inArray(studySessions.id, sessionIds)
      )
    );
}

export async function syncParentTaskAndGoalStatusInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  taskId: string,
  goalId: string
): Promise<void> {
  const taskSessions = (
    await db
      .select()
      .from(studySessions)
      .where(
        and(
          eq(studySessions.workspaceId, workspaceId),
          eq(studySessions.taskId, taskId)
        )
      )
  ).filter((s) => s.status !== "rescheduled");

  if (taskSessions.length > 0) {
    const allDone = taskSessions.every((s) => s.status === "completed");
    const anyDone = taskSessions.some((s) => s.status === "completed");
    await db
      .update(tasks)
      .set({
        status: allDone ? "done" : anyDone ? "in_progress" : "todo",
        updatedAt: new Date(),
      })
      .where(and(eq(tasks.id, taskId), eq(tasks.workspaceId, workspaceId)));
  }

  const goalTasks = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.goalId, goalId)));

  if (goalTasks.length > 0) {
    const [goal] = await db
      .select({ status: goals.status })
      .from(goals)
      .where(and(eq(goals.id, goalId), eq(goals.workspaceId, workspaceId)))
      .limit(1);

    if (goal && goal.status !== "archived") {
      const allTasksDone = goalTasks.every((t) => t.status === "done");
      await db
        .update(goals)
        .set({
          status: allTasksDone ? "completed" : "active",
          updatedAt: new Date(),
        })
        .where(and(eq(goals.id, goalId), eq(goals.workspaceId, workspaceId)));
    }
  }
}

export async function updateSessionAndSyncParentsInWorkspace(
  db: PgDatabase,
  workspaceId: string,
  sessionId: string,
  patch: UpdateSessionPatch
): Promise<StudySession | null> {
  try {
    return await db.transaction(async (tx) => {
      const existing = await getSessionByIdInWorkspace(tx, workspaceId, sessionId);
      if (!existing) return null;

      const nextStart = patch.startAt ?? existing.startAt;
      const nextEnd = patch.endAt ?? existing.endAt;
      if (nextEnd.getTime() <= nextStart.getTime()) {
        throw validationError("Giờ kết thúc phải lớn hơn giờ bắt đầu.");
      }

      const [updated] = await tx
        .update(studySessions)
        .set({
          ...(patch.status ? { status: patch.status } : {}),
          ...(patch.startAt ? { startAt: nextStart } : {}),
          ...(patch.endAt ? { endAt: nextEnd } : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(studySessions.id, sessionId),
            eq(studySessions.workspaceId, workspaceId)
          )
        )
        .returning();

      await syncParentTaskAndGoalStatusInWorkspace(
        tx,
        workspaceId,
        existing.taskId,
        existing.goalId
      );

      return updated ?? null;
    });
  } catch (err: unknown) {
    if (getPgErrorCode(err) === PG_ERROR_CODES.EXCLUSION_VIOLATION) {
      throw conflictError(
        "Khung giờ phiên học bị trùng với một phiên học khác trong lịch."
      );
    }
    throw err;
  }
}

export async function deleteSessionAndSyncParentsInWorkspace(
  db: PgDatabase,
  workspaceId: string,
  sessionId: string
): Promise<StudySession | null> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .delete(studySessions)
      .where(
        and(
          eq(studySessions.id, sessionId),
          eq(studySessions.workspaceId, workspaceId)
        )
      )
      .returning();

    const deleted = rows[0] ?? null;
    if (!deleted) return null;

    await syncParentTaskAndGoalStatusInWorkspace(
      tx,
      workspaceId,
      deleted.taskId,
      deleted.goalId
    );

    return deleted;
  });
}

export async function listDueUnremindedSessionsInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  fromDate: Date,
  toDate: Date
): Promise<StudySession[]> {
  return db
    .select()
    .from(studySessions)
    .where(
      and(
        eq(studySessions.workspaceId, workspaceId),
        eq(studySessions.status, "scheduled"),
        isNull(studySessions.remindedAt),
        gte(studySessions.startAt, fromDate),
        lte(studySessions.startAt, toDate)
      )
    )
    .orderBy(asc(studySessions.startAt));
}

export async function markSessionRemindedInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  sessionId: string,
  remindedAt: Date
): Promise<void> {
  await db
    .update(studySessions)
    .set({
      remindedAt,
      updatedAt: remindedAt,
    })
    .where(
      and(
        eq(studySessions.id, sessionId),
        eq(studySessions.workspaceId, workspaceId)
      )
    );
}
