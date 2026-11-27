import { NextResponse } from "next/server";
import { db, dbFilePath, getOrCreatePreferences } from "@/db";
import { fixedBlocks, goals, studySessions, tasks } from "@/db/schema";
import { getAIRoutingStatus } from "@/lib/ai/provider";
import { VN_TIMEZONE } from "@/lib/scheduler";

export async function GET() {
  try {
    const preferences = await getOrCreatePreferences();
    const counts = {
      fixedBlocks: db.select().from(fixedBlocks).all().length,
      goals: db.select().from(goals).all().length,
      tasks: db.select().from(tasks).all().length,
      studySessions: db.select().from(studySessions).all().length,
    };

    return NextResponse.json({
      status: "ok",
      app: "StudyFlow AI",
      phase: 1,
      timezone: VN_TIMEZONE,
      database: {
        engine: "SQLite (better-sqlite3 + Drizzle ORM)",
        path: dbFilePath,
        counts,
      },
      preferences: {
        displayName: preferences.displayName,
        sleepWindow: `${preferences.sleepStart} - ${preferences.sleepEnd}`,
        defaultSessionMinutes: preferences.defaultSessionMinutes,
        maxDailyStudyMinutes: preferences.maxDailyStudyMinutes,
      },
      aiRouting: getAIRoutingStatus(),
    });
  } catch (error) {
    return NextResponse.json(
      {
        status: "error",
        message: error instanceof Error ? error.message : "Database check failed",
      },
      { status: 500 }
    );
  }
}
