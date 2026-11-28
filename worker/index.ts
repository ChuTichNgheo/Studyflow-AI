import fs from "node:fs";
import path from "node:path";
import cron from "node-cron";
import { and, eq, gte, isNull, lte } from "drizzle-orm";

// Nạp .env.local / .env trước khi khởi tạo DB & AI provider
function loadLocalEnvFiles() {
  for (const fileName of [".env", ".env.local"]) {
    const fullPath = path.resolve(process.cwd(), fileName);
    if (!fs.existsSync(fullPath)) continue;
    const raw = fs.readFileSync(fullPath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
      if (key && !(key in process.env)) {
        process.env[key] = val;
      }
    }
  }
}

loadLocalEnvFiles();

import { db, getOrCreatePreferences } from "@/db";
import { fixedBlocks, goals, studySessions, subjectItems, subjects, tasks } from "@/db/schema";
import { draftAntiProcrastinationCopy } from "@/lib/ai/notifications";
import {
  buildClassPrepContext,
  findUpcomingClassesInWindow,
  matchSubjectForClassTitle,
} from "@/lib/push/class-prep";
import {
  buildEventPrepContext,
  findUpcomingCampusEventsInWindow,
} from "@/lib/push/event-prep";
import { sendPushToAllSubscribers } from "@/lib/push/web-push";
import {
  MINUTE_MS,
  VN_TIMEZONE,
  formatVNRange,
  getVNDateString,
  toVNDateParts,
} from "@/lib/scheduler/timezone";

let isTickRunning = false;

async function runWorkerTick() {
  if (isTickRunning) return;
  isTickRunning = true;

  try {
    const nowMs = Date.now();
    const vnNow = toVNDateParts(nowMs);
    const pref = await getOrCreatePreferences();

    // 1. Quét các phiên tự học sắp bắt đầu trong vòng `remindBeforeMinutes` phút mà chưa nhắc
    const windowEndMs = nowMs + Math.max(1, pref.remindBeforeMinutes) * MINUTE_MS;
    const dueSessions = db
      .select()
      .from(studySessions)
      .where(
        and(
          eq(studySessions.status, "scheduled"),
          isNull(studySessions.remindedAt),
          gte(studySessions.startAt, new Date(nowMs - 2 * MINUTE_MS)),
          lte(studySessions.startAt, new Date(windowEndMs))
        )
      )
      .all();

    if (dueSessions.length > 0) {
      const allTasks = db.select().from(tasks).all();
      const allGoals = db.select().from(goals).all();
      const taskMap = new Map(allTasks.map((t) => [t.id, t]));
      const goalMap = new Map(allGoals.map((g) => [g.id, g]));

      for (const session of dueSessions) {
        const task = taskMap.get(session.taskId);
        const goal = goalMap.get(session.goalId);
        const copy = await draftAntiProcrastinationCopy({
          scenario: "session_reminder",
          taskTitle: task?.title ?? "Phiên tự học",
          goalTitle: goal?.title ?? "Mục tiêu học tập",
          timeRange: formatVNRange(
            session.startAt.getTime(),
            session.endAt.getTime()
          ),
          remindBeforeMinutes: pref.remindBeforeMinutes,
        });

        const res = await sendPushToAllSubscribers({
          type: "session_reminder",
          referenceKey: `session:${session.id}`,
          title: copy.title,
          body: copy.body,
          url: `/?focus=${session.id}`,
        });

        db.update(studySessions)
          .set({ remindedAt: new Date(nowMs) })
          .where(eq(studySessions.id, session.id))
          .run();

        console.log(
          `[StudyFlow Worker] Reminder sent for "${task?.title}" -> ${res.sentDevices}/${res.totalSubscribers} device(s)`
        );
      }
    }

    // 2. Bản tin sáng đúng giờ (VD: 07:30 giờ VN) — Idempotent qua referenceKey = morning:YYYY-MM-DD
    if (vnNow.timeStr === pref.morningBriefTime) {
      const allScheduled = db
        .select()
        .from(studySessions)
        .where(eq(studySessions.status, "scheduled"))
        .all();

      const todaySessions = allScheduled.filter(
        (s) => getVNDateString(s.startAt.getTime()) === vnNow.dateStr
      );
      const missedCount = allScheduled.filter(
        (s) => s.endAt.getTime() < nowMs
      ).length;

      const copy = await draftAntiProcrastinationCopy({
        scenario: "morning_brief",
        todaySessionsCount: todaySessions.length,
        missedSessionsCount: missedCount,
      });

      const res = await sendPushToAllSubscribers({
        type: "morning_brief",
        referenceKey: `morning:${vnNow.dateStr}`,
        title: copy.title,
        body: copy.body,
        url: "/",
      });

      if (!res.alreadySent) {
        console.log(
          `[StudyFlow Worker] Morning brief (${vnNow.dateStr}) -> ${res.sentDevices}/${res.totalSubscribers} device(s)`
        );
      }
    }

    // 3. Check-in tiến độ buổi tối (VD: 21:30 giờ VN) — Idempotent qua referenceKey = evening:YYYY-MM-DD
    if (vnNow.timeStr === pref.eveningCheckinTime) {
      const unfinishedToday = db
        .select()
        .from(studySessions)
        .where(eq(studySessions.status, "scheduled"))
        .all()
        .filter((s) => getVNDateString(s.startAt.getTime()) === vnNow.dateStr);

      const copy = await draftAntiProcrastinationCopy({
        scenario: "evening_checkin",
        unfinishedTodayCount: unfinishedToday.length,
      });

      const res = await sendPushToAllSubscribers({
        type: "evening_checkin",
        referenceKey: `evening:${vnNow.dateStr}`,
        title: copy.title,
        body: copy.body,
        url: "/",
      });

      if (!res.alreadySent) {
        console.log(
          `[StudyFlow Worker] Evening check-in (${vnNow.dateStr}) -> ${res.sentDevices}/${res.totalSubscribers} device(s)`
        );
      }
    }

    // 4. Proactive Class Prep (Chặng 5D): Trước giờ lên lớp cố định 30 phút
    //    Tự kiểm tra kho môn học đó có Bài tập hay Ảnh điểm cộng nào không -> bắn Push nhắc mang đi!
    const allFixed = db.select().from(fixedBlocks).all();
    const upcomingClasses = findUpcomingClassesInWindow(nowMs, allFixed, 30);

    if (upcomingClasses.length > 0) {
      const allSubjects = db.select().from(subjects).all();
      const allItems = db.select().from(subjectItems).all();

      for (const match of upcomingClasses) {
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
        });

        const res = await sendPushToAllSubscribers({
          type: "class_prep",
          referenceKey: `class_prep:${match.block.id}:${match.dateStr}`,
          title: copy.title,
          body: copy.body,
          url: prep.subjectId ? `/?subject=${prep.subjectId}` : "/",
        });

        if (!res.alreadySent) {
          console.log(
            `[StudyFlow Worker] Class Prep for "${prep.className}" -> ${res.sentDevices}/${res.totalSubscribers} device(s)`
          );
        }
      }
    }

    // 5. Proactive Campus Event Prep (Chặng 7B): Trước sự kiện trường / hoạt động ĐRL 30 phút
    //    Nhắc mang thẻ SV quét QR & chụp 1 ảnh check-in làm minh chứng Điểm Rèn Luyện!
    const upcomingEvents = findUpcomingCampusEventsInWindow(nowMs, allFixed, 30);
    if (upcomingEvents.length > 0) {
      const allSubjects = db.select().from(subjects).all();
      for (const ev of upcomingEvents) {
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
        });

        const res = await sendPushToAllSubscribers({
          type: "event_prep",
          referenceKey: `event_prep:${ev.block.id}:${ev.dateStr}`,
          title: copy.title,
          body: copy.body,
          url: ctx.drlSubjectId ? `/?subject=${ctx.drlSubjectId}` : "/",
        });

        if (!res.alreadySent) {
          console.log(
            `[StudyFlow Worker] Event Prep for "${ctx.eventTitle}" -> ${res.sentDevices}/${res.totalSubscribers} device(s)`
          );
        }
      }
    }
  } catch (err) {
    console.error("[StudyFlow Worker] Tick error:", err);
  } finally {
    isTickRunning = false;
  }
}

console.log(
  `[StudyFlow Worker] Started proactive scheduler (${VN_TIMEZONE}) — scanning every minute.`
);

// Chạy 1 lượt ngay lúc khởi động và lặp mỗi phút
void runWorkerTick();
cron.schedule("* * * * *", () => {
  void runWorkerTick();
});
