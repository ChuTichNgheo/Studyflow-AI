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
import { goals, studySessions, tasks } from "@/db/schema";
import { draftAntiProcrastinationCopy } from "@/lib/ai/notifications";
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
          url: "/",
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
      const todaySessions = db
        .select()
        .from(studySessions)
        .where(eq(studySessions.status, "scheduled"))
        .all()
        .filter((s) => getVNDateString(s.startAt.getTime()) === vnNow.dateStr);

      const copy = await draftAntiProcrastinationCopy({
        scenario: "morning_brief",
        todaySessionsCount: todaySessions.length,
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
