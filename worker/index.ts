import fs from "node:fs";
import path from "node:path";
import cron from "node-cron";

// Nạp .env / .env.local trước khi khởi tạo Postgres, Resend & AI provider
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

import { getPgDb } from "@/db/pg";
import { VN_TIMEZONE } from "@/lib/scheduler/timezone";
import {
  runDailyBriefCron,
  runEveningCheckinCron,
  runRemindersCron,
} from "@/server/services/cron-notifications.service";

let isTickRunning = false;

async function runLocalWorkerTick() {
  if (isTickRunning) return;
  isTickRunning = true;

  try {
    if (!process.env.DATABASE_URL?.trim()) {
      return;
    }

    const pgDb = getPgDb();
    const nowMs = Date.now();
    const requestId = `local-worker-${nowMs}`;

    const [reminders, brief, checkin] = await Promise.all([
      runRemindersCron(pgDb, { nowMs, requestId }),
      runDailyBriefCron(pgDb, { nowMs, requestId, windowMinutes: 15 }),
      runEveningCheckinCron(pgDb, { nowMs, requestId, windowMinutes: 15 }),
    ]);

    const totalDispatched =
      reminders.dispatched + brief.dispatched + checkin.dispatched;
    if (totalDispatched > 0) {
      console.log(
        `[StudyFlow Local Worker] Dispatched=${totalDispatched} (push=${
          reminders.sentWebPush + brief.sentWebPush + checkin.sentWebPush
        }, email=${
          reminders.sentEmail + brief.sentEmail + checkin.sentEmail
        }, in_app=${
          reminders.sentInApp + brief.sentInApp + checkin.sentInApp
        })`
      );
    }
  } catch (err) {
    console.error("[StudyFlow Local Worker] Tick error:", err);
  } finally {
    isTickRunning = false;
  }
}

console.log(
  `[StudyFlow Local Worker] Started thin local runner (${VN_TIMEZONE}) — delegating to Cloud Cron service every minute.`
);

void runLocalWorkerTick();
cron.schedule("* * * * *", () => {
  void runLocalWorkerTick();
});
