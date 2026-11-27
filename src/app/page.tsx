import { asc } from "drizzle-orm";
import {
  CalendarCheck2,
  Cpu,
  Database,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { db, getOrCreatePreferences } from "@/db";
import { fixedBlocks, goals, studySessions, tasks } from "@/db/schema";
import { getAIRoutingStatus } from "@/lib/ai/provider";
import { formatVNRange } from "@/lib/scheduler";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const pref = await getOrCreatePreferences();
  const allFixed = db.select().from(fixedBlocks).all();
  const allGoals = db.select().from(goals).all();
  const allTasks = db.select().from(tasks).all();
  const upcomingSessions = db
    .select()
    .from(studySessions)
    .orderBy(asc(studySessions.startAt))
    .all()
    .slice(0, 6);

  const taskMap = new Map(allTasks.map((t) => [t.id, t]));
  const aiStatus = getAIRoutingStatus();

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-6 dark:border-slate-800">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
            <Sparkles className="h-3.5 w-3.5" />
            Phase 1 Ready — Foundation & Deterministic Engine
          </div>
          <h1 className="text-3xl font-bold tracking-tight">StudyFlow AI</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Zero-Friction AI Study Planner • Kiến trúc lai Hybrid AI +
            Deterministic Scheduler (Asia/Ho_Chi_Minh)
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          <ShieldCheck className="h-4 w-4" />
          0% Overlap Engine Active
        </div>
      </header>

      <section className="mb-8 grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-500">
            <Database className="h-4 w-4 text-blue-600" />
            SQLite + Drizzle ORM
          </div>
          <p className="text-2xl font-bold">
            {allGoals.length} mục tiêu · {upcomingSessions.length}+ phiên học
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {allFixed.length} khung giờ TKB cố định · Giờ ngủ {pref.sleepStart}–
            {pref.sleepEnd}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-500">
            <Cpu className="h-4 w-4 text-violet-600" />
            Flagship AI Routing (.env)
          </div>
          <p className="truncate text-sm font-semibold">
            Deep: <span className="font-mono text-violet-600">{aiStatus.models.deep}</span>
          </p>
          <p className="truncate text-xs text-slate-500">
            Primary: <span className="font-mono">{aiStatus.models.primary}</span> · Fast:{" "}
            <span className="font-mono">{aiStatus.models.fast}</span>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-500">
            <CalendarCheck2 className="h-4 w-4 text-emerald-600" />
            Bước kế tiếp: Phase 2
          </div>
          <p className="text-sm font-medium">
            Split-View Chat AI + Voice tiếng Việt + OCR ảnh Thời khóa biểu +
            Calendar Grid tuần/ngày.
          </p>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-4 text-lg font-semibold">
          Lịch tự học đã được Deterministic Scheduler xếp sẵn (dữ liệu mẫu)
        </h2>
        {upcomingSessions.length === 0 ? (
          <p className="text-sm text-slate-500">
            Chưa có phiên học nào. Chạy <code>npm.cmd run db:seed</code> để tạo
            dữ liệu mẫu.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {upcomingSessions.map((session) => {
              const task = taskMap.get(session.taskId);
              return (
                <div
                  key={session.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                >
                  <div>
                    <p className="font-medium">
                      {task?.title ?? "Phiên học"}
                    </p>
                    {session.aiMotivationNote && (
                      <p className="text-xs text-slate-500">
                        {session.aiMotivationNote}
                      </p>
                    )}
                  </div>
                  <span className="rounded-lg bg-slate-100 px-3 py-1 font-mono text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {formatVNRange(
                      session.startAt.getTime(),
                      session.endAt.getTime()
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
