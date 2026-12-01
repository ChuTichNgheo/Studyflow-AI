"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Circle,
  Clock,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { TimeSelect24h } from "@/components/ui/TimeSelect24h";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { apiFetch } from "@/lib/http/api-client";
import {
  fromVNDateTime,
  toVNDateParts,
} from "@/lib/scheduler/timezone";
import type { SessionDTO } from "@/types/studyflow";

interface SessionDetailModalProps {
  session: SessionDTO | null;
  onClose: () => void;
  onUpdated: (message?: string) => Promise<void>;
  onDeleteSessionOptimistic?: (session: SessionDTO) => Promise<void>;
  onStartFocus?: (session: SessionDTO) => void;
}

export function SessionDetailModal({
  session,
  onClose,
  onUpdated,
  onDeleteSessionOptimistic,
  onStartFocus,
}: SessionDetailModalProps) {
  const startParts = session ? toVNDateParts(session.startAt) : null;
  const endParts = session ? toVNDateParts(session.endAt) : null;

  const [editing, setEditing] = useState(false);
  const [dateStr, setDateStr] = useState(startParts?.dateStr ?? "");
  const [startTime, setStartTime] = useState(startParts?.timeStr ?? "19:00");
  const [endTime, setEndTime] = useState(endParts?.timeStr ?? "20:00");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  useEscapeKey(Boolean(session) && !confirmDeleteOpen && !busy, onClose);

  if (!session || !startParts || !endParts) return null;

  const durationMin = Math.round((session.endAt - session.startAt) / 60000);
  const isCompleted = session.status === "completed";

  const handleToggleComplete = async () => {
    setBusy(true);
    setError(null);
    try {
      const nextStatus = isCompleted ? "scheduled" : "completed";
      await apiFetch(`/api/sessions/${session.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
        fallbackErrorMessage: "Không thể cập nhật trạng thái.",
      });
      await onUpdated(
        nextStatus === "completed"
          ? `Đã hoàn thành phiên "${session.taskTitle}"!`
          : "Đã mở lại trạng thái phiên học."
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi cập nhật.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTime = async () => {
    setBusy(true);
    setError(null);
    try {
      const nextStart = fromVNDateTime(dateStr, startTime);
      const nextEnd = fromVNDateTime(dateStr, endTime);
      if (nextEnd <= nextStart) {
        throw new Error("Giờ kết thúc phải lớn hơn giờ bắt đầu.");
      }

      await apiFetch(`/api/sessions/${session.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ startAt: nextStart, endAt: nextEnd }),
        fallbackErrorMessage: "Không thể đổi giờ phiên học.",
      });
      await onUpdated("Đã cập nhật khung giờ phiên học.");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi đổi giờ.");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setConfirmDeleteOpen(false);
    if (onDeleteSessionOptimistic) {
      onClose();
      void onDeleteSessionOptimistic(session);
      return;
    }
    setBusy(true);
    try {
      await apiFetch(`/api/sessions/${session.id}`, {
        method: "DELETE",
        fallbackErrorMessage: "Không thể xóa phiên học.",
      });
      await onUpdated("Đã xóa phiên học khỏi lịch.");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi xóa phiên.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div
          className="h-2 w-full"
          style={{ backgroundColor: session.goalColor }}
        />

        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                style={{
                  backgroundColor: `${session.goalColor}18`,
                  color: session.goalColor,
                }}
              >
                {session.goalTitle}
              </span>
              <h3 className="mt-2 text-base font-bold leading-snug">
                {session.taskTitle}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 font-mono font-medium dark:bg-slate-800">
              <Clock className="h-3.5 w-3.5 text-blue-600" />
              {startParts.dateStr} · {startParts.timeStr} – {endParts.timeStr} ({durationMin}p)
            </span>
            {session.rescheduleCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                <RefreshCw className="h-3 w-3" />
                Đã dời {session.rescheduleCount} lần
              </span>
            )}
          </div>

          {session.aiMotivationNote && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
              <p>{session.aiMotivationNote}</p>
            </div>
          )}

          {editing && (
            <div className="mt-4 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-700 dark:bg-slate-800/50">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Chỉnh nhanh ngày / giờ học
              </p>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="date"
                  value={dateStr}
                  onChange={(e) => setDateStr(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
                <TimeSelect24h
                  value={startTime}
                  onChange={setStartTime}
                  ariaLabel="Giờ bắt đầu (24h)"
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                />
                <TimeSelect24h
                  value={endTime}
                  onChange={setEndTime}
                  ariaLabel="Giờ kết thúc (24h)"
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="rounded-lg px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-200/70"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveTime}
                  className="rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Lưu giờ mới
                </button>
              </div>
            </div>
          )}

          {error && (
            <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-1.5">
              {!isCompleted && onStartFocus && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onStartFocus(session);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700"
                >
                  <Play className="h-3.5 w-3.5" />
                  Vào học ngay
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={handleToggleComplete}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                  isCompleted
                    ? "border border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    : "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
                }`}
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : isCompleted ? (
                  <Circle className="h-3.5 w-3.5" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                {isCompleted ? "Mở lại" : "Hoàn thành"}
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {!editing && (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Đổi giờ
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDeleteOpen(true)}
                title="Xóa phiên học"
                aria-label="Xóa phiên học"
                className="rounded-xl border border-rose-200 p-2 text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900 dark:hover:bg-rose-950/50"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Xóa phiên học?"
        description={`Bạn có chắc muốn xóa phiên "${session.taskTitle}" khỏi lịch trình?`}
        confirmLabel="Xóa phiên"
        onConfirm={handleDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
