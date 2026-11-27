"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Flame,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Timer,
  X,
} from "lucide-react";
import { toVNDateParts } from "@/lib/scheduler/timezone";
import type { SessionDTO } from "@/types/studyflow";

interface FocusSessionModalProps {
  session: SessionDTO | null;
  onClose: () => void;
  onCompletedSession: (session: SessionDTO) => Promise<void>;
  onAutoRescued: (message: string) => Promise<void>;
}

function formatMMSS(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function FocusSessionModal({
  session,
  onClose,
  onCompletedSession,
  onAutoRescued,
}: FocusSessionModalProps) {
  const sessionMinutes = session
    ? Math.max(15, Math.round((session.endAt - session.startAt) / 60000))
    : 25;

  const [presetMode, setPresetMode] = useState<"session" | "pomodoro">("pomodoro");
  const totalSeconds = (presetMode === "pomodoro" ? 25 : sessionMinutes) * 60;
  const [secondsLeft, setSecondsLeft] = useState<number>(25 * 60);
  const [running, setRunning] = useState<boolean>(true);
  const [busyAction, setBusyAction] = useState<"done" | "rescue" | null>(null);
  const [rescueFeedback, setRescueFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    setSecondsLeft((presetMode === "pomodoro" ? 25 : sessionMinutes) * 60);
  }, [presetMode, session, sessionMinutes]);

  useEffect(() => {
    if (!session || !running) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [running, session]);

  if (!session) return null;

  const startParts = toVNDateParts(session.startAt);
  const endParts = toVNDateParts(session.endAt);
  const progress =
    totalSeconds > 0
      ? Math.min(1, Math.max(0, (totalSeconds - secondsLeft) / totalSeconds))
      : 1;
  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progress);

  const handleMarkDone = async () => {
    setBusyAction("done");
    setError(null);
    try {
      const res = await fetch(`/api/sessions/${session.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "completed" }),
      });
      if (!res.ok) throw new Error("Không thể cập nhật trạng thái hoàn thành.");
      await onCompletedSession(session);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi cập nhật phiên học.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleTiredRescue = async () => {
    setBusyAction("rescue");
    setError(null);
    setRunning(false);
    try {
      const res = await fetch("/api/schedule/reschedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preset: "tonight_off",
          reason: `Mệt trong lúc học "${session.taskTitle}" — dời tự động từ Focus Mode`,
          logToChat: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Không thể dời lịch lúc này.");

      const msg =
        json.cancelledCount > 0
          ? `Đã dời ${json.cancelledCount} phiên sang khung giờ trống mới (0% trùng) — nghỉ ngơi đi nhé!`
          : "Đã khóa khung giờ nghỉ tối nay — không có phiên nào bị đụng giờ!";
      setRescueFeedback(msg);
      await onAutoRescued(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi gọi Auto-Reschedule.");
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div
          className="h-2 w-full"
          style={{ backgroundColor: session.goalColor }}
        />

        <div className="p-6">
          {/* Top bar */}
          <div className="flex items-start justify-between gap-3">
            <div>
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                style={{
                  backgroundColor: `${session.goalColor}18`,
                  color: session.goalColor,
                }}
              >
                <Timer className="h-3 w-3" />
                Focus Mode · {session.goalTitle}
              </span>
              <h2 className="mt-2 text-lg font-extrabold leading-snug text-slate-900 dark:text-slate-50">
                {session.taskTitle}
              </h2>
              <p className="mt-0.5 font-mono text-xs text-slate-500">
                {startParts.dateStr} · {startParts.timeStr} – {endParts.timeStr} ({sessionMinutes} phút)
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Preset switcher */}
          <div className="mt-4 flex justify-center">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-xs dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  setPresetMode("pomodoro");
                  setRunning(false);
                }}
                className={`rounded-lg px-3 py-1 font-semibold transition ${
                  presetMode === "pomodoro"
                    ? "bg-white text-blue-600 shadow-2xs dark:bg-slate-900 dark:text-blue-400"
                    : "text-slate-500"
                }`}
              >
                Pomodoro 25p
              </button>
              <button
                type="button"
                onClick={() => {
                  setPresetMode("session");
                  setRunning(false);
                }}
                className={`rounded-lg px-3 py-1 font-semibold transition ${
                  presetMode === "session"
                    ? "bg-white text-blue-600 shadow-2xs dark:bg-slate-900 dark:text-blue-400"
                    : "text-slate-500"
                }`}
              >
                Đủ phiên ({sessionMinutes}p)
              </button>
            </div>
          </div>

          {/* Circular Countdown */}
          <div className="relative my-5 flex items-center justify-center">
            <svg className="h-48 w-48 -rotate-90" viewBox="0 0 200 200">
              <circle
                cx="100"
                cy="100"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="10"
                className="text-slate-100 dark:text-slate-800"
              />
              <circle
                cx="100"
                cy="100"
                r={radius}
                fill="none"
                stroke={session.goalColor}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-all duration-700"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                {formatMMSS(secondsLeft)}
              </span>
              <span className="mt-1 text-[11px] font-medium text-slate-400">
                {secondsLeft === 0
                  ? "Hết giờ tập trung!"
                  : running
                  ? "Đang tập trung..."
                  : "Đang tạm dừng"}
              </span>
            </div>
          </div>

          {/* Timer controls */}
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setRunning((r) => !r)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {running ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  Tạm dừng
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  Tiếp tục
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setRunning(false);
                setSecondsLeft(totalSeconds);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              title="Đặt lại đồng hồ"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Đặt lại
            </button>
          </div>

          {/* Motivation note */}
          {session.aiMotivationNote && !rescueFeedback && (
            <div className="mt-4 flex items-start gap-2 rounded-xl bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
              <p>{session.aiMotivationNote}</p>
            </div>
          )}

          {rescueFeedback && (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
              {rescueFeedback}
            </div>
          )}

          {error && (
            <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          {/* 2 Big Zero-Friction Action Buttons */}
          <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleMarkDone}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-600 px-4 py-3 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50"
            >
              {busyAction === "done" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              Xong phiên này
            </button>

            <button
              type="button"
              disabled={busyAction !== null || Boolean(rescueFeedback)}
              onClick={handleTiredRescue}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-orange-500 to-rose-600 px-4 py-3 text-xs font-bold text-white shadow-xs transition hover:opacity-95 disabled:opacity-50"
            >
              {busyAction === "rescue" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Flame className="h-4 w-4" />
              )}
              Mệt quá, dời hộ mình
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
