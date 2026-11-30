"use client";

import { AlertTriangle, Flame, Sparkles, X } from "lucide-react";
import type { GoalDTO } from "@/types/studyflow";
import type { OverloadAdviceDTO } from "@/components/reschedule/PanicRescheduleDialog";

interface OverloadBannerProps {
  atRiskGoals: GoalDTO[];
  shortfallMinutes?: number;
  aiAdvice?: OverloadAdviceDTO | null;
  onOpenReschedule: () => void;
  onAskAiRescue: (prompt: string) => void;
  onDismiss?: () => void;
}

export function OverloadBanner({
  atRiskGoals,
  shortfallMinutes,
  aiAdvice,
  onOpenReschedule,
  onAskAiRescue,
  onDismiss,
}: OverloadBannerProps) {
  const hasOverload = (shortfallMinutes ?? 0) > 0 || atRiskGoals.length > 0;
  if (!hasOverload) return null;

  const hoursText = shortfallMinutes
    ? `${(shortfallMinutes / 60).toFixed(1).replace(/\.0$/, "")} giờ (${shortfallMinutes} phút)`
    : null;

  const goalNames = atRiskGoals.map((g) => g.title).join(", ");

  return (
    <div className="border-b border-amber-300 bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50 px-4 py-2.5 dark:border-amber-900/70 dark:from-amber-950/50 dark:via-orange-950/40 dark:to-amber-950/50">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="text-xs">
            <p className="font-bold text-amber-950 dark:text-amber-100">
              {aiAdvice?.headline
                ? `Cảnh báo quá tải: ${aiAdvice.headline}`
                : hoursText
                ? `Cảnh báo quá tải: Hiện thiếu ${hoursText} trống trước deadline`
                : `Cảnh báo quá tải: ${atRiskGoals.length} mục tiêu đang có nguy cơ trễ hạn`}
            </p>
            <p className="mt-0.5 text-[11px] text-amber-800 dark:text-amber-300">
              {aiAdvice?.analysis ||
                (goalNames
                  ? `Mục tiêu ảnh hưởng: ${goalNames}. Hệ thống luôn bảo vệ giờ nghỉ và không xếp chồng lịch.`
                  : "Hệ thống phát hiện tổng quỹ thời gian trống hiện nhỏ hơn khối lượng cần thực hiện.")}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              onAskAiRescue(
                `Lịch trình hiện đang bị quá tải${
                  hoursText ? ` (thiếu ${hoursText})` : ""
                }${
                  goalNames ? ` cho mục tiêu: ${goalNames}` : ""
                }. Hãy tư vấn phương án tối ưu thứ tự ưu tiên hoặc điều chỉnh khối lượng hợp lý.`
              )
            }
            className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-amber-700"
          >
            <Sparkles className="h-3 w-3" />
            Nhờ AI tối ưu ưu tiên
          </button>
          <button
            type="button"
            onClick={onOpenReschedule}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-50 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200"
          >
            <Flame className="h-3 w-3 text-orange-500" />
            Điều phối lại
          </button>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-lg p-1 text-amber-700/70 hover:bg-amber-200/50"
              title="Ẩn tạm banner"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
