"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  BellRing,
  Calendar,
  KeyRound,
  Layers,
  Loader2,
  Moon,
  Plus,
  Save,
  Settings,
  Trash2,
  X,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { TimeSelect24h } from "@/components/ui/TimeSelect24h";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { apiFetch } from "@/lib/http/api-client";
import { AiByokSettingsPanel } from "./AiByokSettingsPanel";
import type { BeforeInstallPromptEvent } from "./DemoToolkitModal";
import { NotificationsSyncPanel } from "./NotificationsSyncPanel";
import { WorkspaceSettingsPanel } from "./WorkspaceSettingsPanel";
import {
  DAY_LABELS_FULL,
  type FixedBlockDTO,
  type PreferencesDTO,
  type StudyPeriod,
  type WorkspaceSummaryDTO,
} from "@/types/studyflow";

export type SettingsModalTab =
  | "fixed"
  | "prefs"
  | "notifications"
  | "ai"
  | "workspace";

interface SettingsScheduleModalProps {
  open: boolean;
  initialTab?: SettingsModalTab;
  preferences: PreferencesDTO;
  fixedBlocks: FixedBlockDTO[];
  activeWorkspace: WorkspaceSummaryDTO;
  workspacesCount: number;
  installPromptEvent?: BeforeInstallPromptEvent | null;
  isStandalonePwa?: boolean;
  onInstallPwa?: () => Promise<void>;
  onSampleResetDone?: () => Promise<void>;
  onNotifyToast?: (msg: string) => void;
  onClose: () => void;
  onUpdated: (message: string) => Promise<void>;
  onFixedBlockAdded?: (block: FixedBlockDTO, message: string) => void;
  onDeleteFixedBlockOptimistic?: (block: FixedBlockDTO) => Promise<void>;
  onWorkspaceUpdated: (payload: {
    workspace: WorkspaceSummaryDTO;
    workspaces: WorkspaceSummaryDTO[];
  }) => Promise<void>;
  onWorkspaceDeleted: (payload: {
    deletedWorkspaceId: string;
    fallbackWorkspace: WorkspaceSummaryDTO;
    workspaces: WorkspaceSummaryDTO[];
  }) => Promise<void>;
}

const PERIOD_LABELS: Record<StudyPeriod, string> = {
  morning: "Buổi sáng (06:30–12:00)",
  afternoon: "Buổi chiều (12:00–18:00)",
  evening: "Buổi tối (18:00–23:00)",
};

export function SettingsScheduleModal({
  open,
  initialTab = "fixed",
  preferences,
  fixedBlocks,
  activeWorkspace,
  workspacesCount,
  installPromptEvent = null,
  isStandalonePwa = false,
  onInstallPwa,
  onSampleResetDone,
  onNotifyToast,
  onClose,
  onUpdated,
  onFixedBlockAdded,
  onDeleteFixedBlockOptimistic,
  onWorkspaceUpdated,
  onWorkspaceDeleted,
}: SettingsScheduleModalProps) {
  const [tab, setTab] = useState<SettingsModalTab>(initialTab);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  // Form thêm lịch cố định
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<"class" | "work" | "personal" | "busy_once">("class");
  const [isRecurring, setIsRecurring] = useState(true);
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [specificDate, setSpecificDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [startTime, setStartTime] = useState("07:30");
  const [endTime, setEndTime] = useState("10:45");

  // Form cấu hình cá nhân
  const [sleepStart, setSleepStart] = useState(preferences.sleepStart);
  const [sleepEnd, setSleepEnd] = useState(preferences.sleepEnd);
  const [defaultSessionMinutes, setDefaultSessionMinutes] = useState(
    preferences.defaultSessionMinutes
  );
  const [maxDailyStudyMinutes, setMaxDailyStudyMinutes] = useState(
    preferences.maxDailyStudyMinutes
  );
  const [breakMinutes, setBreakMinutes] = useState(preferences.breakMinutes);
  const [preferredSlots, setPreferredSlots] = useState<StudyPeriod[]>(
    preferences.preferredSlots
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingDeleteBlock, setPendingDeleteBlock] =
    useState<FixedBlockDTO | null>(null);
  const [deletingBlockIds, setDeletingBlockIds] = useState<Set<string>>(
    () => new Set()
  );

  useEscapeKey(open && !pendingDeleteBlock && !busy, onClose);

  if (!open) return null;

  const handleAddFixedBlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError("Vui lòng nhập tên lịch học hoặc việc bận.");
      return;
    }
    if (endTime <= startTime) {
      setError("Giờ kết thúc phải lớn hơn giờ bắt đầu.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ item?: FixedBlockDTO }>("/api/fixed-blocks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          category: isRecurring ? category : "busy_once",
          isRecurring,
          dayOfWeek: isRecurring ? dayOfWeek : null,
          specificDate: isRecurring ? null : specificDate,
          startTime,
          endTime,
          source: "manual",
        }),
        fallbackErrorMessage: "Không thể thêm lịch bận.",
      });
      setTitle("");
      if (res.item && onFixedBlockAdded) {
        onFixedBlockAdded(res.item, "Đã thêm khung giờ cố định mới.");
      } else {
        await onUpdated("Đã thêm khung giờ cố định mới.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi thêm lịch.");
    } finally {
      setBusy(false);
    }
  };

  const confirmDeleteBlock = async () => {
    const block = pendingDeleteBlock;
    if (!block || deletingBlockIds.has(block.id)) return;
    setPendingDeleteBlock(null);
    setDeletingBlockIds((prev) => new Set(prev).add(block.id));
    setError(null);
    try {
      if (onDeleteFixedBlockOptimistic) {
        await onDeleteFixedBlockOptimistic(block);
      } else {
        await apiFetch(`/api/fixed-blocks?id=${encodeURIComponent(block.id)}`, {
          method: "DELETE",
          fallbackErrorMessage: "Không thể xóa khung giờ cố định.",
        });
        await onUpdated("Đã xóa khung giờ cố định.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi xóa lịch.");
    } finally {
      setDeletingBlockIds((prev) => {
        const next = new Set(prev);
        next.delete(block.id);
        return next;
      });
    }
  };

  const togglePeriod = (period: StudyPeriod) => {
    setPreferredSlots((prev) => {
      if (prev.includes(period)) {
        if (prev.length === 1) return prev;
        return prev.filter((p) => p !== period);
      }
      return [...prev, period];
    });
  };

  const handleSavePrefs = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/api/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sleepStart,
          sleepEnd,
          defaultSessionMinutes: Number(defaultSessionMinutes),
          maxDailyStudyMinutes: Number(maxDailyStudyMinutes),
          breakMinutes: Number(breakMinutes),
          preferredSlots,
        }),
        fallbackErrorMessage: "Không thể lưu cấu hình.",
      });
      await onUpdated("Đã cập nhật giờ ngủ & thói quen học tập.");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi lưu cấu hình.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--muted)] text-[var(--foreground)]">
              <Settings className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight">
                Trung tâm Cài đặt &amp; Hệ thống
              </h2>
              <p className="text-xs text-[var(--muted-foreground)]">
                Quản lý lịch cố định, giờ nghỉ, thông báo PWA, AI/BYOK và không gian làm việc.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cài đặt"
            className="rounded-lg p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Unified Settings Tabs */}
        <div className="flex gap-1 overflow-x-auto border-b border-[var(--border)] bg-[var(--background)] px-5 py-2">
          <button
            type="button"
            onClick={() => setTab("fixed")}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === "fixed"
                ? "border border-[var(--border)] bg-[var(--card)] text-[var(--accent-text)] shadow-2xs"
                : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            }`}
          >
            <Calendar className="h-3.5 w-3.5" />
            Lịch cố định ({fixedBlocks.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("prefs")}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === "prefs"
                ? "border border-[var(--border)] bg-[var(--card)] text-[var(--accent-text)] shadow-2xs"
                : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            }`}
          >
            <Moon className="h-3.5 w-3.5" />
            Giờ nghỉ &amp; Nhịp
          </button>
          <button
            type="button"
            onClick={() => setTab("notifications")}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === "notifications"
                ? "border border-[var(--border)] bg-[var(--card)] text-[var(--accent-text)] shadow-2xs"
                : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            }`}
          >
            <BellRing className="h-3.5 w-3.5" />
            Thông báo &amp; PWA
          </button>
          <button
            type="button"
            onClick={() => setTab("ai")}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === "ai"
                ? "border border-[var(--border)] bg-[var(--card)] text-[var(--accent-text)] shadow-2xs"
                : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            AI &amp; BYOK
          </button>
          <button
            type="button"
            onClick={() => setTab("workspace")}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === "workspace"
                ? "border border-[var(--border)] bg-[var(--card)] text-[var(--accent-text)] shadow-2xs"
                : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Không gian
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {error && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
              {error}
            </div>
          )}

          {tab === "workspace" ? (
            <WorkspaceSettingsPanel
              key={activeWorkspace.id}
              activeWorkspace={activeWorkspace}
              workspacesCount={workspacesCount}
              onWorkspaceUpdated={onWorkspaceUpdated}
              onWorkspaceDeleted={async (payload) => {
                await onWorkspaceDeleted(payload);
                onClose();
              }}
            />
          ) : tab === "ai" ? (
            <AiByokSettingsPanel />
          ) : tab === "notifications" ? (
            <NotificationsSyncPanel
              installPromptEvent={installPromptEvent}
              isStandalonePwa={isStandalonePwa}
              onInstallPwa={onInstallPwa ?? (async () => {})}
              onSampleResetDone={async () => {
                if (onSampleResetDone) {
                  await onSampleResetDone();
                }
                onClose();
              }}
              onNotifyToast={onNotifyToast ?? (() => {})}
            />
          ) : tab === "fixed" ? (
            <div className="space-y-5">
              <form
                onSubmit={handleAddFixedBlock}
                noValidate
                className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40"
              >
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Thêm lịch học cố định / lịch bận thủ công
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="VD: Cơ sở dữ liệu / Đi làm thêm"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
                  />
                  <div className="flex gap-2">
                    <select
                      value={isRecurring ? "recurring" : "once"}
                      onChange={(e) =>
                        setIsRecurring(e.target.value === "recurring")
                      }
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      <option value="recurring">Lặp hằng tuần</option>
                      <option value="once">Bận 1 ngày cụ thể</option>
                    </select>
                    <select
                      value={category}
                      onChange={(e) =>
                        setCategory(
                          e.target.value as "class" | "work" | "personal" | "busy_once"
                        )
                      }
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      <option value="class">Học trên lớp</option>
                      <option value="work">Làm thêm</option>
                      <option value="personal">Cá nhân</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  {isRecurring ? (
                    <select
                      value={dayOfWeek}
                      onChange={(e) => setDayOfWeek(Number(e.target.value))}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      {DAY_LABELS_FULL.map((label, idx) => (
                        <option key={label} value={idx}>
                          {label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="date"
                      value={specificDate}
                      onChange={(e) => setSpecificDate(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  )}
                  <TimeSelect24h
                    value={startTime}
                    onChange={setStartTime}
                    ariaLabel="Giờ bắt đầu (24h)"
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <TimeSelect24h
                    value={endTime}
                    onChange={setEndTime}
                    ariaLabel="Giờ kết thúc (24h)"
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  Thêm vào lịch cố định
                </button>
              </form>

              <div className="space-y-2">
                {fixedBlocks.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">
                    Chưa có lịch học cố định nào. Hãy tải ảnh TKB hoặc thêm ở trên!
                  </p>
                ) : (
                  fixedBlocks.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs dark:border-slate-800"
                    >
                      <div>
                        <p className="font-semibold text-slate-800 dark:text-slate-100">
                          {b.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {b.isRecurring
                            ? DAY_LABELS_FULL[b.dayOfWeek ?? 1]
                            : `Ngày ${b.specificDate}`}{" "}
                          ·{" "}
                          <span className="font-mono">
                            {b.startTime}–{b.endTime}
                          </span>{" "}
                          ·{" "}
                          <span className="uppercase">{b.source}</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy || deletingBlockIds.has(b.id)}
                        onClick={() => setPendingDeleteBlock(b)}
                        title="Xóa khung giờ cố định"
                        aria-label={`Xóa khung giờ ${b.title}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {deletingBlockIds.has(b.id) ? (
                          <Loader2 className="h-4 w-4 animate-spin text-rose-500" />
                        ) : (
                          <Trash2 className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleSavePrefs} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    Giờ đi ngủ (né tuyệt đối)
                  </span>
                  <TimeSelect24h
                    value={sleepStart}
                    onChange={setSleepStart}
                    ariaLabel="Giờ đi ngủ (24h)"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    Giờ thức dậy
                  </span>
                  <TimeSelect24h
                    value={sleepEnd}
                    onChange={setSleepEnd}
                    ariaLabel="Giờ thức dậy (24h)"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    Phiên học chuẩn (phút)
                  </span>
                  <input
                    type="number"
                    min={30}
                    max={150}
                    step={15}
                    value={defaultSessionMinutes}
                    onChange={(e) =>
                      setDefaultSessionMinutes(Number(e.target.value))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    Nghỉ giữa phiên (phút)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={45}
                    step={5}
                    value={breakMinutes}
                    onChange={(e) => setBreakMinutes(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    Tối đa/ngày (phút)
                  </span>
                  <input
                    type="number"
                    min={60}
                    max={600}
                    step={30}
                    value={maxDailyStudyMinutes}
                    onChange={(e) =>
                      setMaxDailyStudyMinutes(Number(e.target.value))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                </label>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Khung buổi tự học ưu tiên
                </span>
                <div className="flex flex-wrap gap-2">
                  {(["evening", "morning", "afternoon"] as StudyPeriod[]).map(
                    (period) => {
                      const active = preferredSlots.includes(period);
                      return (
                        <button
                          key={period}
                          type="button"
                          onClick={() => togglePeriod(period)}
                          className={`rounded-xl border px-3 py-2 text-xs font-medium transition ${
                            active
                              ? "border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                              : "border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700"
                          }`}
                        >
                          {PERIOD_LABELS[period]}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Lưu cài đặt
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pendingDeleteBlock)}
        title="Xóa khung giờ cố định?"
        description={
          pendingDeleteBlock
            ? `Bạn có chắc muốn xóa "${pendingDeleteBlock.title}" (${pendingDeleteBlock.startTime}–${pendingDeleteBlock.endTime}) khỏi lịch cố định?`
            : ""
        }
        confirmLabel="Xóa khung giờ"
        onConfirm={confirmDeleteBlock}
        onCancel={() => setPendingDeleteBlock(null)}
      />
    </div>
  );
}
