"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Filter,
  Loader2,
  Lock,
  Moon,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ProgressiveBlur } from "@/components/ui/ProgressiveBlur";
import { TimeSelect24h } from "@/components/ui/TimeSelect24h";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { apiFetch } from "@/lib/http/api-client";
import {
  addDaysVN,
  fromVNDateMinutes,
  getVNDateString,
  parseHHMM,
  toVNDateParts,
} from "@/lib/scheduler/timezone";
import { Calendar30DayView } from "./Calendar30DayView";
import {
  DAY_LABELS_FULL,
  DAY_LABELS_SHORT,
  type FixedBlockDTO,
  type GoalDTO,
  type PreferencesDTO,
  type SessionDTO,
} from "@/types/studyflow";

const START_HOUR = 6;
const END_HOUR = 24;
const HOUR_HEIGHT = 56; // px mỗi giờ -> 18 giờ = 1008px
const TOTAL_HEIGHT = (END_HOUR - START_HOUR) * HOUR_HEIGHT;
const HOURS = Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i);

function getMondayOfWeekVN(dateStr: string): string {
  const dow = toVNDateParts(fromVNDateMinutes(dateStr, 12 * 60)).dayOfWeek;
  const offsetToMonday = dow === 0 ? -6 : 1 - dow;
  return addDaysVN(dateStr, offsetToMonday);
}

function formatDayMonth(dateStr: string): string {
  const [, m, d] = dateStr.split("-");
  return `${d}/${m}`;
}

function minutesToTopPx(totalMinutes: number): number {
  const clamped = Math.max(START_HOUR * 60, Math.min(END_HOUR * 60, totalMinutes));
  return ((clamped - START_HOUR * 60) / 60) * HOUR_HEIGHT;
}

interface CalendarWorkspaceProps {
  workspaceId?: string;
  preferences: PreferencesDTO;
  fixedBlocks: FixedBlockDTO[];
  goals: GoalDTO[];
  sessions: SessionDTO[];
  onSelectSession: (session: SessionDTO) => void;
  onQuickToggleSession: (session: SessionDTO) => Promise<void>;
  onDeleteGoal: (goalId: string) => Promise<void>;
  onFixedBlockAdded?: (block: FixedBlockDTO, msg: string) => void;
  onDeleteFixedBlockOptimistic?: (block: FixedBlockDTO) => Promise<void>;
}

export function CalendarWorkspace({
  workspaceId,
  preferences,
  fixedBlocks,
  goals,
  sessions,
  onSelectSession,
  onQuickToggleSession,
  onDeleteGoal,
  onFixedBlockAdded,
  onDeleteFixedBlockOptimistic,
}: CalendarWorkspaceProps) {
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [anchorDate, setAnchorDate] = useState<string>(() =>
    getVNDateString(Date.now())
  );
  const todayVN = useMemo(
    () => (nowMs !== null ? getVNDateString(nowMs) : anchorDate),
    [nowMs, anchorDate]
  );

  const [viewMode, setViewMode] = useState<"week" | "day" | "month30">("week");
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [goalMenuOpen, setGoalMenuOpen] = useState(false);
  const [pendingDeleteGoal, setPendingDeleteGoal] = useState<GoalDTO | null>(
    null
  );
  const [deletingGoalIds, setDeletingGoalIds] = useState<Set<string>>(
    () => new Set()
  );
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  // Quick Add Fixed/Busy Block directly on Calendar
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [qaTitle, setQaTitle] = useState("");
  const [qaIsRecurring, setQaIsRecurring] = useState(false);
  const [qaCategory, setQaCategory] = useState<"class" | "work" | "personal" | "busy_once">("busy_once");
  const [qaDayOfWeek, setQaDayOfWeek] = useState(1);
  const [qaDate, setQaDate] = useState(() => getVNDateString(Date.now()));
  const [qaStartTime, setQaStartTime] = useState("09:00");
  const [qaEndTime, setQaEndTime] = useState("10:00");
  const [qaBusy, setQaBusy] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);

  // Quick view / delete Fixed Block directly from Calendar
  const [selectedBlock, setSelectedBlock] = useState<FixedBlockDTO | null>(null);
  const [pendingDeleteBlock, setPendingDeleteBlock] =
    useState<FixedBlockDTO | null>(null);

  useEscapeKey(quickAddOpen && !qaBusy, () => setQuickAddOpen(false));
  useEscapeKey(Boolean(selectedBlock) && !pendingDeleteBlock, () =>
    setSelectedBlock(null)
  );

  // Default to readable Day view on mobile viewports (<768px) after mount
  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setViewMode("day");
    }
  }, []);

  const openQuickAdd = (opts?: {
    dateStr?: string;
    dayOfWeek?: number;
    hour?: number;
  }) => {
    const targetDate = opts?.dateStr ?? anchorDate;
    const dow =
      opts?.dayOfWeek ??
      toVNDateParts(fromVNDateMinutes(targetDate, 12 * 60)).dayOfWeek;
    const startHour =
      typeof opts?.hour === "number" ? Math.min(22, Math.max(6, opts.hour)) : 9;
    const endHour = Math.min(23, startHour + 1);
    setQaTitle("");
    setQaIsRecurring(false);
    setQaCategory("busy_once");
    setQaDate(targetDate);
    setQaDayOfWeek(dow);
    setQaStartTime(`${String(startHour).padStart(2, "0")}:00`);
    setQaEndTime(`${String(endHour).padStart(2, "0")}:00`);
    setQaError(null);
    setQuickAddOpen(true);
  };

  const handleQuickAddSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!qaTitle.trim()) {
      setQaError("Vui lòng nhập tên lịch học hoặc việc bận.");
      return;
    }
    if (qaEndTime <= qaStartTime) {
      setQaError("Giờ kết thúc phải lớn hơn giờ bắt đầu.");
      return;
    }
    setQaBusy(true);
    setQaError(null);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (workspaceId) headers["x-workspace-id"] = workspaceId;

      const res = await apiFetch<{ item?: FixedBlockDTO }>("/api/fixed-blocks", {
        method: "POST",
        headers,
        body: JSON.stringify({
          title: qaTitle.trim(),
          category: qaIsRecurring ? (qaCategory === "busy_once" ? "class" : qaCategory) : "busy_once",
          isRecurring: qaIsRecurring,
          dayOfWeek: qaIsRecurring ? qaDayOfWeek : null,
          specificDate: qaIsRecurring ? null : qaDate,
          startTime: qaStartTime,
          endTime: qaEndTime,
          source: "manual",
        }),
        fallbackErrorMessage: "Không thể thêm lịch mới.",
      });
      if (res.item && onFixedBlockAdded) {
        onFixedBlockAdded(res.item, `Đã thêm "${res.item.title}" vào lịch.`);
      }
      setQuickAddOpen(false);
    } catch (err) {
      setQaError(err instanceof Error ? err.message : "Lỗi khi thêm lịch.");
    } finally {
      setQaBusy(false);
    }
  };

  useEffect(() => {
    const syncNow = () => {
      const t = Date.now();
      setNowMs(t);
    };
    syncNow();
    const id = setInterval(syncNow, 60_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    // Cuộn nhẹ tới 07:00 để hiển thị đẹp cả sáng và tối
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = HOUR_HEIGHT * 0.8;
    }
  }, []);

  const visibleDates = useMemo(() => {
    if (viewMode === "day") return [anchorDate];
    const monday = getMondayOfWeekVN(anchorDate);
    return Array.from({ length: 7 }, (_, i) => addDaysVN(monday, i));
  }, [anchorDate, viewMode]);

  const activeSessions = useMemo(
    () =>
      sessions.filter(
        (s) =>
          s.status !== "rescheduled" &&
          (!selectedGoalId || s.goalId === selectedGoalId)
      ),
    [sessions, selectedGoalId]
  );

  const sleepEndMin = useMemo(
    () => parseHHMM(preferences.sleepEnd),
    [preferences.sleepEnd]
  );
  const sleepStartMin = useMemo(
    () => parseHHMM(preferences.sleepStart),
    [preferences.sleepStart]
  );

  const navigate = (direction: -1 | 1) => {
    const step = viewMode === "month30" ? 30 : viewMode === "week" ? 7 : 1;
    setAnchorDate((prev) => addDaysVN(prev, direction * step));
  };

  const rangeLabel =
    viewMode === "month30"
      ? `30 ngày: ${formatDayMonth(anchorDate)} – ${formatDayMonth(
          addDaysVN(anchorDate, 30)
        )}/${addDaysVN(anchorDate, 30).slice(0, 4)}`
      : viewMode === "day"
      ? `Ngày ${formatDayMonth(visibleDates[0])}/${visibleDates[0].slice(0, 4)}`
      : `${formatDayMonth(visibleDates[0])} – ${formatDayMonth(
          visibleDates[6]
        )}/${visibleDates[6].slice(0, 4)}`;

  const nowParts = nowMs !== null ? toVNDateParts(nowMs) : null;
  const nowMinutes = nowParts ? nowParts.hour * 60 + nowParts.minute : -1;
  const showNowLine =
    nowParts !== null &&
    nowMinutes >= START_HOUR * 60 &&
    nowMinutes <= END_HOUR * 60;

  return (
    <div className="flex h-full flex-col bg-[var(--background)] text-[var(--foreground)]">
      {/* Calendar Top Controls (z-30 keeps goal filter dropdown above sticky day headers) */}
      <div className="relative z-30 border-b border-[var(--border)] bg-[var(--card)] px-4 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="inline-flex items-center rounded-xl border border-[var(--border)] bg-[var(--background)] p-0.5">
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="rounded-lg p-1.5 text-[var(--muted-foreground)] transition hover:bg-[var(--card)] hover:text-[var(--foreground)]"
                title="Trước"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setAnchorDate(todayVN)}
                className="rounded-lg px-2.5 py-1 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--card)]"
              >
                Hôm nay
              </button>
              <button
                type="button"
                onClick={() => navigate(1)}
                className="rounded-lg p-1.5 text-[var(--muted-foreground)] transition hover:bg-[var(--card)] hover:text-[var(--foreground)]"
                title="Sau"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <h2 className="font-mono text-sm font-bold tabular-nums text-[var(--foreground)]">
              {rangeLabel}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {onFixedBlockAdded && (
              <button
                type="button"
                onClick={() => openQuickAdd()}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-500"
                title="Thêm lịch cố định hoặc lịch bận mới"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Thêm lịch</span>
              </button>
            )}

            {/* Compact Goal Filter Dropdown */}
            {goals.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setGoalMenuOpen((o) => !o)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                    selectedGoalId
                      ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                      : "border-[var(--border)] bg-[var(--card)] text-[var(--foreground)]/85 hover:bg-[var(--muted)]"
                  }`}
                >
                  <Filter className="h-3.5 w-3.5 opacity-70" />
                  <span className="max-w-[130px] truncate">
                    {selectedGoalId
                      ? goals.find((g) => g.id === selectedGoalId)?.title ??
                        "Mục tiêu"
                      : `Mục tiêu (${goals.length})`}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                </button>

                {goalMenuOpen && (
                  <>
                    <div
                      onClick={() => setGoalMenuOpen(false)}
                      className="fixed inset-0 z-30"
                    />
                    <div className="absolute right-0 z-40 mt-1.5 w-72 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--popover)] shadow-xl">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedGoalId(null);
                          setGoalMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs font-semibold hover:bg-[var(--muted)] ${
                          selectedGoalId === null
                            ? "bg-[var(--muted)] text-[var(--foreground)]"
                            : "text-[var(--muted-foreground)]"
                        }`}
                      >
                        <span>Hiển thị tất cả mục tiêu</span>
                        <span className="font-mono text-[11px] tabular-nums">
                          {goals.length}
                        </span>
                      </button>
                      <div className="max-h-60 divide-y divide-[var(--border)] overflow-y-auto border-t border-[var(--border)]">
                        {goals.map((goal) => {
                          const goalSessions = sessions.filter(
                            (s) => s.goalId === goal.id && s.status !== "rescheduled"
                          );
                          const doneCount = goalSessions.filter(
                            (s) => s.status === "completed"
                          ).length;
                          const isSelected = selectedGoalId === goal.id;
                          return (
                            <div
                              key={goal.id}
                              className={`flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-[var(--muted)]/60 ${
                                isSelected ? "bg-[var(--accent-soft)]" : ""
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedGoalId(isSelected ? null : goal.id);
                                  setGoalMenuOpen(false);
                                }}
                                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                              >
                                <span
                                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                                  style={{ backgroundColor: goal.color }}
                                />
                                <span className="truncate font-medium text-[var(--foreground)]">
                                  {goal.title}
                                </span>
                                <span className="shrink-0 font-mono text-[10px] tabular-nums text-[var(--muted-foreground)]">
                                  {doneCount}/{goalSessions.length}
                                </span>
                              </button>
                              <button
                                type="button"
                                disabled={deletingGoalIds.has(goal.id)}
                                onClick={() => setPendingDeleteGoal(goal)}
                                title={`Xóa "${goal.title}"`}
                                aria-label={`Xóa mục tiêu ${goal.title}`}
                                className="rounded p-1 text-[var(--muted-foreground)] hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-rose-950/50"
                              >
                                {deletingGoalIds.has(goal.id) ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin text-rose-500" />
                                ) : (
                                  <Trash2 className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--muted)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode("week")}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  viewMode === "week"
                    ? "bg-[var(--card)] text-[var(--accent-text)] shadow-2xs"
                    : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                }`}
              >
                Tuần
              </button>
              <button
                type="button"
                onClick={() => setViewMode("day")}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  viewMode === "day"
                    ? "bg-[var(--card)] text-[var(--accent-text)] shadow-2xs"
                    : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                }`}
              >
                Ngày
              </button>
              <button
                type="button"
                onClick={() => setViewMode("month30")}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  viewMode === "month30"
                    ? "bg-[var(--card)] text-[var(--accent-text)] shadow-2xs"
                    : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                }`}
              >
                30 ngày
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Calendar Body: 30-Day Overview OR Time-Grid (Week/Day) */}
      {viewMode === "month30" ? (
        <div className="min-h-0 flex-1">
          <Calendar30DayView
            anchorDate={anchorDate}
            todayVN={todayVN}
            goals={
              selectedGoalId
                ? goals.filter((g) => g.id === selectedGoalId)
                : goals
            }
            sessions={activeSessions}
            fixedBlocks={fixedBlocks}
            onPickDay={(dateStr) => {
              setAnchorDate(dateStr);
              setViewMode("day");
            }}
          />
        </div>
      ) : (
        <div ref={scrollContainerRef} className="flex-1 overflow-auto">
        <div className={viewMode === "week" ? "min-w-[680px]" : "min-w-full"}>
          {/* Sticky Day Headers + Subtle Progressive Blur Feather */}
          <div className="sticky top-0 z-20 flex border-b border-[var(--border)] bg-[var(--card)]/90 backdrop-blur-md">
            <ProgressiveBlur
              direction="top"
              maxBlurPx={5}
              tintColor="var(--background)"
              className="absolute inset-x-0 -bottom-4 h-4"
            />
            <div className="w-14 shrink-0 border-r border-[var(--border)] px-2 py-2 text-center font-mono text-[10px] font-semibold text-[var(--muted-foreground)]">
              GMT+7
            </div>
            <div
              className="grid flex-1"
              style={{
                gridTemplateColumns: `repeat(${visibleDates.length}, minmax(0, 1fr))`,
              }}
            >
              {visibleDates.map((dateStr) => {
                const dow = toVNDateParts(
                  fromVNDateMinutes(dateStr, 12 * 60)
                ).dayOfWeek;
                const isToday = dateStr === todayVN;
                return (
                  <button
                    key={dateStr}
                    type="button"
                    onClick={() => {
                      setAnchorDate(dateStr);
                      if (viewMode === "week") setViewMode("day");
                    }}
                    className={`border-r border-[var(--border)] px-2 py-2 text-center transition hover:bg-[var(--muted)]/60 last:border-r-0 ${
                      isToday ? "bg-[var(--accent-soft)]" : ""
                    }`}
                  >
                    <div className="text-[11px] font-medium text-[var(--muted-foreground)]">
                      {DAY_LABELS_SHORT[dow]}
                    </div>
                    <div
                      className={`mx-auto mt-0.5 flex h-7 w-7 items-center justify-center rounded-full font-mono text-xs font-bold tabular-nums ${
                        isToday
                          ? "text-[var(--primary-foreground)]"
                          : "text-[var(--foreground)]"
                      }`}
                      style={
                        isToday ? { backgroundColor: "var(--primary)" } : undefined
                      }
                    >
                      {dateStr.slice(8, 10)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Grid Body */}
          <div className="relative flex" style={{ height: TOTAL_HEIGHT }}>
            {/* Time Axis */}
            <div className="w-14 shrink-0 border-r border-[var(--border)] bg-[var(--card)]">
              {HOURS.map((hour) => (
                <div
                  key={hour}
                  style={{ height: HOUR_HEIGHT }}
                  className="relative pr-2 text-right"
                >
                  <span className="-top-2 relative font-mono text-[10px] tabular-nums text-[var(--muted-foreground)]">
                    {String(hour).padStart(2, "0")}:00
                  </span>
                </div>
              ))}
            </div>

            {/* Day Columns */}
            <div
              className="grid flex-1"
              style={{
                gridTemplateColumns: `repeat(${visibleDates.length}, minmax(0, 1fr))`,
              }}
            >
              {visibleDates.map((dateStr) => {
                const dow = toVNDateParts(
                  fromVNDateMinutes(dateStr, 12 * 60)
                ).dayOfWeek;
                const isToday = dateStr === todayVN;

                const dayFixedBlocks = fixedBlocks.filter((b) =>
                  b.isRecurring
                    ? b.dayOfWeek === dow
                    : b.specificDate === dateStr
                );

                const daySessions = activeSessions.filter(
                  (s) => getVNDateString(s.startAt) === dateStr
                );

                // Giờ ngủ đầu ngày (06:00 -> sleepEnd) & cuối ngày (sleepStart -> 24:00)
                const morningSleepHeight =
                  sleepEndMin > START_HOUR * 60
                    ? minutesToTopPx(sleepEndMin) - minutesToTopPx(START_HOUR * 60)
                    : 0;
                const nightSleepTop =
                  sleepStartMin >= START_HOUR * 60
                    ? minutesToTopPx(sleepStartMin)
                    : TOTAL_HEIGHT;
                const nightSleepHeight = Math.max(0, TOTAL_HEIGHT - nightSleepTop);

                return (
                  <div
                    key={dateStr}
                    className={`relative border-r border-slate-200/70 last:border-r-0 dark:border-slate-800/80 ${
                      isToday ? "bg-blue-50/15 dark:bg-blue-950/10" : ""
                    }`}
                  >
                    {/* Horizontal hour lines (click empty slot to quick-add) */}
                    {HOURS.map((hour) => (
                      <button
                        key={hour}
                        type="button"
                        onClick={() => {
                          if (onFixedBlockAdded) {
                            openQuickAdd({ dateStr, dayOfWeek: dow, hour });
                          }
                        }}
                        style={{ height: HOUR_HEIGHT }}
                        title={
                          onFixedBlockAdded
                            ? `Bấm để thêm lịch lúc ${String(hour).padStart(2, "0")}:00 (${dateStr})`
                            : undefined
                        }
                        aria-label={`Thêm lịch lúc ${String(hour).padStart(2, "0")}:00 ngày ${dateStr}`}
                        className={`block w-full border-b border-slate-100 text-left transition dark:border-slate-800/60 ${
                          onFixedBlockAdded
                            ? "cursor-pointer hover:bg-[var(--accent-soft)]/50"
                            : ""
                        }`}
                      />
                    ))}

                    {/* Morning sleep overlay */}
                    {morningSleepHeight > 0 && (
                      <div
                        style={{ top: 0, height: morningSleepHeight }}
                        className="pointer-events-none absolute inset-x-0 bg-slate-200/45 dark:bg-slate-800/45"
                      />
                    )}

                    {/* Night sleep overlay */}
                    {nightSleepHeight > 0 && (
                      <div
                        style={{ top: nightSleepTop, height: nightSleepHeight }}
                        className="pointer-events-none absolute inset-x-0 flex items-start justify-end bg-slate-200/50 p-1.5 dark:bg-slate-800/55"
                      >
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-400">
                          <Moon className="h-3 w-3" />
                          Ngủ
                        </span>
                      </div>
                    )}

                    {/* Fixed TKB / Busy Blocks */}
                    {dayFixedBlocks.map((block) => {
                      const sMin = parseHHMM(block.startTime);
                      const eMin = parseHHMM(block.endTime);
                      const top = minutesToTopPx(sMin);
                      const height = Math.max(
                        24,
                        minutesToTopPx(eMin <= sMin ? END_HOUR * 60 : eMin) - top
                      );
                      const isOnce = !block.isRecurring || block.category === "busy_once";

                      return (
                        <button
                          key={block.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedBlock(block);
                          }}
                          style={{ top, height }}
                          className={`absolute inset-x-1 z-10 overflow-hidden rounded-lg border px-2 py-1 text-left text-[11px] transition hover:z-20 hover:shadow-sm ${
                            isOnce
                              ? "border-amber-300/90 bg-amber-100/85 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                              : "border-slate-300/90 bg-slate-200/80 text-slate-700 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-200"
                          }`}
                        >
                          <div className="flex items-center gap-1 font-semibold leading-tight">
                            <Lock className="h-2.5 w-2.5 shrink-0 opacity-70" />
                            <span className="truncate">{block.title}</span>
                          </div>
                          {height >= 36 && (
                            <p className="mt-0.5 font-mono text-[10px] opacity-75">
                              {block.startTime}–{block.endTime}
                            </p>
                          )}
                        </button>
                      );
                    })}

                    {/* AI Scheduled Study Sessions (Framer Motion animated) */}
                    {daySessions.map((session) => {
                      const sParts = toVNDateParts(session.startAt);
                      const eParts = toVNDateParts(session.endAt);
                      const sMin = sParts.hour * 60 + sParts.minute;
                      const eMin = eParts.hour * 60 + eParts.minute;
                      const top = minutesToTopPx(sMin);
                      const height = Math.max(
                        32,
                        minutesToTopPx(eMin <= sMin ? END_HOUR * 60 : eMin) - top
                      );
                      const done = session.status === "completed";

                      return (
                        <motion.div
                          key={session.id}
                          layout
                          initial={{ opacity: 0, scale: 0.96 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ duration: 0.22 }}
                          style={{
                            top,
                            height,
                            borderLeftColor: done ? "#10b981" : session.goalColor,
                            backgroundColor: done
                              ? "rgba(16, 185, 129, 0.14)"
                              : `${session.goalColor}18`,
                          }}
                          onClick={() => onSelectSession(session)}
                          className="group absolute inset-x-1 z-15 cursor-pointer overflow-hidden rounded-lg border border-slate-200/80 border-l-4 px-2 py-1 text-left shadow-2xs transition hover:z-20 hover:shadow-md dark:border-slate-700/80"
                        >
                          <div className="flex items-start justify-between gap-1">
                            <p
                              className={`line-clamp-2 text-[11px] font-semibold leading-tight ${
                                done
                                  ? "text-emerald-800 line-through dark:text-emerald-300"
                                  : "text-slate-900 dark:text-slate-100"
                              }`}
                            >
                              {session.taskTitle}
                            </p>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void onQuickToggleSession(session);
                              }}
                              title={done ? "Đánh dấu chưa xong" : "Hoàn thành ngay"}
                              className={`shrink-0 rounded-full p-0.5 transition ${
                                done
                                  ? "text-emerald-600"
                                  : "text-slate-400 opacity-60 hover:text-emerald-600 group-hover:opacity-100"
                              }`}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          {height >= 42 && (
                            <p className="mt-0.5 font-mono text-[10px] text-slate-600 dark:text-slate-300">
                              {sParts.timeStr}–{eParts.timeStr}
                            </p>
                          )}
                        </motion.div>
                      );
                    })}

                    {/* Current VN Time Indicator */}
                    {isToday && showNowLine && (
                      <div
                        style={{ top: minutesToTopPx(nowMinutes) }}
                        className="pointer-events-none absolute inset-x-0 z-25 flex items-center"
                      >
                        <span className="-ml-1 h-2.5 w-2.5 rounded-full bg-rose-500 shadow-xs" />
                        <div className="h-[2px] flex-1 bg-rose-500" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteGoal)}
        title="Xóa mục tiêu?"
        description={
          pendingDeleteGoal
            ? `Xóa mục tiêu "${pendingDeleteGoal.title}" cùng toàn bộ các phiên học liên quan trên lịch? Hành động này không thể hoàn tác.`
            : ""
        }
        confirmLabel="Xóa mục tiêu"
        onConfirm={async () => {
          const target = pendingDeleteGoal;
          if (!target || deletingGoalIds.has(target.id)) return;
          setPendingDeleteGoal(null);
          setGoalMenuOpen(false);
          if (selectedGoalId === target.id) setSelectedGoalId(null);
          setDeletingGoalIds((prev) => new Set(prev).add(target.id));
          try {
            await onDeleteGoal(target.id);
          } finally {
            setDeletingGoalIds((prev) => {
              const next = new Set(prev);
              next.delete(target.id);
              return next;
            });
          }
        }}
        onCancel={() => setPendingDeleteGoal(null)}
      />

      {/* Quick Add Fixed / Busy Event Modal directly on Calendar */}
      {quickAddOpen && (
        <div
          onClick={() => {
            if (!qaBusy) setQuickAddOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={handleQuickAddSubmit}
            onClick={(e) => e.stopPropagation()}
            noValidate
            className="w-full max-w-md overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-[var(--accent-text)]" />
                <h3 className="text-sm font-bold">Thêm lịch cố định / lịch bận</h3>
              </div>
              <button
                type="button"
                disabled={qaBusy}
                onClick={() => setQuickAddOpen(false)}
                aria-label="Đóng hộp thoại thêm lịch"
                className="rounded-lg p-1 text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 p-5 text-xs">
              {qaError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
                  {qaError}
                </div>
              )}

              <label className="block space-y-1">
                <span className="font-semibold">Tên sự kiện / Lịch học *</span>
                <input
                  type="text"
                  autoFocus
                  value={qaTitle}
                  onChange={(e) => {
                    setQaTitle(e.target.value);
                    if (qaError) setQaError(null);
                  }}
                  placeholder="VD: Họp nhóm đồ án / Học Cơ sở dữ liệu"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm focus:border-[var(--primary)] focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="font-semibold">Loại lịch</span>
                  <select
                    value={qaIsRecurring ? "recurring" : "once"}
                    onChange={(e) =>
                      setQaIsRecurring(e.target.value === "recurring")
                    }
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-2.5 py-2 text-xs"
                  >
                    <option value="once">1 ngày cụ thể</option>
                    <option value="recurring">Lặp hằng tuần</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="font-semibold">
                    {qaIsRecurring ? "Nhóm" : "Ngày"}
                  </span>
                  {qaIsRecurring ? (
                    <select
                      value={qaCategory === "busy_once" ? "class" : qaCategory}
                      onChange={(e) =>
                        setQaCategory(
                          e.target.value as "class" | "work" | "personal"
                        )
                      }
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-2.5 py-2 text-xs"
                    >
                      <option value="class">Học trên lớp / Cố định</option>
                      <option value="work">Công việc / Làm thêm</option>
                      <option value="personal">Cá nhân</option>
                    </select>
                  ) : (
                    <input
                      type="date"
                      value={qaDate}
                      onChange={(e) => setQaDate(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-2.5 py-2 text-xs"
                    />
                  )}
                </label>
              </div>

              {qaIsRecurring && (
                <label className="block space-y-1">
                  <span className="font-semibold">Thứ trong tuần</span>
                  <select
                    value={qaDayOfWeek}
                    onChange={(e) => setQaDayOfWeek(Number(e.target.value))}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-2.5 py-2 text-xs"
                  >
                    {DAY_LABELS_FULL.map((label, idx) => (
                      <option key={label} value={idx}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="font-semibold">Giờ bắt đầu (24h)</span>
                  <TimeSelect24h
                    value={qaStartTime}
                    onChange={(val) => {
                      setQaStartTime(val);
                      if (qaError) setQaError(null);
                    }}
                    ariaLabel="Giờ bắt đầu (24h)"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-2.5 py-2 font-mono text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold">Giờ kết thúc (24h)</span>
                  <TimeSelect24h
                    value={qaEndTime}
                    onChange={(val) => {
                      setQaEndTime(val);
                      if (qaError) setQaError(null);
                    }}
                    ariaLabel="Giờ kết thúc (24h)"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-2.5 py-2 font-mono text-xs"
                  />
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-[var(--border)] px-5 py-3">
              <button
                type="button"
                disabled={qaBusy}
                onClick={() => setQuickAddOpen(false)}
                className="rounded-xl px-3.5 py-1.5 text-xs font-semibold text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={qaBusy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                {qaBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Lưu vào lịch
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Detail & Delete Fixed Block directly from Calendar */}
      {selectedBlock && (
        <div
          onClick={() => setSelectedBlock(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/55 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 text-[var(--foreground)] shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--muted)] px-2 py-0.5 text-[10px] font-bold text-[var(--muted-foreground)]">
                  <Lock className="h-2.5 w-2.5" />
                  {selectedBlock.isRecurring ? "Lịch cố định hằng tuần" : "Lịch bận 1 lần"}
                </span>
                <h3 className="mt-1.5 text-sm font-bold">{selectedBlock.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBlock(null)}
                aria-label="Đóng chi tiết khung giờ"
                className="rounded-lg p-1 text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 font-mono text-xs text-[var(--muted-foreground)]">
              {selectedBlock.isRecurring
                ? DAY_LABELS_FULL[selectedBlock.dayOfWeek ?? 1]
                : `Ngày ${selectedBlock.specificDate}`}{" "}
              · {selectedBlock.startTime}–{selectedBlock.endTime}
            </p>

            <div className="mt-4 flex justify-end gap-2 border-t border-[var(--border)] pt-3">
              <button
                type="button"
                onClick={() => setSelectedBlock(null)}
                className="rounded-xl px-3 py-1.5 text-xs font-semibold text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
              >
                Đóng
              </button>
              {onDeleteFixedBlockOptimistic && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedBlock;
                    setSelectedBlock(null);
                    setPendingDeleteBlock(target);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Xóa khung giờ
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteBlock)}
        title="Xóa khung giờ cố định?"
        description={
          pendingDeleteBlock
            ? `Bạn có chắc muốn xóa "${pendingDeleteBlock.title}" (${pendingDeleteBlock.startTime}–${pendingDeleteBlock.endTime}) khỏi lịch?`
            : ""
        }
        confirmLabel="Xóa khung giờ"
        onConfirm={async () => {
          const target = pendingDeleteBlock;
          setPendingDeleteBlock(null);
          if (target && onDeleteFixedBlockOptimistic) {
            await onDeleteFixedBlockOptimistic(target).catch(() => {});
          }
        }}
        onCancel={() => setPendingDeleteBlock(null)}
      />
    </div>
  );
}
