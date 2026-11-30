"use client";

import { useEffect, useMemo, useState } from "react";
import { ClockAlert, Loader2, RefreshCw, X } from "lucide-react";
import { apiFetch } from "@/lib/http/api-client";
import type { SessionDTO } from "@/types/studyflow";

interface MissedSessionsBannerProps {
  sessions: SessionDTO[];
  onRescued: (message: string) => Promise<void>;
}

export function MissedSessionsBanner({
  sessions,
  onRescued,
}: MissedSessionsBannerProps) {
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const missedSessions = useMemo(() => {
    if (nowMs === null) return [];
    return sessions.filter(
      (s) =>
        s.status === "missed" ||
        (s.status === "scheduled" && s.endAt < nowMs)
    );
  }, [sessions, nowMs]);

  if (dismissed || missedSessions.length === 0) return null;

  const sampleNames = missedSessions
    .slice(0, 2)
    .map((s) => s.taskTitle)
    .join(", ");
  const extraCount = Math.max(0, missedSessions.length - 2);

  const handleAutoRescue = async () => {
    setBusy(true);
    try {
      const data = await apiFetch<{ cancelledCount: number; createdCount: number }>(
        "/api/schedule/reschedule",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            preset: "missed_only",
            reason: "Tự động xếp bù các phiên học bị lỡ (Missed Auto-Catch)",
            logToChat: true,
          }),
          fallbackErrorMessage: "Không thể xếp lại phiên lỡ.",
        }
      );

      const msg =
        data.cancelledCount > 0
          ? `Đã tự động cứu ${data.cancelledCount} phiên bị lỡ sang ${data.createdCount} khung giờ trống mới (0% trùng)!`
          : "Các phiên đã được đồng bộ gọn gàng!";
      await onRescued(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border-b border-indigo-200 bg-gradient-to-r from-indigo-50 via-blue-50 to-indigo-50 px-4 py-2 dark:border-indigo-900/70 dark:from-indigo-950/50 dark:via-blue-950/40 dark:to-indigo-950/50">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 text-xs">
          <ClockAlert className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
          <p className="text-indigo-950 dark:text-indigo-100">
            <strong>Bạn vừa lỡ {missedSessions.length} phiên học đã qua giờ</strong>
            <span className="hidden text-indigo-700/90 sm:inline dark:text-indigo-300">
              {" "}
              ({sampleNames}
              {extraCount > 0 ? ` +${extraCount} phiên khác` : ""})
            </span>
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={handleAutoRescue}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-2xs transition hover:bg-indigo-700 disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Xếp bù 1 chạm
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            title="Ẩn tạm thanh này"
            className="rounded-lg p-1 text-indigo-500 hover:bg-indigo-200/50"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
