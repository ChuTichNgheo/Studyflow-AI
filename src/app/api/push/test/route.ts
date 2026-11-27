import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, getOrCreatePreferences } from "@/db";
import { goals, studySessions, tasks } from "@/db/schema";
import { draftAntiProcrastinationCopy } from "@/lib/ai/notifications";
import { sendPushToAllSubscribers } from "@/lib/push/web-push";
import { formatVNRange, getVNDateString } from "@/lib/scheduler/timezone";

const testPushSchema = z.object({
  scenario: z
    .enum(["session_reminder", "morning_brief", "evening_checkin", "demo_test"])
    .default("session_reminder"),
});

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const parsed = testPushSchema.safeParse(body);
    const scenario = parsed.success ? parsed.data.scenario : "session_reminder";

    const nowMs = Date.now();
    const todayVN = getVNDateString(nowMs);
    const pref = await getOrCreatePreferences();

    const scheduledSessions = db
      .select()
      .from(studySessions)
      .where(eq(studySessions.status, "scheduled"))
      .orderBy(asc(studySessions.startAt))
      .all();

    const nextSession =
      scheduledSessions.find((s) => s.endAt.getTime() >= nowMs) ??
      scheduledSessions[0];

    const todaySessions = scheduledSessions.filter(
      (s) => getVNDateString(s.startAt.getTime()) === todayVN
    );

    const taskRow = nextSession
      ? db.select().from(tasks).where(eq(tasks.id, nextSession.taskId)).get()
      : undefined;
    const goalRow = nextSession
      ? db.select().from(goals).where(eq(goals.id, nextSession.goalId)).get()
      : undefined;

    const copy = await draftAntiProcrastinationCopy({
      scenario,
      taskTitle: taskRow?.title ?? "Hoàn thiện Demo đồ án Nhập môn ngành",
      goalTitle: goalRow?.title ?? "Thuyết trình đồ án Nhập môn ngành",
      timeRange: nextSession
        ? formatVNRange(
            nextSession.startAt.getTime(),
            nextSession.endAt.getTime()
          )
        : "Tối nay 19:00–20:00",
      todaySessionsCount: todaySessions.length,
      unfinishedTodayCount: todaySessions.length,
      remindBeforeMinutes: pref.remindBeforeMinutes,
    });

    const result = await sendPushToAllSubscribers({
      type: scenario,
      // Nút demo cho phép bấm nhiều lần để trình diễn trước Hội đồng (không khóa referenceKey)
      title: copy.title,
      body: copy.body,
      url: "/",
      tag: `studyflow-demo-${Date.now()}`,
    });

    return NextResponse.json({
      ok: true,
      scenario,
      title: copy.title,
      body: copy.body,
      usedModelId: copy.usedModelId,
      ...result,
    });
  } catch (error) {
    console.error("[StudyFlow AI] /api/push/test error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể gửi thông báo thử nghiệm.",
      },
      { status: 500 }
    );
  }
}
