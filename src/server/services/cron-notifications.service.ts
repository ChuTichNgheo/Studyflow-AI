import type { PgExecutor } from "@/db/pg";
import { draftAntiProcrastinationCopy } from "@/lib/ai/notifications";
import type { DigestEmailItem } from "@/lib/email/templates";
import {
  buildClassPrepContext,
  findUpcomingClassesInWindow,
  matchSubjectForClassTitle,
} from "@/lib/push/class-prep";
import {
  buildEventPrepContext,
  findUpcomingCampusEventsInWindow,
} from "@/lib/push/event-prep";
import {
  MINUTE_MS,
  formatZonedRange,
  getZonedDateParts,
  matchLocalTimeWindow,
} from "@/lib/scheduler/timezone";
import { logEvent } from "@/server/logger";
import { listFixedBlocksByWorkspace } from "@/server/repositories/fixed-blocks.repository";
import { listGoalsByWorkspace } from "@/server/repositories/goals.repository";
import { findNotificationLogByReferenceKeyInWorkspace } from "@/server/repositories/notification-logs.repository";
import { getOrCreatePreferencesForWorkspace } from "@/server/repositories/preferences.repository";
import {
  listDueUnremindedSessionsInWorkspace,
  listSessionsByWorkspace,
  markSessionRemindedInWorkspace,
} from "@/server/repositories/sessions.repository";
import { listSubjectItemsByWorkspace } from "@/server/repositories/subject-items.repository";
import { listSubjectsByWorkspace } from "@/server/repositories/subjects.repository";
import { listTasksByWorkspace } from "@/server/repositories/tasks.repository";
import {
  listActiveWorkspacesWithOwners,
  type ActiveWorkspaceWithOwner,
} from "@/server/repositories/workspaces.repository";
import {
  dispatchWorkspaceNotification,
  type DispatchNotificationResult,
  type NotificationDispatcherDeps,
} from "./notification-dispatcher.service";

export type CronJobName = "reminders" | "daily_brief" | "evening_checkin";

export interface CronRunOptions {
  nowMs?: number;
  workspaceId?: string;
  windowMinutes?: number;
  skipAi?: boolean;
  requestId?: string;
  deps?: NotificationDispatcherDeps;
}

export interface CronJobSummary {
  job: CronJobName;
  runAt: string;
  workspacesScanned: number;
  dispatched: number;
  sentWebPush: number;
  sentEmail: number;
  sentInApp: number;
  skippedDuplicate: number;
  skippedOutOfWindow: number;
  failed: number;
  workspaceErrors: number;
  durationMs: number;
}

function createEmptySummary(job: CronJobName, nowMs: number): CronJobSummary {
  return {
    job,
    runAt: new Date(nowMs).toISOString(),
    workspacesScanned: 0,
    dispatched: 0,
    sentWebPush: 0,
    sentEmail: 0,
    sentInApp: 0,
    skippedDuplicate: 0,
    skippedOutOfWindow: 0,
    failed: 0,
    workspaceErrors: 0,
    durationMs: 0,
  };
}

function recordDispatchOutcome(
  summary: CronJobSummary,
  result: DispatchNotificationResult
): void {
  if (result.alreadySent) {
    summary.skippedDuplicate++;
    return;
  }

  summary.dispatched++;
  if (result.status === "failed") {
    summary.failed++;
    return;
  }

  if (result.channel === "web_push") {
    summary.sentWebPush++;
  } else if (result.channel === "email") {
    summary.sentEmail++;
  } else if (result.channel === "in_app") {
    summary.sentInApp++;
  }
}

async function runRemindersForWorkspace(
  db: PgExecutor,
  ws: ActiveWorkspaceWithOwner,
  nowMs: number,
  summary: CronJobSummary,
  options: CronRunOptions
): Promise<void> {
  const pref = await getOrCreatePreferencesForWorkspace(
    db,
    ws.workspaceId,
    ws.userId
  );

  // 1. Study Session Reminders (within remindBeforeMinutes window)
  const windowEndMs = nowMs + Math.max(1, pref.remindBeforeMinutes) * MINUTE_MS;
  const dueSessions = await listDueUnremindedSessionsInWorkspace(
    db,
    ws.workspaceId,
    new Date(nowMs - 2 * MINUTE_MS),
    new Date(windowEndMs)
  );

  if (dueSessions.length > 0) {
    const [allTasks, allGoals] = await Promise.all([
      listTasksByWorkspace(db, ws.workspaceId),
      listGoalsByWorkspace(db, ws.workspaceId),
    ]);
    const taskMap = new Map(allTasks.map((t) => [t.id, t]));
    const goalMap = new Map(allGoals.map((g) => [g.id, g]));

    for (const session of dueSessions) {
      const referenceKey = `session:${session.id}`;
      const existing = await findNotificationLogByReferenceKeyInWorkspace(
        db,
        ws.workspaceId,
        referenceKey
      );
      if (existing) {
        summary.skippedDuplicate++;
        await markSessionRemindedInWorkspace(
          db,
          ws.workspaceId,
          session.id,
          new Date(nowMs)
        );
        continue;
      }

      const task = taskMap.get(session.taskId);
      const goal = goalMap.get(session.goalId);
      const timeRange = formatZonedRange(
        session.startAt.getTime(),
        session.endAt.getTime(),
        ws.timezone
      );

      const copy = await draftAntiProcrastinationCopy({
        scenario: "session_reminder",
        taskTitle: task?.title ?? "Phiên tự học",
        goalTitle: goal?.title ?? "Mục tiêu học tập",
        timeRange,
        remindBeforeMinutes: pref.remindBeforeMinutes,
        skipAi: options.skipAi,
      });

      const res = await dispatchWorkspaceNotification(
        db,
        ws,
        {
          type: "session_reminder",
          referenceKey,
          title: copy.title,
          body: copy.body,
          url: `/?focus=${session.id}`,
          digestItems: [
            {
              label: task?.title ?? "Phiên tự học",
              meta: `${timeRange} · ${goal?.title ?? "Mục tiêu"}`,
            },
          ],
        },
        options.deps
      );

      await markSessionRemindedInWorkspace(
        db,
        ws.workspaceId,
        session.id,
        new Date(nowMs)
      );

      recordDispatchOutcome(summary, res);
    }
  }

  // 2. Proactive Class Prep (30 minutes before fixed class blocks)
  const allFixed = await listFixedBlocksByWorkspace(db, ws.workspaceId);
  const upcomingClasses = findUpcomingClassesInWindow(
    nowMs,
    allFixed,
    30,
    ws.timezone
  );
  const upcomingEvents = findUpcomingCampusEventsInWindow(
    nowMs,
    allFixed,
    30,
    3,
    ws.timezone
  );

  if (upcomingClasses.length > 0 || upcomingEvents.length > 0) {
    const [allSubjects, allItems] = await Promise.all([
      listSubjectsByWorkspace(db, ws.workspaceId),
      upcomingClasses.length > 0
        ? listSubjectItemsByWorkspace(db, ws.workspaceId)
        : Promise.resolve([]),
    ]);

    for (const match of upcomingClasses) {
      const referenceKey = `class_prep:${match.block.id}:${match.dateStr}`;
      const existing = await findNotificationLogByReferenceKeyInWorkspace(
        db,
        ws.workspaceId,
        referenceKey
      );
      if (existing) {
        summary.skippedDuplicate++;
        continue;
      }

      const matchedSubject = matchSubjectForClassTitle(
        match.block.title,
        allSubjects
      );
      const prep = buildClassPrepContext({
        className: match.block.title,
        startTime: match.block.startTime,
        minutesUntilStart: match.minutesUntilStart,
        subject: matchedSubject,
        items: allItems,
      });

      const copy = await draftAntiProcrastinationCopy({
        scenario: "class_prep",
        className: prep.className,
        classRoom: prep.room,
        classStartTime: prep.startTime,
        minutesUntilClass: prep.minutesUntilStart,
        homeworkTitles: prep.homeworkTitles,
        bonusCount: prep.bonusCount,
        bonusPhotoCount: prep.bonusPhotoCount,
        skipAi: options.skipAi,
      });

      const digestItems: DigestEmailItem[] = [
        {
          label: `${prep.className}${prep.room ? ` (${prep.room})` : ""}`,
          meta: `Bắt đầu lúc ${prep.startTime}`,
        },
        ...prep.homeworkTitles.map((hw) => ({
          label: `Bài tập cần mang: ${hw}`,
        })),
      ];
      if (prep.bonusCount > 0) {
        digestItems.push({
          label: `${prep.bonusCount} minh chứng điểm cộng sẵn sàng đối chiếu`,
          meta:
            prep.bonusPhotoCount > 0
              ? `${prep.bonusPhotoCount} ảnh gốc`
              : undefined,
        });
      }

      const res = await dispatchWorkspaceNotification(
        db,
        ws,
        {
          type: "class_prep",
          referenceKey,
          title: copy.title,
          body: copy.body,
          url: prep.subjectId ? `/?subject=${prep.subjectId}` : "/",
          digestItems,
        },
        options.deps
      );

      recordDispatchOutcome(summary, res);
    }

    // 3. Proactive Campus / DRL Event Prep (30 minutes before one-off event)
    for (const ev of upcomingEvents) {
      const referenceKey = `event_prep:${ev.block.id}:${ev.dateStr}`;
      const existing = await findNotificationLogByReferenceKeyInWorkspace(
        db,
        ws.workspaceId,
        referenceKey
      );
      if (existing) {
        summary.skippedDuplicate++;
        continue;
      }

      const ctx = buildEventPrepContext({
        eventTitle: ev.block.title,
        startTime: ev.block.startTime,
        endTime: ev.block.endTime,
        minutesUntilStart: ev.minutesUntilStart,
        subjects: allSubjects,
      });

      const copy = await draftAntiProcrastinationCopy({
        scenario: "event_prep",
        eventTitle: ctx.eventTitle,
        eventStartTime: ctx.startTime,
        minutesUntilEvent: ctx.minutesUntilStart,
        isDrlEvent: ctx.isDrlEvent,
        skipAi: options.skipAi,
      });

      const digestItems: DigestEmailItem[] = [
        {
          label: ctx.eventTitle,
          meta: `${ctx.startTime}–${ctx.endTime}`,
        },
        ...ctx.checklist.map((item) => ({ label: item })),
      ];

      const res = await dispatchWorkspaceNotification(
        db,
        ws,
        {
          type: "event_prep",
          referenceKey,
          title: copy.title,
          body: copy.body,
          url: ctx.drlSubjectId ? `/?subject=${ctx.drlSubjectId}` : "/",
          digestItems,
        },
        options.deps
      );

      recordDispatchOutcome(summary, res);
    }
  }
}

export async function runRemindersCron(
  db: PgExecutor,
  options: CronRunOptions = {}
): Promise<CronJobSummary> {
  const startedAtMs = Date.now();
  const nowMs = options.nowMs ?? startedAtMs;
  const summary = createEmptySummary("reminders", nowMs);

  const workspaces = await listActiveWorkspacesWithOwners(db, {
    workspaceId: options.workspaceId,
  });
  summary.workspacesScanned = workspaces.length;

  for (const ws of workspaces) {
    try {
      await runRemindersForWorkspace(db, ws, nowMs, summary, options);
    } catch {
      summary.workspaceErrors++;
      logEvent({
        level: "error",
        requestId: options.requestId ?? "cron-reminders",
        route: "CRON /api/cron/reminders",
        workspaceId: ws.workspaceId,
        errorCode: "CRON_WORKSPACE_TICK_FAILED",
      });
    }
  }

  summary.durationMs = Math.max(0, Date.now() - startedAtMs);
  return summary;
}

export async function runDailyBriefCron(
  db: PgExecutor,
  options: CronRunOptions = {}
): Promise<CronJobSummary> {
  const startedAtMs = Date.now();
  const nowMs = options.nowMs ?? startedAtMs;
  const windowMinutes = options.windowMinutes ?? 30;
  const summary = createEmptySummary("daily_brief", nowMs);

  const workspaces = await listActiveWorkspacesWithOwners(db, {
    workspaceId: options.workspaceId,
  });
  summary.workspacesScanned = workspaces.length;

  for (const ws of workspaces) {
    try {
      const pref = await getOrCreatePreferencesForWorkspace(
        db,
        ws.workspaceId,
        ws.userId
      );

      const windowMatch = matchLocalTimeWindow(
        nowMs,
        pref.morningBriefTime,
        windowMinutes,
        ws.timezone
      );
      if (!windowMatch.matched) {
        summary.skippedOutOfWindow++;
        continue;
      }

      const referenceKey = `morning:${windowMatch.scheduleDateStr}`;
      const existing = await findNotificationLogByReferenceKeyInWorkspace(
        db,
        ws.workspaceId,
        referenceKey
      );
      if (existing) {
        summary.skippedDuplicate++;
        continue;
      }

      const [allScheduled, allTasks] = await Promise.all([
        listSessionsByWorkspace(db, ws.workspaceId, { status: "scheduled" }),
        listTasksByWorkspace(db, ws.workspaceId),
      ]);
      const taskMap = new Map(allTasks.map((t) => [t.id, t]));

      const todaySessions = allScheduled.filter(
        (s) =>
          getZonedDateParts(s.startAt.getTime(), ws.timezone).dateStr ===
          windowMatch.scheduleDateStr
      );
      const missedCount = allScheduled.filter(
        (s) => s.endAt.getTime() < nowMs
      ).length;

      const copy = await draftAntiProcrastinationCopy({
        scenario: "morning_brief",
        todaySessionsCount: todaySessions.length,
        missedSessionsCount: missedCount,
        skipAi: options.skipAi,
      });

      const digestItems: DigestEmailItem[] = todaySessions
        .slice(0, 6)
        .map((s) => ({
          label: taskMap.get(s.taskId)?.title ?? "Phiên tự học",
          meta: formatZonedRange(
            s.startAt.getTime(),
            s.endAt.getTime(),
            ws.timezone
          ),
        }));
      if (missedCount > 0) {
        digestItems.push({
          label: `${missedCount} phiên bị lỡ trước đó`,
          meta: 'Mở app bấm "Xếp bù 1 chạm"',
        });
      }

      const res = await dispatchWorkspaceNotification(
        db,
        ws,
        {
          type: "morning_brief",
          referenceKey,
          title: copy.title,
          body: copy.body,
          url: "/",
          digestItems,
        },
        options.deps
      );

      recordDispatchOutcome(summary, res);
    } catch {
      summary.workspaceErrors++;
      logEvent({
        level: "error",
        requestId: options.requestId ?? "cron-daily-brief",
        route: "CRON /api/cron/daily-brief",
        workspaceId: ws.workspaceId,
        errorCode: "CRON_WORKSPACE_TICK_FAILED",
      });
    }
  }

  summary.durationMs = Math.max(0, Date.now() - startedAtMs);
  return summary;
}

export async function runEveningCheckinCron(
  db: PgExecutor,
  options: CronRunOptions = {}
): Promise<CronJobSummary> {
  const startedAtMs = Date.now();
  const nowMs = options.nowMs ?? startedAtMs;
  const windowMinutes = options.windowMinutes ?? 30;
  const summary = createEmptySummary("evening_checkin", nowMs);

  const workspaces = await listActiveWorkspacesWithOwners(db, {
    workspaceId: options.workspaceId,
  });
  summary.workspacesScanned = workspaces.length;

  for (const ws of workspaces) {
    try {
      const pref = await getOrCreatePreferencesForWorkspace(
        db,
        ws.workspaceId,
        ws.userId
      );

      const windowMatch = matchLocalTimeWindow(
        nowMs,
        pref.eveningCheckinTime,
        windowMinutes,
        ws.timezone
      );
      if (!windowMatch.matched) {
        summary.skippedOutOfWindow++;
        continue;
      }

      const referenceKey = `evening:${windowMatch.scheduleDateStr}`;
      const existing = await findNotificationLogByReferenceKeyInWorkspace(
        db,
        ws.workspaceId,
        referenceKey
      );
      if (existing) {
        summary.skippedDuplicate++;
        continue;
      }

      const [allSessions, allTasks] = await Promise.all([
        listSessionsByWorkspace(db, ws.workspaceId),
        listTasksByWorkspace(db, ws.workspaceId),
      ]);
      const taskMap = new Map(allTasks.map((t) => [t.id, t]));

      const todaySessions = allSessions.filter(
        (s) =>
          getZonedDateParts(s.startAt.getTime(), ws.timezone).dateStr ===
          windowMatch.scheduleDateStr
      );
      const unfinishedToday = todaySessions.filter(
        (s) => s.status === "scheduled"
      );
      const completedTodayCount = todaySessions.filter(
        (s) => s.status === "completed"
      ).length;

      const copy = await draftAntiProcrastinationCopy({
        scenario: "evening_checkin",
        unfinishedTodayCount: unfinishedToday.length,
        skipAi: options.skipAi,
      });

      const digestItems: DigestEmailItem[] = [
        {
          label: `Đã hoàn thành hôm nay: ${completedTodayCount} phiên`,
        },
        ...unfinishedToday.slice(0, 5).map((s) => ({
          label: `Chưa xong: ${taskMap.get(s.taskId)?.title ?? "Phiên tự học"}`,
          meta: formatZonedRange(
            s.startAt.getTime(),
            s.endAt.getTime(),
            ws.timezone
          ),
        })),
      ];

      const res = await dispatchWorkspaceNotification(
        db,
        ws,
        {
          type: "evening_checkin",
          referenceKey,
          title: copy.title,
          body: copy.body,
          url: "/",
          digestItems,
        },
        options.deps
      );

      recordDispatchOutcome(summary, res);
    } catch {
      summary.workspaceErrors++;
      logEvent({
        level: "error",
        requestId: options.requestId ?? "cron-evening-checkin",
        route: "CRON /api/cron/evening-checkin",
        workspaceId: ws.workspaceId,
        errorCode: "CRON_WORKSPACE_TICK_FAILED",
      });
    }
  }

  summary.durationMs = Math.max(0, Date.now() - startedAtMs);
  return summary;
}
