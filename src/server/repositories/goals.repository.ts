import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { PgExecutor } from "@/db/pg";
import { goals, type Goal } from "@/db/pg/schema";

const GOAL_PALETTE = [
  "#2563eb",
  "#7c3aed",
  "#059669",
  "#d97706",
  "#e11d48",
  "#0891b2",
];

export type GoalPriority = "high" | "medium" | "low";
export type GoalStatus = "active" | "completed" | "at_risk" | "archived";

export interface CreateGoalInput {
  title: string;
  description?: string | null;
  deadlineAt: Date;
  priority?: GoalPriority;
  color?: string;
  status?: GoalStatus;
}

export interface UpdateGoalPatch {
  title?: string;
  description?: string | null;
  deadlineAt?: Date;
  priority?: GoalPriority;
  color?: string;
  status?: GoalStatus;
}

export async function pickNextGoalColorInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  preferred?: string
): Promise<string> {
  if (preferred && /^#[0-9a-fA-F]{6}$/.test(preferred)) return preferred;
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(goals)
    .where(eq(goals.workspaceId, workspaceId));
  const count = rows[0]?.count ?? 0;
  return GOAL_PALETTE[count % GOAL_PALETTE.length];
}

export async function listGoalsByWorkspace(
  db: PgExecutor,
  workspaceId: string,
  options?: { status?: GoalStatus }
): Promise<Goal[]> {
  const condition = options?.status
    ? and(eq(goals.workspaceId, workspaceId), eq(goals.status, options.status))
    : eq(goals.workspaceId, workspaceId);

  return db.select().from(goals).where(condition).orderBy(asc(goals.deadlineAt));
}

export async function getGoalByIdInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  goalId: string
): Promise<Goal | null> {
  const rows = await db
    .select()
    .from(goals)
    .where(and(eq(goals.id, goalId), eq(goals.workspaceId, workspaceId)))
    .limit(1);

  return rows[0] ?? null;
}

export async function createGoalInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  userId: string,
  input: CreateGoalInput
): Promise<Goal> {
  const color = await pickNextGoalColorInWorkspace(db, workspaceId, input.color);

  const [created] = await db
    .insert(goals)
    .values({
      userId,
      workspaceId,
      title: input.title,
      description: input.description ?? null,
      deadlineAt: input.deadlineAt,
      priority: input.priority ?? "medium",
      color,
      status: input.status ?? "active",
    })
    .returning();

  return created;
}

export async function updateGoalInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  goalId: string,
  patch: UpdateGoalPatch
): Promise<Goal | null> {
  const rows = await db
    .update(goals)
    .set({
      ...patch,
      updatedAt: new Date(),
    })
    .where(and(eq(goals.id, goalId), eq(goals.workspaceId, workspaceId)))
    .returning();

  return rows[0] ?? null;
}

export async function markGoalsAtRiskInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  goalIds: string[]
): Promise<void> {
  if (goalIds.length === 0) return;

  await db
    .update(goals)
    .set({
      status: "at_risk",
      updatedAt: new Date(),
    })
    .where(
      and(eq(goals.workspaceId, workspaceId), inArray(goals.id, goalIds))
    );
}

export async function deleteGoalInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  goalId: string
): Promise<Goal | null> {
  const rows = await db
    .delete(goals)
    .where(and(eq(goals.id, goalId), eq(goals.workspaceId, workspaceId)))
    .returning();

  return rows[0] ?? null;
}
