import { NextResponse } from "next/server";
import { asc } from "drizzle-orm";
import { db, getOrCreatePreferences } from "@/db";
import { fixedBlocks, goals, studySessions, tasks } from "@/db/schema";

export async function GET() {
  const pref = await getOrCreatePreferences();
  const allFixed = db
    .select()
    .from(fixedBlocks)
    .orderBy(asc(fixedBlocks.dayOfWeek), asc(fixedBlocks.startTime))
    .all();
  const allGoals = db
    .select()
    .from(goals)
    .orderBy(asc(goals.deadlineAt))
    .all();
  const allTasks = db
    .select()
    .from(tasks)
    .orderBy(asc(tasks.orderIndex))
    .all();
  const allSessions = db
    .select()
    .from(studySessions)
    .orderBy(asc(studySessions.startAt))
    .all();

  const taskMap = new Map(allTasks.map((t) => [t.id, t]));
  const goalMap = new Map(allGoals.map((g) => [g.id, g]));

  return NextResponse.json({
    preferences: {
      ...pref,
      preferredSlots: JSON.parse(pref.preferredSlotsJson),
    },
    fixedBlocks: allFixed,
    goals: allGoals.map((g) => ({
      ...g,
      deadlineAt: g.deadlineAt.getTime(),
      createdAt: g.createdAt.getTime(),
    })),
    tasks: allTasks,
    sessions: allSessions.map((s) => {
      const task = taskMap.get(s.taskId);
      const goal = goalMap.get(s.goalId);
      return {
        ...s,
        startAt: s.startAt.getTime(),
        endAt: s.endAt.getTime(),
        taskTitle: task?.title ?? "Phiên tự học",
        goalTitle: goal?.title ?? "Mục tiêu",
        goalColor: goal?.color ?? "#2563eb",
        priority: goal?.priority ?? "medium",
      };
    }),
  });
}
