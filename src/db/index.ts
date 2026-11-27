import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";
import type { SchedulerPreferences, StudyPeriod } from "@/lib/scheduler";

const rawDbUrl = process.env.DATABASE_URL || "./data/studyflow.db";
const dbFilePath = path.resolve(process.cwd(), rawDbUrl.replace(/^file:/, ""));

fs.mkdirSync(path.dirname(dbFilePath), { recursive: true });

// Tránh mở nhiều kết nối SQLite khi Next.js dev mode hot-reload
const globalForDb = globalThis as unknown as {
  __studyflowSqlite?: Database.Database;
};

const sqlite =
  globalForDb.__studyflowSqlite ??
  new Database(dbFilePath);

if (process.env.NODE_ENV !== "production") {
  globalForDb.__studyflowSqlite = sqlite;
}

sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");

export const db = drizzle(sqlite, { schema });
export { sqlite, dbFilePath };

export async function getOrCreatePreferences(): Promise<schema.UserPreference> {
  const existing = db
    .select()
    .from(schema.userPreferences)
    .where(eq(schema.userPreferences.id, 1))
    .get();

  if (existing) return existing;

  const created: schema.NewUserPreference = {
    id: 1,
    displayName: "Sinh viên LHU",
    timezone: "Asia/Ho_Chi_Minh",
    sleepStart: "23:00",
    sleepEnd: "06:30",
    preferredSlotsJson: JSON.stringify(["evening", "morning", "afternoon"]),
    defaultSessionMinutes: 60,
    maxDailyStudyMinutes: 180,
    breakMinutes: 15,
    remindBeforeMinutes: 15,
    morningBriefTime: "07:30",
    eveningCheckinTime: "21:30",
    updatedAt: new Date(),
  };

  db.insert(schema.userPreferences).values(created).onConflictDoNothing().run();

  return db
    .select()
    .from(schema.userPreferences)
    .where(eq(schema.userPreferences.id, 1))
    .get()!;
}

export function toSchedulerPreferences(
  pref: schema.UserPreference
): SchedulerPreferences {
  let preferredSlots: StudyPeriod[] = ["evening", "morning", "afternoon"];
  try {
    const parsed = JSON.parse(pref.preferredSlotsJson);
    if (Array.isArray(parsed) && parsed.length > 0) {
      preferredSlots = parsed.filter(
        (p): p is StudyPeriod =>
          p === "morning" || p === "afternoon" || p === "evening"
      );
    }
  } catch {
    // Giữ mặc định nếu JSON lỗi
  }

  return {
    timezone: pref.timezone || "Asia/Ho_Chi_Minh",
    sleepStart: pref.sleepStart,
    sleepEnd: pref.sleepEnd,
    preferredSlots:
      preferredSlots.length > 0
        ? preferredSlots
        : ["evening", "morning", "afternoon"],
    defaultSessionMinutes: pref.defaultSessionMinutes,
    maxDailyStudyMinutes: pref.maxDailyStudyMinutes,
    breakMinutes: pref.breakMinutes,
  };
}
