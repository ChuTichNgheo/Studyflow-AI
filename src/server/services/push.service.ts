import type { PgExecutor } from "@/db/pg";
import { draftAntiProcrastinationCopy } from "@/lib/ai/notifications";
import {
  buildClassPrepContext,
  matchSubjectForClassTitle,
} from "@/lib/push/class-prep";
import { buildEventPrepContext } from "@/lib/push/event-prep";
import { sendPushToWorkspaceSubscribers } from "@/lib/push/web-push";
import { formatVNRange, getVNDateString } from "@/lib/scheduler/timezone";
import type { WorkspaceContext } from "@/server/auth/workspace-context";
import {
  listClassBlocksByWorkspace,
  listFixedBlocksByWorkspace,
} from "@/server/repositories/fixed-blocks.repository";
import { getGoalByIdInWorkspace } from "@/server/repositories/goals.repository";
import { getOrCreatePreferencesForWorkspace } from "@/server/repositories/preferences.repository";
import { listSessionsByWorkspace } from "@/server/repositories/sessions.repository";
import { listSubjectItemsByWorkspace } from "@/server/repositories/subject-items.repository";
import { listSubjectsByWorkspace } from "@/server/repositories/subjects.repository";
import { getTaskByIdInWorkspace } from "@/server/repositories/tasks.repository";

export type TestPushScenario =
  | "session_reminder"
  | "morning_brief"
  | "evening_checkin"
  | "class_prep"
  | "event_prep"
  | "demo_test";

export async function sendTestPushForWorkspace(
  db: PgExecutor,
  ctx: Pick<WorkspaceContext, "workspaceId" | "userId">,
  scenario: TestPushScenario
) {
  const nowMs = Date.now();
  const todayVN = getVNDateString(nowMs);
  const pref = await getOrCreatePreferencesForWorkspace(
    db,
    ctx.workspaceId,
    ctx.userId
  );

  if (scenario === "class_prep") {
    const [allSubjects, allItems, classBlocks] = await Promise.all([
      listSubjectsByWorkspace(db, ctx.workspaceId),
      listSubjectItemsByWorkspace(db, ctx.workspaceId),
      listClassBlocksByWorkspace(db, ctx.workspaceId),
    ]);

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
    const result = await sendPushToWorkspaceSubscribers(
      db,
      ctx.workspaceId,
      ctx.userId,
      {
        type: "class_prep",
        title: copy.title,
        body: copy.body,
        url: targetUrl,
        tag: `studyflow-class-prep-${Date.now()}`,
      }
    );

    return {
      scenario,
      title: copy.title,
      body: copy.body,
      subjectId: prep.subjectId,
      usedModelId: copy.usedModelId,
      ...result,
    };
  }

  if (scenario === "event_prep") {
    const [allSubjects, allBlocks] = await Promise.all([
      listSubjectsByWorkspace(db, ctx.workspaceId),
      listFixedBlocksByWorkspace(db, ctx.workspaceId),
    ]);

    const sampleEvent = allBlocks.find((b) => !b.isRecurring);
    const eventCtx = buildEventPrepContext({
      eventTitle:
        sampleEvent?.title ?? "Hội thảo AI Ứng dụng Sinh viên LHU (+5 ĐRL)",
      startTime: sampleEvent?.startTime ?? "14:00",
      endTime: sampleEvent?.endTime ?? "16:30",
      minutesUntilStart: 30,
      subjects: allSubjects,
    });

    const copy = await draftAntiProcrastinationCopy({
      scenario: "event_prep",
      eventTitle: eventCtx.eventTitle,
      eventStartTime: eventCtx.startTime,
      minutesUntilEvent: 30,
      isDrlEvent: true,
    });

    const targetUrl = eventCtx.drlSubjectId
      ? `/?subject=${eventCtx.drlSubjectId}`
      : "/";
    const result = await sendPushToWorkspaceSubscribers(
      db,
      ctx.workspaceId,
      ctx.userId,
      {
        type: "event_prep",
        title: copy.title,
        body: copy.body,
        url: targetUrl,
        tag: `studyflow-event-prep-${Date.now()}`,
      }
    );

    return {
      scenario,
      title: copy.title,
      body: copy.body,
      subjectId: eventCtx.drlSubjectId,
      usedModelId: copy.usedModelId,
      ...result,
    };
  }

  const scheduledSessions = await listSessionsByWorkspace(
    db,
    ctx.workspaceId,
    { status: "scheduled" }
  );

  const nextSession =
    scheduledSessions.find((s) => s.endAt.getTime() >= nowMs) ??
    scheduledSessions[0];

  const todaySessions = scheduledSessions.filter(
    (s) => getVNDateString(s.startAt.getTime()) === todayVN
  );

  const [taskRow, goalRow] = nextSession
    ? await Promise.all([
        getTaskByIdInWorkspace(db, ctx.workspaceId, nextSession.taskId),
        getGoalByIdInWorkspace(db, ctx.workspaceId, nextSession.goalId),
      ])
    : [null, null];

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

  const result = await sendPushToWorkspaceSubscribers(
    db,
    ctx.workspaceId,
    ctx.userId,
    {
      type: scenario,
      title: copy.title,
      body: copy.body,
      url: targetUrl,
      tag: `studyflow-demo-${Date.now()}`,
    }
  );

  return {
    scenario,
    title: copy.title,
    body: copy.body,
    focusSessionId: nextSession?.id ?? null,
    usedModelId: copy.usedModelId,
    ...result,
  };
}
