import { and, asc, eq, type SQL } from "drizzle-orm";
import type { PgExecutor } from "@/db/pg";
import { tasks, type Task } from "@/db/pg/schema";
import { notFoundError } from "@/lib/http/errors";
import { getPgErrorCode, PG_ERROR_CODES } from "./pg-errors";

export type TaskDifficulty = "easy" | "medium" | "hard";
export type TaskStatus = "todo" | "in_progress" | "done";

export interface CreateTaskInput {
  goalId: string;
  title: string;
  description?: string | null;
  estimatedMinutes: number;
  orderIndex?: number;
  difficulty?: TaskDifficulty;
  status?: TaskStatus;
}

export interface UpdateTaskPatch {
  title?: string;
  description?: string | null;
  estimatedMinutes?: number;
  orderIndex?: number;
  difficulty?: TaskDifficulty;
  status?: TaskStatus;
}

export async function listTasksByWorkspace(
  db: PgExecutor,
  workspaceId: string,
  options?: { goalId?: string; status?: TaskStatus }
): Promise<Task[]> {
  const conditions: SQL[] = [eq(tasks.workspaceId, workspaceId)];
  if (options?.goalId) {
    conditions.push(eq(tasks.goalId, options.goalId));
  }
  if (options?.status) {
    conditions.push(eq(tasks.status, options.status));
  }

  return db
    .select()
    .from(tasks)
    .where(and(...conditions))
    .orderBy(asc(tasks.orderIndex), asc(tasks.createdAt));
}

export async function getTaskByIdInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  taskId: string
): Promise<Task | null> {
  const rows = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.workspaceId, workspaceId)))
    .limit(1);

  return rows[0] ?? null;
}

export async function createTaskInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  userId: string,
  input: CreateTaskInput
): Promise<Task> {
  try {
    const [created] = await db
      .insert(tasks)
      .values({
        userId,
        workspaceId,
        goalId: input.goalId,
        title: input.title,
        description: input.description ?? null,
        estimatedMinutes: input.estimatedMinutes,
        orderIndex: input.orderIndex ?? 0,
        difficulty: input.difficulty ?? "medium",
        status: input.status ?? "todo",
      })
      .returning();

    return created;
  } catch (err: unknown) {
    if (getPgErrorCode(err) === PG_ERROR_CODES.FOREIGN_KEY_VIOLATION) {
      throw notFoundError("Không tìm thấy mục tiêu thuộc không gian làm việc này.");
    }
    throw err;
  }
}

export async function updateTaskInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  taskId: string,
  patch: UpdateTaskPatch
): Promise<Task | null> {
  const rows = await db
    .update(tasks)
    .set({
      ...patch,
      updatedAt: new Date(),
    })
    .where(and(eq(tasks.id, taskId), eq(tasks.workspaceId, workspaceId)))
    .returning();

  return rows[0] ?? null;
}

export async function deleteTaskInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  taskId: string
): Promise<Task | null> {
  const rows = await db
    .delete(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.workspaceId, workspaceId)))
    .returning();

  return rows[0] ?? null;
}
