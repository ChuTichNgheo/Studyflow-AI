"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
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
import { ProgressiveBlur } from "@/components/ui/ProgressiveBlur";
import { apiFetch } from "@/lib/http/api-client";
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
      await apiFetch(`/api/sessions/${session.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "completed" }),
        fallbackErrorMessage: "Không thể cập nhật trạng thái hoàn thành.",
      });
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
      const data = await apiFetch<{ cancelledCount: number }>(
        "/api/schedule/reschedule",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            preset: "tonight_off",
            reason: `Điều phối lại tự động từ Focus Mode cho "${session.taskTitle}"`,
            logToChat: true,
          }),
          fallbackErrorMessage: "Không thể điều phối lại lịch lúc này.",
        }
      );

      const msg =
        data.cancelledCount > 0
          ? `Đã chuyển ${data.cancelledCount} phiên sang khung giờ trống mới (0% trùng).`
          : "Đã khóa khung giờ nghỉ tối nay — không có phiên nào bị xung đột.";
      setRescueFeedback(msg);
      await onAutoRescued(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi gọi Auto-Reschedule.");
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/78 p-4 backdrop-blur-md"
    >
      {/* Progressive Blur Top & Bottom Framing to Lock Visual Focus */}
      <ProgressiveBlur
        direction="top"
        maxBlurPx={14}
        tintColor="rgba(9, 9, 11, 0.55)"
        className="fixed inset-x-0 top-0 h-28"
      />
      <ProgressiveBlur
        direction="bottom"
        maxBlurPx={14}
        tintColor="rgba(9, 9, 11, 0.55)"
        className="fixed inset-x-0 bottom-0 h-28"
      />
      {/* Subtle Ambient Breathing Halo while Focus Timer is Running */}
      <motion.div
        aria-hidden="true"
        animate={
          running
            ? { opacity: [0.16, 0.3, 0.16], scale: [0.96, 1.05, 0.96] }
            : { opacity: 0.1, scale: 1 }
        }
        transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
        className="pointer-events-none fixed h-96 w-96 rounded-full blur-3xl"
        style={{ backgroundColor: session.goalColor }}
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="relative w-full max-w-md overflow-hidden rounded-3xl border border-white/15 bg-zinc-900/92 text-zinc-50 shadow-2xl shadow-black/50 backdrop-blur-xl"
      >
        <div
          className="h-1.5 w-full opacity-90"
          style={{ backgroundColor: session.goalColor }}
        />

        <div className="p-6">
          {/* Top bar */}
          <div className="flex items-start justify-between gap-3">
            <div>
              <span
                className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-0.5 text-[11px] font-semibold"
                style={{
                  backgroundColor: `${session.goalColor}24`,
                  color: "#fafafa",
                }}
              >
                <Timer className="h-3 w-3" style={{ color: session.goalColor }} />
                Focus Mode · {session.goalTitle}
              </span>
              <h2 className="mt-2.5 text-lg font-extrabold leading-snug tracking-tight text-white">
                {session.taskTitle}
              </h2>
              <p className="mt-1 font-mono text-xs tabular-nums text-zinc-400">
                {startParts.dateStr} · {startParts.timeStr} – {endParts.timeStr} ({sessionMinutes} phút)
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng Focus Mode"
              className="rounded-xl p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Preset switcher */}
          <div className="mt-4 flex justify-center">
            <div className="inline-flex rounded-xl border border-white/10 bg-zinc-950/70 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setPresetMode("pomodoro");
                  setRunning(false);
                }}
                className={`rounded-lg px-3 py-1 font-semibold transition ${
                  presetMode === "pomodoro"
                    ? "bg-white/12 text-white shadow-2xs"
                    : "text-zinc-400 hover:text-zinc-200"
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
                    ? "bg-white/12 text-white shadow-2xs"
                    : "text-zinc-400 hover:text-zinc-200"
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
                strokeWidth="8"
                className="text-white/10"
              />
              <circle
                cx="100"
                cy="100"
                r={radius}
                fill="none"
                stroke={session.goalColor}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-all duration-700"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono text-4xl font-bold tracking-tight tabular-nums text-white">
                {formatMMSS(secondsLeft)}
              </span>
              <span className="mt-1 text-[11px] font-medium text-zinc-400">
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
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-4 py-2 text-xs font-bold text-white transition hover:bg-white/15"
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
              className="inline-flex items-center gap-1 rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
              title="Đặt lại đồng hồ"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Đặt lại
            </button>
          </div>

          {/* Motivation note */}
          {session.aiMotivationNote && !rescueFeedback && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-xs text-zinc-200">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-400" />
              <p>{session.aiMotivationNote}</p>
            </div>
          )}

          {rescueFeedback && (
            <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-medium text-emerald-200">
              {rescueFeedback}
            </div>
          )}

          {error && (
            <div className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* 2 Big Zero-Friction Action Buttons */}
          <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-white/10 pt-4">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleMarkDone}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-600 px-4 py-3 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-500 disabled:opacity-50"
            >
              {busyAction === "done" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              Hoàn thành phiên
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
              Tạm dừng &amp; Dời lịch
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
