"use client";

import { useMemo } from "react";
import {
  CalendarClock,
  FileWarning,
  Flag,
  GraduationCap,
  Sparkles,
} from "lucide-react";
import {
  addDaysVN,
  fromVNDateMinutes,
  getVNDateString,
  toVNDateParts,
} from "@/lib/scheduler/timezone";
import type { FixedBlockDTO, GoalDTO, SessionDTO } from "@/types/studyflow";

const WEEKDAY_HEADERS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as const;

function toTimestampMs(value: number | string | Date | null | undefined): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : null;
  if (typeof value === "string") {
    const asNum = Number(value);
    if (Number.isFinite(asNum)) return asNum;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function getMondayOfWeekVN(dateStr: string): string {
  const dow = toVNDateParts(fromVNDateMinutes(dateStr, 12 * 60)).dayOfWeek;
  const offsetToMonday = dow === 0 ? -6 : 1 - dow;
  return addDaysVN(dateStr, offsetToMonday);
}

function isExamOrTestTitle(title: string): boolean {
  const lower = title.toLowerCase();
  return (
    lower.includes("kiểm tra") ||
    lower.includes("kiem tra") ||
    lower.includes("thi") ||
    lower.includes("giữa kỳ") ||
    lower.includes("cuối kỳ") ||
    lower.includes("quiz") ||
    lower.includes("exam")
  );
}

function isProjectOrDefenseTitle(title: string): boolean {
  const lower = title.toLowerCase();
  return (
    lower.includes("đồ án") ||
    lower.includes("do an") ||
    lower.includes("thuyết trình") ||
    lower.includes("báo cáo") ||
    lower.includes("project") ||
    lower.includes("nộp bài")
  );
}

interface Calendar30DayViewProps {
  anchorDate: string;
  todayVN: string;
  goals: GoalDTO[];
  sessions: SessionDTO[];
  fixedBlocks: FixedBlockDTO[];
  onPickDay: (dateStr: string) => void;
}

export function Calendar30DayView({
  anchorDate,
  todayVN,
  goals,
  sessions,
  fixedBlocks,
  onPickDay,
}: Calendar30DayViewProps) {
  // Bắt đầu từ Thứ 2 tuần chứa anchorDate và phủ trọn 35 ô (5 tuần = >30 ngày tiếp theo)
  const gridDates = useMemo(() => {
    const startMonday = getMondayOfWeekVN(anchorDate);
    return Array.from({ length: 35 }, (_, i) => addDaysVN(startMonday, i));
  }, [anchorDate]);

  // Cửa sổ 30 ngày tính từ anchorDate để tổng hợp thanh Mốc quan trọng
  const horizon30End = useMemo(() => addDaysVN(anchorDate, 30), [anchorDate]);

  const milestonesIn30Days = useMemo(() => {
    return goals
      .filter((g) => g.status !== "archived")
      .map((g) => {
        const deadlineMs = toTimestampMs(g.deadlineAt);
        if (deadlineMs === null) return null;
        const deadlineDate = getVNDateString(deadlineMs);
        const daysLeft = Math.round(
          (fromVNDateMinutes(deadlineDate, 12 * 60) -
            fromVNDateMinutes(todayVN, 12 * 60)) /
            86_400_000
        );
        return { goal: g, deadlineMs, deadlineDate, daysLeft };
      })
      .filter(
        (m): m is { goal: GoalDTO; deadlineMs: number; deadlineDate: string; daysLeft: number } =>
          m !== null && m.deadlineDate >= anchorDate && m.deadlineDate <= horizon30End
      )
      .sort((a, b) => a.deadlineMs - b.deadlineMs);
  }, [goals, anchorDate, horizon30End, todayVN]);

  const goalsByDeadlineDate = useMemo(() => {
    const map = new Map<string, GoalDTO[]>();
    for (const g of goals) {
      if (g.status === "archived") continue;
      const deadlineMs = toTimestampMs(g.deadlineAt);
      if (deadlineMs === null) continue;
      const d = getVNDateString(deadlineMs);
      const list = map.get(d) ?? [];
      list.push(g);
      map.set(d, list);
    }
    return map;
  }, [goals]);

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, SessionDTO[]>();
    for (const s of sessions) {
      if (s.status === "rescheduled") continue;
      const startMs = toTimestampMs(s.startAt);
      if (startMs === null) continue;
      const d = getVNDateString(startMs);
      const list = map.get(d) ?? [];
      list.push(s);
      map.set(d, list);
    }
    return map;
  }, [sessions]);

  const oneOffEventsByDate = useMemo(() => {
    const map = new Map<string, FixedBlockDTO[]>();
    for (const b of fixedBlocks) {
      if (b.isRecurring || !b.specificDate) continue;
      const list = map.get(b.specificDate) ?? [];
      list.push(b);
      map.set(b.specificDate, list);
    }
    return map;
  }, [fixedBlocks]);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-slate-50/70 dark:bg-slate-950">
      {/* Thanh Mốc Đồ án & Bài kiểm tra nổi bật trong 30 ngày tới */}
      <div className="border-b border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 font-bold text-slate-700 dark:text-slate-200">
              <Flag className="h-3.5 w-3.5 text-rose-500" />
              Mốc quan trọng 30 ngày tới ({milestonesIn30Days.length}):
            </span>

            {milestonesIn30Days.length === 0 ? (
              <span className="text-slate-400">
                Chưa có hạn đồ án hay bài kiểm tra nào trong 30 ngày này.
              </span>
            ) : (
              milestonesIn30Days.slice(0, 4).map(({ goal, deadlineDate, daysLeft }) => {
                const isExam = isExamOrTestTitle(goal.title);
                return (
                  <button
                    key={goal.id}
                    type="button"
                    onClick={() => onPickDay(deadlineDate)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition hover:opacity-85 ${
                      isExam
                        ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                        : "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
                    }`}
                  >
                    {isExam ? (
                      <FileWarning className="h-3 w-3 shrink-0" />
                    ) : (
                      <GraduationCap className="h-3 w-3 shrink-0" />
                    )}
                    <span className="max-w-[160px] truncate">{goal.title}</span>
                    <span className="font-mono text-[10px] opacity-80">
                      ({deadlineDate.slice(8, 10)}/{deadlineDate.slice(5, 7)}
                      {daysLeft >= 0 ? ` · còn ${daysLeft}n` : ""})
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="hidden items-center gap-3 text-[10px] text-slate-500 xl:flex">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-rose-500" />
              Hạn Đồ án
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" />
              Bài kiểm tra / Thi
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-violet-500" />
              Sự kiện trường
            </span>
          </div>
        </div>
      </div>

      {/* Lưới 5 tuần (35 ngày = trọn vẹn 30+ ngày tới) */}
      <div className="flex-1 overflow-auto p-3">
        <div className="flex h-full min-h-[540px] min-w-[680px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          {/* Header Thứ 2 -> Chủ Nhật */}
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/90 text-center text-[11px] font-bold text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
            {WEEKDAY_HEADERS.map((day) => (
              <div
                key={day}
                className="border-r border-slate-200/70 py-2 last:border-r-0 dark:border-slate-800"
              >
                {day}
              </div>
            ))}
          </div>

          {/* 35 Day Cells */}
          <div className="grid flex-1 grid-cols-7 grid-rows-5">
            {gridDates.map((dateStr) => {
              const isToday = dateStr === todayVN;
              const isOutside30 = dateStr < anchorDate || dateStr > horizon30End;
              const dayGoals = goalsByDeadlineDate.get(dateStr) ?? [];
              const daySessions = sessionsByDate.get(dateStr) ?? [];
              const dayEvents = oneOffEventsByDate.get(dateStr) ?? [];

              const hasExam = dayGoals.some((g) => isExamOrTestTitle(g.title));
              const hasProject = dayGoals.some(
                (g) => isProjectOrDefenseTitle(g.title) || !isExamOrTestTitle(g.title)
              );
              const hasImportantMilestone = dayGoals.length > 0;

              const totalMinutes = daySessions.reduce(
                (acc, s) => acc + Math.round((s.endAt - s.startAt) / 60000),
                0
              );
              const doneCount = daySessions.filter(
                (s) => s.status === "completed"
              ).length;

              const dayNum = dateStr.slice(8, 10);
              const monthNum = dateStr.slice(5, 7);

              return (
                <button
                  key={dateStr}
                  type="button"
                  onClick={() => onPickDay(dateStr)}
                  className={`group relative flex flex-col border-b border-r border-slate-100 p-2 text-left transition hover:bg-blue-50/40 dark:border-slate-800/80 dark:hover:bg-slate-800/40 ${
                    hasImportantMilestone
                      ? hasExam && !hasProject
                        ? "bg-amber-50/75 ring-1 ring-inset ring-amber-300 dark:bg-amber-950/30 dark:ring-amber-800"
                        : "bg-rose-50/70 ring-1 ring-inset ring-rose-300 dark:bg-rose-950/30 dark:ring-rose-800"
                      : isToday
                      ? "bg-blue-50/50 dark:bg-blue-950/20"
                      : isOutside30
                      ? "bg-slate-50/70 opacity-55 dark:bg-slate-950/60"
                      : ""
                  }`}
                >
                  {/* Row 1: Day number + Important Badge */}
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`inline-flex items-center justify-center rounded-full text-xs font-bold ${
                        isToday
                          ? "h-6 w-6 bg-blue-600 text-white"
                          : hasImportantMilestone
                          ? "px-1.5 py-0.5 text-rose-700 dark:text-rose-300"
                          : "text-slate-700 dark:text-slate-200"
                      }`}
                    >
                      {dayNum === "01" || dateStr === gridDates[0]
                        ? `${dayNum}/${monthNum}`
                        : dayNum}
                    </span>

                    {hasImportantMilestone && (
                      <span
                        className={`rounded-full px-1.5 py-0.2 text-[9px] font-extrabold uppercase tracking-wide text-white shadow-2xs ${
                          hasExam && !hasProject ? "bg-amber-500" : "bg-rose-600"
                        }`}
                      >
                        {hasExam && !hasProject ? "Kiểm tra" : "Hạn chót"}
                      </span>
                    )}
                  </div>

                  {/* Row 2: Highlighted Deadlines / Exams */}
                  <div className="mt-1.5 flex-1 space-y-1 overflow-hidden">
                    {dayGoals.slice(0, 2).map((g) => {
                      const isExam = isExamOrTestTitle(g.title);
                      return (
                        <div
                          key={g.id}
                          className={`flex items-center gap-1 truncate rounded-md px-1.5 py-0.5 text-[10px] font-bold text-white shadow-2xs ${
                            isExam ? "bg-amber-500" : "bg-rose-600"
                          }`}
                          title={`Hạn chót: ${g.title}`}
                        >
                          {isExam ? (
                            <FileWarning className="h-2.5 w-2.5 shrink-0" />
                          ) : (
                            <Flag className="h-2.5 w-2.5 shrink-0" />
                          )}
                          <span className="truncate">{g.title}</span>
                        </div>
                      );
                    })}

                    {/* One-off Campus / Busy Events */}
                    {dayEvents.slice(0, 1).map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-center gap-1 truncate rounded-md border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-800 dark:border-violet-800 dark:bg-violet-950/60 dark:text-violet-200"
                        title={`${ev.title} (${ev.startTime}-${ev.endTime})`}
                      >
                        <Sparkles className="h-2.5 w-2.5 shrink-0" />
                        <span className="truncate">
                          {ev.startTime} {ev.title}
                        </span>
                      </div>
                    ))}

                    {/* Compact Study Sessions Counter */}
                    {daySessions.length > 0 && (
                      <div className="flex items-center justify-between gap-1 rounded-md bg-blue-50/90 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                        <span className="inline-flex items-center gap-1 truncate">
                          <CalendarClock className="h-2.5 w-2.5 shrink-0" />
                          {daySessions.length} phiên
                        </span>
                        <span className="font-mono text-[9px] opacity-80">
                          {Math.round((totalMinutes / 60) * 10) / 10}h
                          {doneCount > 0 ? ` · ✓${doneCount}` : ""}
                        </span>
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
