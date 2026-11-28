import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, getOrCreatePreferences } from "@/db";
import {
  fixedBlocks,
  goals,
  studySessions,
  subjectItems,
  subjects,
  tasks,
} from "@/db/schema";
import { draftAntiProcrastinationCopy } from "@/lib/ai/notifications";
import {
  buildClassPrepContext,
  matchSubjectForClassTitle,
} from "@/lib/push/class-prep";
import { buildEventPrepContext } from "@/lib/push/event-prep";
import { sendPushToAllSubscribers } from "@/lib/push/web-push";
import { formatVNRange, getVNDateString } from "@/lib/scheduler/timezone";

const testPushSchema = z.object({
  scenario: z
    .enum([
      "session_reminder",
      "morning_brief",
      "evening_checkin",
      "class_prep",
      "event_prep",
      "demo_test",
    ])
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

    // Kịch bản Demo 5D: Proactive Class Prep (nhắc trước giờ lên lớp 30p từ Kho môn học thật!)
    if (scenario === "class_prep") {
      const allSubjects = db.select().from(subjects).all();
      const allItems = db.select().from(subjectItems).all();
      const classBlocks = db
        .select()
        .from(fixedBlocks)
        .where(eq(fixedBlocks.category, "class"))
        .all();

      // Ưu tiên môn nào đang có nhiều minh chứng điểm cộng / bài tập nhất để demo ấn tượng!
      const rankedSubject =
        [...allSubjects].sort((a, b) => {
          const scoreA = allItems.filter(
            (i) =>
              i.subjectId === a.id &&
              (i.category === "bonus_point" || i.category === "homework")
          ).length;
          const scoreB = allItems.filter(
            (i) =>
              i.subjectId === b.id &&
              (i.category === "bonus_point" || i.category === "homework")
          ).length;
          return scoreB - scoreA;
        })[0] ?? null;

      const matchedBlock =
        classBlocks.find(
          (b) =>
            rankedSubject &&
            matchSubjectForClassTitle(b.title, [rankedSubject]) !== null
        ) ?? classBlocks[0];

      const prep = buildClassPrepContext({
        className: matchedBlock?.title ?? rankedSubject?.name ?? "Toán rời rạc",
        startTime: matchedBlock?.startTime ?? "07:30",
        minutesUntilStart: 30,
        subject: rankedSubject,
        items: allItems,
      });

      const copy = await draftAntiProcrastinationCopy({
        scenario: "class_prep",
        className: prep.className,
        classRoom: prep.room,
        classStartTime: prep.startTime,
        minutesUntilClass: 30,
        homeworkTitles: prep.homeworkTitles,
        bonusCount: prep.bonusCount,
        bonusPhotoCount: prep.bonusPhotoCount,
      });

      const targetUrl = prep.subjectId ? `/?subject=${prep.subjectId}` : "/";

      const result = await sendPushToAllSubscribers({
        type: "class_prep",
        title: copy.title,
        body: copy.body,
        url: targetUrl,
        tag: `studyflow-class-prep-${Date.now()}`,
      });

      return NextResponse.json({
        ok: true,
        scenario,
        title: copy.title,
        body: copy.body,
        subjectId: prep.subjectId,
        usedModelId: copy.usedModelId,
        ...result,
      });
    }

    // Kịch bản Demo 7B: Proactive Campus Event Prep (nhắc trước sự kiện trường 30p & check-in ĐRL)
    if (scenario === "event_prep") {
      const allSubjects = db.select().from(subjects).all();
      const oneOffBlocks = db
        .select()
        .from(fixedBlocks)
        .where(eq(fixedBlocks.isRecurring, false))
        .all();

      const sampleEvent = oneOffBlocks[0];
      const ctx = buildEventPrepContext({
        eventTitle:
          sampleEvent?.title ?? "Hội thảo AI Ứng dụng Sinh viên LHU (+5 ĐRL)",
        startTime: sampleEvent?.startTime ?? "14:00",
        endTime: sampleEvent?.endTime ?? "16:30",
        minutesUntilStart: 30,
        subjects: allSubjects,
      });

      const copy = await draftAntiProcrastinationCopy({
        scenario: "event_prep",
        eventTitle: ctx.eventTitle,
        eventStartTime: ctx.startTime,
        minutesUntilEvent: 30,
        isDrlEvent: true,
      });

      const targetUrl = ctx.drlSubjectId ? `/?subject=${ctx.drlSubjectId}` : "/";

      const result = await sendPushToAllSubscribers({
        type: "event_prep",
        title: copy.title,
        body: copy.body,
        url: targetUrl,
        tag: `studyflow-event-prep-${Date.now()}`,
      });

      return NextResponse.json({
        ok: true,
        scenario,
        title: copy.title,
        body: copy.body,
        subjectId: ctx.drlSubjectId,
        usedModelId: copy.usedModelId,
        ...result,
      });
    }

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

    const targetUrl =
      scenario === "session_reminder" && nextSession
        ? `/?focus=${nextSession.id}`
        : "/";

    const result = await sendPushToAllSubscribers({
      type: scenario,
      title: copy.title,
      body: copy.body,
      url: targetUrl,
      tag: `studyflow-demo-${Date.now()}`,
    });

    return NextResponse.json({
      ok: true,
      scenario,
      title: copy.title,
      body: copy.body,
      focusSessionId: nextSession?.id ?? null,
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
