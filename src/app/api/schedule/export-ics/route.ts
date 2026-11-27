import { NextResponse } from "next/server";
import { asc } from "drizzle-orm";
import { db, getOrCreatePreferences } from "@/db";
import { goals, studySessions, tasks } from "@/db/schema";
import { generateStudyScheduleIcs } from "@/lib/ics/generator";

export async function GET() {
  const pref = await getOrCreatePreferences();
  const allGoals = db.select().from(goals).all();
  const allTasks = db.select().from(tasks).all();
  const allSessions = db
    .select()
    .from(studySessions)
    .orderBy(asc(studySessions.startAt))
    .all();

  const taskMap = new Map(allTasks.map((t) => [t.id, t]));
  const goalMap = new Map(allGoals.map((g) => [g.id, g]));

  const icsContent = generateStudyScheduleIcs(
    allSessions.map((s) => ({
      id: s.id,
      taskTitle: taskMap.get(s.taskId)?.title ?? "Phiên tự học",
      goalTitle: goalMap.get(s.goalId)?.title ?? "Mục tiêu StudyFlow AI",
      startAt: s.startAt.getTime(),
      endAt: s.endAt.getTime(),
      status: s.status,
      motivationNote: s.aiMotivationNote,
    })),
    pref.remindBeforeMinutes
  );

  return new NextResponse(icsContent, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="studyflow-schedule.ics"',
      "Cache-Control": "no-store",
    },
  });
}
