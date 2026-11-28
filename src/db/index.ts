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

// Tự động bổ sung cột Phase 8B (Học kỳ, Tín chỉ, GPA tích lũy 4 năm) trên SQLite cũ mà không mất dữ liệu
function ensurePhase8BSubjectColumns(conn: Database.Database) {
  try {
    const cols = (
      conn.prepare("PRAGMA table_info(subjects)").all() as Array<{
        name: string;
      }>
    ).map((c) => c.name);
    if (cols.length === 0) return;
    if (!cols.includes("semester")) {
      conn.exec(
        "ALTER TABLE subjects ADD COLUMN semester TEXT NOT NULL DEFAULT 'HK1 2026-2027'"
      );
    }
    if (!cols.includes("status")) {
      conn.exec(
        "ALTER TABLE subjects ADD COLUMN status TEXT NOT NULL DEFAULT 'active'"
      );
    }
    if (!cols.includes("final_score_10")) {
      conn.exec("ALTER TABLE subjects ADD COLUMN final_score_10 REAL");
    }
    if (!cols.includes("category_group")) {
      conn.exec(
        "ALTER TABLE subjects ADD COLUMN category_group TEXT NOT NULL DEFAULT 'major'"
      );
    }
  } catch (err) {
    console.warn("[StudyFlow DB] Phase 8B column check warning:", err);
  }
}

ensurePhase8BSubjectColumns(sqlite);

// Tự động tạo bảng Phase 8C (Checklist Chuẩn đầu ra 4 năm & Điểm Phục vụ Cộng đồng) trên SQLite hiện có
function ensurePhase8CGraduationTable(conn: Database.Database) {
  try {
    conn.exec(`
      CREATE TABLE IF NOT EXISTS graduation_milestones (
        id TEXT PRIMARY KEY NOT NULL,
        key TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'not_started',
        current_value REAL NOT NULL DEFAULT 0,
        target_value REAL NOT NULL DEFAULT 1,
        unit TEXT NOT NULL DEFAULT 'mục',
        target_year INTEGER NOT NULL DEFAULT 4,
        deadline_date TEXT,
        notes TEXT,
        updated_at INTEGER NOT NULL
      );
    `);
  } catch (err) {
    console.warn("[StudyFlow DB] Phase 8C table init warning:", err);
  }
}

ensurePhase8CGraduationTable(sqlite);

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
