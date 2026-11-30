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
          ? `Đã tự động điều phối ${data.cancelledCount} phiên quá giờ sang ${data.createdCount} khung giờ trống mới (0% trùng).`
          : "Lịch trình đã được đồng bộ gọn gàng.";
      await onRescued(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border-b border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 text-xs">
          <ClockAlert className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
          <p className="text-[var(--foreground)]">
            <strong>Có {missedSessions.length} phiên đã qua giờ chưa hoàn thành</strong>
            <span className="hidden text-[var(--muted-foreground)] sm:inline">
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
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold text-[var(--primary-foreground)] shadow-2xs transition hover:opacity-90 disabled:opacity-50"
            style={{ backgroundColor: "var(--primary)" }}
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Sắp xếp bù tự động
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            title="Ẩn tạm thông báo"
            className="rounded-lg p-1 text-[var(--muted-foreground)] hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
