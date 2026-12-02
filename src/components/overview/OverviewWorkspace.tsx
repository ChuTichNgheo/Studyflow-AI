"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  Flame,
  Play,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import { usePersona } from "@/components/persona/PersonaProvider";
import { SegmentedArcGauge } from "@/components/ui/SegmentedArcGauge";
import type { PersonaTabKey } from "@/config/personas";
import { addDaysVN, getVNDateString, toVNDateParts } from "@/lib/scheduler/timezone";
import { computeDrlSummary, isDrlSubjectName } from "@/lib/subjects/drl";
import { computeFourYearAcademicSummary } from "@/lib/subjects/gpa";
import type {
  CurrentUserSummaryDTO,
  GraduationMilestoneDTO,
  ScheduleSnapshotDTO,
  SessionDTO,
  SubjectDTO,
  WorkspaceSummaryDTO,
} from "@/types/studyflow";

interface OverviewWorkspaceProps {
  user: CurrentUserSummaryDTO;
  activeWorkspace: WorkspaceSummaryDTO;
  schedule: ScheduleSnapshotDTO;
  subjects: SubjectDTO[];
  milestones: GraduationMilestoneDTO[];
  onNavigateTab: (tab: PersonaTabKey) => void;
  onStartFocus: (session: SessionDTO) => void;
  onOpenReschedule: () => void;
  onAskAiPrompt: (prompt: string) => void;
}

const SHORT_DAY_VN = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"] as const;

function getGreetingByHour(hour: number): string {
  if (hour < 12) return "Chào buổi sáng";
  if (hour < 18) return "Chào buổi chiều";
  return "Chào buổi tối";
}

function formatHoursLabel(minutes: number): string {
  if (minutes <= 0) return "0g";
  const hrs = minutes / 60;
  return Number.isInteger(hrs) ? `${hrs}g` : `${hrs.toFixed(1)}g`;
}

export function OverviewWorkspace({
  user,
  activeWorkspace,
  schedule,
  subjects,
  milestones,
  onNavigateTab,
  onStartFocus,
  onOpenReschedule,
  onAskAiPrompt,
}: OverviewWorkspaceProps) {
  const persona = usePersona();
  const [gaugeMode, setGaugeMode] = useState<"sessions" | "roadmap" | "gpa">(
    "sessions"
  );
  const [clientNowMs, setClientNowMs] = useState<number | null>(null);

  useEffect(() => {
    setClientNowMs(Date.now());
    const id = window.setInterval(() => setClientNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Use deterministic anchor during SSR to avoid React hydration mismatch, then live clock on client
  const nowMs = clientNowMs ?? 1_767_225_600_000;
  const nowParts = toVNDateParts(nowMs);
  const todayStr = getVNDateString(nowMs);

  const {
    todaySessions,
    upcomingSession,
    completedCount,
    scheduledCount,
    missedCount,
    weekScheduledMinutes,
    todayMinutes,
    sevenDayBars,
    atRiskGoals,
    activeGoals,
  } = useMemo(() => {
    const validSessions = schedule.sessions.filter(
      (s) => s.status !== "rescheduled"
    );

    const todayList = validSessions
      .filter((s) => toVNDateParts(s.startAt).dateStr === todayStr)
      .sort((a, b) => a.startAt - b.startAt);

    const nextSess =
      validSessions
        .filter((s) => s.status === "scheduled" && s.endAt > nowMs)
        .sort((a, b) => a.startAt - b.startAt)[0] ?? null;

    const done = validSessions.filter((s) => s.status === "completed").length;
    const sched = validSessions.filter((s) => s.status === "scheduled").length;
    const missed = validSessions.filter(
      (s) => s.status === "scheduled" && s.endAt < nowMs
    ).length;

    const days = Array.from({ length: 7 }, (_, i) => addDaysVN(todayStr, i));
    const dayMap = new Map<
      string,
      { scheduledMin: number; completedMin: number; count: number }
    >();
    for (const d of days) {
      dayMap.set(d, { scheduledMin: 0, completedMin: 0, count: 0 });
    }

    let weekMin = 0;
    for (const s of validSessions) {
      const d = toVNDateParts(s.startAt).dateStr;
      const bucket = dayMap.get(d);
      if (!bucket) continue;
      const dur = Math.max(15, Math.round((s.endAt - s.startAt) / 60000));
      bucket.count += 1;
      weekMin += dur;
      if (s.status === "completed") {
        bucket.completedMin += dur;
      } else {
        bucket.scheduledMin += dur;
      }
    }

    const bars = days.map((dateStr) => {
      const bucket = dayMap.get(dateStr)!;
      const dow = toVNDateParts(new Date(`${dateStr}T12:00:00+07:00`).getTime()).dayOfWeek;
      return {
        dateStr,
        dayShort: SHORT_DAY_VN[dow],
        dayNum: dateStr.slice(8, 10),
        totalMin: bucket.scheduledMin + bucket.completedMin,
        completedMin: bucket.completedMin,
        count: bucket.count,
        isToday: dateStr === todayStr,
      };
    });

    const tMin = todayList.reduce(
      (sum, s) => sum + Math.max(15, Math.round((s.endAt - s.startAt) / 60000)),
      0
    );

    const risk = schedule.goals.filter((g) => g.status === "at_risk");
    const active = schedule.goals.filter((g) => g.status !== "completed");

    return {
      todaySessions: todayList,
      upcomingSession: nextSess,
      completedCount: done,
      scheduledCount: sched,
      missedCount: missed,
      weekScheduledMinutes: weekMin,
      todayMinutes: tMin,
      sevenDayBars: bars,
      atRiskGoals: risk,
      activeGoals: active,
    };
  }, [schedule.goals, schedule.sessions, nowMs, todayStr]);

  const academicSubjects = useMemo(
    () => subjects.filter((s) => !isDrlSubjectName(s.name)),
    [subjects]
  );

  const academicSummary = useMemo(
    () =>
      persona.modules.showGpaTracker
        ? computeFourYearAcademicSummary(academicSubjects)
        : null,
    [academicSubjects, persona.modules.showGpaTracker]
  );

  const drlSummary = useMemo(() => {
    if (!persona.modules.showDrlScore) return null;
    const drlSubj = subjects.find((s) => isDrlSubjectName(s.name));
    return computeDrlSummary(drlSubj?.items ?? []);
  }, [subjects, persona.modules.showDrlScore]);

  const milestoneAvgPercent = useMemo(() => {
    if (milestones.length === 0) return 0;
    const sum = milestones.reduce((acc, m) => {
      if (m.status === "completed") return acc + 100;
      if (m.targetValue <= 0) return acc;
      return acc + Math.min(100, Math.round((m.currentValue / m.targetValue) * 100));
    }, 0);
    return Math.round(sum / milestones.length);
  }, [milestones]);

  const totalSessions = completedCount + scheduledCount;
  const sessionCompletionPct =
    totalSessions > 0 ? Math.round((completedCount / totalSessions) * 100) : 0;

  const dailyCapacityMin = Math.max(60, schedule.preferences.maxDailyStudyMinutes || 240);
  const todayLoadPct = Math.min(
    100,
    Math.round((todayMinutes / dailyCapacityMin) * 100)
  );

  const maxBarMinutes = Math.max(
    60,
    ...sevenDayBars.map((b) => b.totalMin)
  );

  const activeGauge = useMemo(() => {
    if (gaugeMode === "gpa" && academicSummary) {
      const gpa = academicSummary.cumulativeGpa4 ?? 0;
      return {
        percent: Math.min(100, Math.round((gpa / 4) * 100)),
        valueLabel: academicSummary.cumulativeGpa4 !== null ? gpa.toFixed(2) : "—",
        sublabel: `/ 4.00 · ${academicSummary.standing}`,
        tone: "emerald" as const,
      };
    }
    if (gaugeMode === "roadmap") {
      return {
        percent: milestoneAvgPercent,
        valueLabel: `${milestoneAvgPercent}%`,
        sublabel: `${milestones.filter((m) => m.status === "completed").length}/${milestones.length} mốc xong`,
        tone: "teal" as const,
      };
    }
    return {
      percent: sessionCompletionPct,
      valueLabel: `${sessionCompletionPct}%`,
      sublabel: totalSessions > 0 ? "phiên đã hoàn thành" : "chưa có phiên",
      tone: missedCount > 0 ? ("amber" as const) : ("teal" as const),
    };
  }, [
    gaugeMode,
    academicSummary,
    milestoneAvgPercent,
    milestones,
    sessionCompletionPct,
    totalSessions,
    missedCount,
  ]);

  const displayName =
    user.fullName?.trim() ||
    schedule.preferences.displayName?.trim() ||
    user.email.split("@")[0];

  const todayFormatted =
    clientNowMs !== null
      ? `${SHORT_DAY_VN[nowParts.dayOfWeek]}, ${nowParts.dateStr.slice(8, 10)}/${nowParts.dateStr.slice(5, 7)}/${nowParts.dateStr.slice(0, 4)} · ${nowParts.timeStr}`
      : "Hôm nay";

  return (
    <div className="h-full overflow-y-auto bg-[var(--background)] text-[var(--foreground)]">
      {/* Atmospheric Deep-Teal Top-Fade Hero Banner */}
      <section className="atmospheric-hero relative overflow-hidden px-4 pt-5 pb-14 sm:px-6 sm:pt-6">
        <div className="mx-auto max-w-6xl space-y-5">
          {/* Top Greeting & Live Actions */}
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-semibold text-teal-100 backdrop-blur-md">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <span>Live · {todayFormatted}</span>
                <span className="opacity-50">·</span>
                <span>{activeWorkspace.name}</span>
              </div>
              <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                {getGreetingByHour(nowParts.hour)}, {displayName}
              </h2>
              <p className="mt-1 text-xs text-teal-100/85 sm:text-sm">
                Tổng quan nhịp làm việc, tải lịch 0% trùng và tiến độ của bạn hôm nay.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigateTab("calendar")}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md transition hover:bg-white/20"
              >
                <CalendarDays className="h-3.5 w-3.5" />
                Mở lịch tuần
              </button>
              {upcomingSession ? (
                <button
                  type="button"
                  onClick={() => onStartFocus(upcomingSession)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-zinc-900 shadow-sm transition hover:bg-teal-50"
                >
                  <Play className="h-3.5 w-3.5 fill-teal-700 text-teal-700" />
                  Vào Focus ngay
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenReschedule}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-zinc-900 shadow-sm transition hover:bg-teal-50"
                >
                  <Flame className="h-3.5 w-3.5 text-orange-600" />
                  {persona.header.rescheduleLabel}
                </button>
              )}
            </div>
          </div>

          {/* 4 High-Contrast Frosted Glass KPI Strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="atmospheric-frosted-card rounded-2xl p-3.5 text-white">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-teal-100/90">
                  Phiên hôm nay
                </span>
                <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-200">
                  {formatHoursLabel(todayMinutes)}
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums">
                {todaySessions.length}
                <span className="ml-1.5 font-sans text-xs font-medium text-teal-100/75">
                  phiên
                </span>
              </p>
              <div className="mt-2.5 flex h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-teal-300"
                  style={{ width: `${Math.max(8, todayLoadPct)}%` }}
                />
              </div>
            </div>

            <div className="atmospheric-frosted-card rounded-2xl p-3.5 text-white">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-teal-100/90">
                  Khối lượng 7 ngày
                </span>
                <span className="rounded-full bg-teal-300/20 px-2 py-0.5 font-mono text-[10px] font-bold text-teal-100">
                  0% trùng
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums">
                {formatHoursLabel(weekScheduledMinutes)}
                <span className="ml-1.5 font-sans text-xs font-medium text-teal-100/75">
                  đã xếp
                </span>
              </p>
              <div className="mt-2 flex h-3 items-end gap-1" aria-hidden="true">
                {sevenDayBars.map((b) => (
                  <span
                    key={b.dateStr}
                    className={`flex-1 rounded-t-xs ${
                      b.isToday ? "bg-teal-300" : "bg-white/40"
                    }`}
                    style={{
                      height: `${Math.max(20, Math.round((b.totalMin / maxBarMinutes) * 100))}%`,
                    }}
                  />
                ))}
              </div>
            </div>

            <div className="atmospheric-frosted-card rounded-2xl p-3.5 text-white">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-teal-100/90">
                  Mục tiêu &amp; Kho
                </span>
                <span className="rounded-full bg-white/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-white">
                  {academicSubjects.length} {persona.subjects.entitySingular.toLowerCase()}
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums">
                {activeGoals.length}
                <span className="ml-1.5 font-sans text-xs font-medium text-teal-100/75">
                  đang chạy
                </span>
              </p>
              <p className="mt-1.5 truncate text-[11px] text-teal-100/80">
                {schedule.fixedBlocks.length} lịch cố định bảo vệ
              </p>
            </div>

            <div className="atmospheric-frosted-card rounded-2xl p-3.5 text-white">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-teal-100/90">
                  Cảnh báo nhịp
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                    atRiskGoals.length > 0 || missedCount > 0
                      ? "bg-rose-500/35 text-rose-100"
                      : "bg-emerald-400/20 text-emerald-200"
                  }`}
                >
                  {atRiskGoals.length > 0 || missedCount > 0 ? "Cần chú ý" : "Ổn định"}
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums">
                {String(atRiskGoals.length + missedCount).padStart(2, "0")}
                <span className="ml-1.5 font-sans text-xs font-medium text-teal-100/75">
                  cần xử lý
                </span>
              </p>
              <p className="mt-1.5 truncate text-[11px] text-teal-100/80">
                {atRiskGoals.length} mục tiêu quá tải · {missedCount} phiên lỡ
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Main Soft Bento Canvas (pulled slightly up over hero edge for depth) */}
      <div className="relative z-10 mx-auto -mt-8 max-w-6xl space-y-4 px-4 pb-8 sm:px-6">
        {/* Row 1: 7-Day Lollipop Chart (5) + Segmented Arc Gauge (3) + Dark Spotlight Card (4) */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Card 1: 7-Day Schedule Activity Lollipop Chart */}
          <div className="bento-tile flex flex-col justify-between rounded-3xl p-5 lg:col-span-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--foreground)]">
                  <TrendingUp className="h-4 w-4 text-[var(--accent-text)]" />
                  Phân bổ tải 7 ngày tới
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                  Thời lượng phiên đã xếp &amp; hoàn thành theo ngày
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab("calendar")}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--background)] px-2.5 py-1 text-[11px] font-semibold text-[var(--foreground)] transition hover:bg-[var(--muted)]"
              >
                Xem lịch
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            <div className="mt-4 flex items-baseline gap-2">
              <span className="font-mono text-3xl font-extrabold tracking-tight tabular-nums text-[var(--foreground)]">
                {formatHoursLabel(weekScheduledMinutes)}
              </span>
              <span className="text-xs text-[var(--muted-foreground)]">
                trên {sevenDayBars.reduce((acc, b) => acc + b.count, 0)} phiên tuần này
              </span>
            </div>

            {/* Lollipop / Stem Chart */}
            <div className="mt-5 grid grid-cols-7 items-end gap-2 pt-4">
              {sevenDayBars.map((bar) => {
                const heightPct =
                  bar.totalMin > 0
                    ? Math.max(16, Math.round((bar.totalMin / maxBarMinutes) * 100))
                    : 8;
                const hasCompleted = bar.completedMin > 0;
                return (
                  <button
                    key={bar.dateStr}
                    type="button"
                    onClick={() => onNavigateTab("calendar")}
                    title={`${bar.dayShort} (${bar.dateStr}): ${formatHoursLabel(bar.totalMin)} (${bar.count} phiên)`}
                    className="group flex flex-col items-center gap-2 focus:outline-none"
                  >
                    <div className="relative flex h-28 w-full items-end justify-center">
                      <div
                        className="relative flex w-1.5 flex-col items-center justify-end rounded-full bg-zinc-200/80 transition-all group-hover:w-2 dark:bg-white/12"
                        style={{ height: `${heightPct}%` }}
                      >
                        <span
                          className={`absolute -top-1.5 h-3 w-3 rounded-full border-2 border-[var(--card)] shadow-xs transition-transform group-hover:scale-125 ${
                            bar.isToday
                              ? "bg-teal-600 dark:bg-teal-400"
                              : hasCompleted
                                ? "bg-emerald-500"
                                : bar.totalMin > 0
                                  ? "bg-sky-500"
                                  : "bg-zinc-300 dark:bg-zinc-700"
                          }`}
                        />
                        <div
                          className={`w-full rounded-full ${
                            bar.isToday
                              ? "bg-teal-600/80 dark:bg-teal-400/80"
                              : hasCompleted
                                ? "bg-emerald-500/75"
                                : bar.totalMin > 0
                                  ? "bg-sky-500/65"
                                  : "bg-transparent"
                          }`}
                          style={{ height: "100%" }}
                        />
                      </div>
                    </div>

                    <div className="text-center">
                      <p
                        className={`text-[10px] font-bold ${
                          bar.isToday
                            ? "text-[var(--accent-text)]"
                            : "text-[var(--muted-foreground)]"
                        }`}
                      >
                        {bar.dayShort}
                      </p>
                      <p className="font-mono text-[10px] tabular-nums text-[var(--muted-foreground)]">
                        {bar.dayNum}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Card 2: Segmented Arc Gauge Tile */}
          <div className="bento-tile flex flex-col justify-between rounded-3xl p-5 lg:col-span-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-[var(--foreground)]">
                Chỉ số Tiến độ
              </p>
              <div className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-[var(--border)] bg-[var(--muted)] p-0.5 text-[10px] font-semibold">
                <button
                  type="button"
                  onClick={() => setGaugeMode("sessions")}
                  className={`whitespace-nowrap rounded-full px-2 py-0.5 transition ${
                    gaugeMode === "sessions"
                      ? "bg-[var(--card)] text-[var(--foreground)] shadow-2xs"
                      : "text-[var(--muted-foreground)]"
                  }`}
                >
                  Phiên
                </button>
                <button
                  type="button"
                  onClick={() => setGaugeMode("roadmap")}
                  className={`whitespace-nowrap rounded-full px-2 py-0.5 transition ${
                    gaugeMode === "roadmap"
                      ? "bg-[var(--card)] text-[var(--foreground)] shadow-2xs"
                      : "text-[var(--muted-foreground)]"
                  }`}
                >
                  Lộ trình
                </button>
                {academicSummary && (
                  <button
                    type="button"
                    onClick={() => setGaugeMode("gpa")}
                    className={`whitespace-nowrap rounded-full px-2 py-0.5 transition ${
                      gaugeMode === "gpa"
                        ? "bg-[var(--card)] text-[var(--foreground)] shadow-2xs"
                        : "text-[var(--muted-foreground)]"
                    }`}
                  >
                    GPA
                  </button>
                )}
              </div>
            </div>

            <div className="my-3">
              <SegmentedArcGauge
                percent={activeGauge.percent}
                valueLabel={activeGauge.valueLabel}
                sublabel={activeGauge.sublabel}
                tone={activeGauge.tone}
              />
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-center">
              <div>
                <p className="text-[10px] text-[var(--muted-foreground)]">Xong</p>
                <p className="font-mono text-sm font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {completedCount}
                </p>
              </div>
              <div className="border-x border-[var(--border)]">
                <p className="text-[10px] text-[var(--muted-foreground)]">Sắp tới</p>
                <p className="font-mono text-sm font-extrabold tabular-nums text-[var(--foreground)]">
                  {scheduledCount}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-[var(--muted-foreground)]">Bị lỡ</p>
                <p
                  className={`font-mono text-sm font-extrabold tabular-nums ${
                    missedCount > 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-[var(--muted-foreground)]"
                  }`}
                >
                  {missedCount}
                </p>
              </div>
            </div>
          </div>

          {/* Card 3: Dark Spotlight Card (Visual Anchor — Focus & Overload Guard) */}
          <div className="bento-spotlight-dark flex flex-col justify-between rounded-3xl p-5 lg:col-span-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Sparkles className="h-4 w-4 text-teal-300" />
                  Tâm điểm Tập trung
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-300/85">
                  Phiên kế tiếp &amp; sức chứa hàng ngày
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-teal-400/30 bg-teal-400/15 px-2.5 py-0.5 text-[10px] font-semibold text-teal-200">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-teal-300" />
                Live
              </span>
            </div>

            {/* 2 Compact Glass Metrics inside Dark Spotlight */}
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-white/12 bg-white/[0.06] p-3">
                <p className="font-mono text-lg font-extrabold tabular-nums text-white">
                  {formatHoursLabel(todayMinutes)}
                  <span className="text-xs font-medium text-zinc-400">
                    /{formatHoursLabel(dailyCapacityMin)}
                  </span>
                </p>
                <p className="mt-0.5 text-[10px] text-zinc-300">Tải hôm nay</p>
              </div>
              <div className="rounded-2xl border border-white/12 bg-white/[0.06] p-3">
                <p className="font-mono text-lg font-extrabold tabular-nums text-white">
                  {atRiskGoals.length}
                  <span className="ml-1 text-xs font-medium text-zinc-400">
                    quá tải
                  </span>
                </p>
                <p className="mt-0.5 text-[10px] text-zinc-300">Trạng thái mục tiêu</p>
              </div>
            </div>

            {/* Progress Bars */}
            <div className="mt-4 space-y-2.5">
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-300">Mức dùng quỹ giờ hôm nay</span>
                  <span className="font-mono font-bold tabular-nums text-teal-200">
                    {todayLoadPct}%
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/12">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-teal-400 to-sky-400"
                    style={{ width: `${todayLoadPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-300">Tiến độ lộ trình tổng thể</span>
                  <span className="font-mono font-bold tabular-nums text-emerald-300">
                    {milestoneAvgPercent}%
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/12">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-300"
                    style={{ width: `${milestoneAvgPercent}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Actionable Bottom Banner inside Spotlight */}
            {atRiskGoals.length > 0 ? (
              <div className="mt-4 flex items-center justify-between gap-2 rounded-2xl border border-rose-400/30 bg-rose-500/15 px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-rose-300" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-white">
                      {atRiskGoals.length} mục tiêu có nguy cơ trễ hạn
                    </p>
                    <p className="truncate text-[10px] text-rose-200/85">
                      {atRiskGoals[0]?.title}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenReschedule}
                  className="shrink-0 rounded-full bg-white px-3 py-1.5 text-[11px] font-bold text-zinc-900 transition hover:bg-rose-50"
                >
                  Cứu hộ →
                </button>
              </div>
            ) : upcomingSession ? (
              <div className="mt-4 flex items-center justify-between gap-2 rounded-2xl border border-white/15 bg-white/10 px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="flex items-center gap-1 font-mono text-[10px] font-semibold text-teal-200">
                    <Clock className="h-3 w-3" />
                    {toVNDateParts(upcomingSession.startAt).timeStr} –{" "}
                    {toVNDateParts(upcomingSession.endAt).timeStr} ·{" "}
                    {toVNDateParts(upcomingSession.startAt).dateStr.slice(5)}
                  </p>
                  <p className="mt-0.5 truncate text-xs font-bold text-white">
                    {upcomingSession.taskTitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onStartFocus(upcomingSession)}
                  className="shrink-0 rounded-full bg-white px-3 py-1.5 text-[11px] font-bold text-zinc-900 transition hover:bg-teal-50"
                >
                  Focus →
                </button>
              </div>
            ) : (
              <div className="mt-4 flex items-center justify-between gap-2 rounded-2xl border border-white/12 bg-white/[0.06] px-3.5 py-2.5">
                <p className="text-[11px] text-zinc-300">
                  Chưa có phiên sắp tới — nhờ AI xếp mục tiêu mới ngay!
                </p>
                <button
                  type="button"
                  onClick={() =>
                    onAskAiPrompt(
                      persona.chat.quickPrompts[0] ??
                        "Lập kế hoạch mục tiêu tuần này cho tôi"
                    )
                  }
                  className="shrink-0 rounded-full bg-white px-3 py-1.5 text-[11px] font-bold text-zinc-900 transition hover:bg-teal-50"
                >
                  Hỏi AI →
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Row 2: Subjects / Academic Snapshot + Milestones + AI Quick Brief */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Subjects / Projects Bento Card */}
          <div className="bento-tile flex flex-col justify-between rounded-3xl p-5 lg:col-span-4">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--foreground)]">
                <BookOpen className="h-4 w-4 text-[var(--accent-text)]" />
                {persona.subjects.sectionTitle}
              </p>
              <button
                type="button"
                onClick={() => onNavigateTab("subjects")}
                className="text-[11px] font-semibold text-[var(--accent-text)] hover:underline"
              >
                Mở tất cả
              </button>
            </div>

            {academicSummary || drlSummary ? (
              <div className="mt-3 grid grid-cols-2 gap-2">
                {academicSummary && (
                  <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                      GPA 4.0
                    </p>
                    <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-[var(--accent-text)]">
                      {academicSummary.cumulativeGpa4 !== null
                        ? academicSummary.cumulativeGpa4.toFixed(2)
                        : "—"}
                    </p>
                    <p className="text-[10px] text-[var(--muted-foreground)]">
                      {academicSummary.earnedCredits} TC tích lũy
                    </p>
                  </div>
                )}
                {drlSummary && (
                  <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                      ĐRL hiện tại
                    </p>
                    <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {drlSummary.totalScore}
                      <span className="text-xs font-normal text-[var(--muted-foreground)]">
                        /100
                      </span>
                    </p>
                    <p className="text-[10px] text-[var(--muted-foreground)]">
                      {drlSummary.rank}
                    </p>
                  </div>
                )}
              </div>
            ) : null}

            <div className="mt-3 space-y-2">
              {academicSubjects.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-[var(--border)] p-3 text-center text-xs text-[var(--muted-foreground)]">
                  Chưa có {persona.subjects.entitySingular.toLowerCase()} nào.
                </p>
              ) : (
                academicSubjects.slice(0, 3).map((subj) => (
                  <button
                    key={subj.id}
                    type="button"
                    onClick={() => onNavigateTab("subjects")}
                    className="flex w-full items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-left transition hover:border-[var(--accent-border)]"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: subj.color }}
                      />
                      <span className="truncate text-xs font-semibold text-[var(--foreground)]">
                        {subj.name}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-[var(--muted-foreground)]">
                      {subj.items.length} mục
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Roadmap Milestones Bento Card */}
          <div className="bento-tile flex flex-col justify-between rounded-3xl p-5 lg:col-span-4">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--foreground)]">
                <Award className="h-4 w-4 text-[var(--accent-text)]" />
                {persona.roadmap.milestonesHeading}
              </p>
              <button
                type="button"
                onClick={() => onNavigateTab("roadmap")}
                className="text-[11px] font-semibold text-[var(--accent-text)] hover:underline"
              >
                Chi tiết
              </button>
            </div>

            <div className="mt-3 space-y-2.5">
              {milestones.slice(0, 4).map((m) => {
                const pct =
                  m.status === "completed"
                    ? 100
                    : m.targetValue > 0
                      ? Math.min(100, Math.round((m.currentValue / m.targetValue) * 100))
                      : 0;
                return (
                  <div
                    key={m.id}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold text-[var(--foreground)]">
                        {m.title}
                      </p>
                      <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] font-bold tabular-nums text-[var(--accent-text)]">
                        {m.status === "completed" && (
                          <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                        )}
                        {pct}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200/80 dark:bg-white/10">
                      <div
                        className={`h-full rounded-full ${
                          m.status === "completed"
                            ? "bg-emerald-500"
                            : "bg-[var(--primary)]"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Contextual AI Agent Quick Prompts Card */}
          <div className="bento-tile flex flex-col justify-between rounded-3xl p-5 lg:col-span-4">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--foreground)]">
                <Target className="h-4 w-4 text-[var(--accent-text)]" />
                Ra lệnh nhanh cho AI Agent
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                Chạm 1 lần để AI kiểm tra lịch, rã việc hoặc mô phỏng What-If
              </p>
            </div>

            <div className="mt-3 space-y-2">
              {persona.chat.quickPrompts.slice(0, 3).map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onAskAiPrompt(prompt)}
                  className="group flex w-full items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 text-left text-xs font-medium text-[var(--foreground)]/90 transition hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)]"
                >
                  <span className="line-clamp-2 leading-snug">“{prompt}”</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-40 transition group-hover:translate-x-0.5 group-hover:opacity-100" />
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
