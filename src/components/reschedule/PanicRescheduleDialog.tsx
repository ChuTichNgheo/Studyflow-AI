"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Flame,
  Loader2,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { TimeSelect24h } from "@/components/ui/TimeSelect24h";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { apiFetch } from "@/lib/http/api-client";
import { getVNDateString } from "@/lib/scheduler/timezone";

export type ReschedulePreset =
  | "tonight_off"
  | "today_off"
  | "missed_only"
  | "rebalance_all"
  | "custom_busy";

export interface RescheduleDiffItem {
  taskId: string;
  taskTitle: string;
  previousRanges: string[];
  newRanges: string[];
}

export interface OverloadAdviceDTO {
  headline: string;
  analysis: string;
  actionOptions: Array<{
    title: string;
    impact: string;
    detail: string;
  }>;
}

export interface RescheduleApiResponse {
  ok?: boolean;
  preset: ReschedulePreset;
  addedBusyBlock: {
    id: string;
    title: string;
    specificDate: string;
    startTime: string;
    endTime: string;
  } | null;
  cancelledCount: number;
  createdCount: number;
  invariantValid: boolean;
  changes: RescheduleDiffItem[];
  overload: {
    isOverloaded: boolean;
    totalRequiredMinutes: number;
    totalScheduledMinutes: number;
    shortfallMinutes: number;
    affectedTasks: Array<{
      taskId: string;
      taskTitle: string;
      shortfallMinutes: number;
    }>;
    suggestions: string[];
  };
  aiAdvice: OverloadAdviceDTO | null;
  advisorModelId: string | null;
}

interface PanicRescheduleDialogProps {
  open: boolean;
  onClose: () => void;
  onCompleted: (result: RescheduleApiResponse) => Promise<void>;
}

const PRESETS: Array<{
  id: ReschedulePreset;
  title: string;
  desc: string;
  icon: typeof Moon;
  accent: string;
}> = [
  {
    id: "tonight_off",
    title: "Chặn buổi tối hôm nay",
    desc: "Khóa khung 18:00 đến giờ nghỉ và tự động chuyển toàn bộ phiên tối nay sang khung giờ trống kế tiếp.",
    icon: Moon,
    accent: "text-teal-700 bg-teal-50 dark:bg-teal-950/60 dark:text-teal-300",
  },
  {
    id: "today_off",
    title: "Chặn phần còn lại của hôm nay",
    desc: "Phân bổ đều toàn bộ phiên chưa hoàn thành trong hôm nay sang các ngày tới trước hạn chót.",
    icon: CalendarClock,
    accent: "text-amber-700 bg-amber-50 dark:bg-amber-950/60 dark:text-amber-300",
  },
  {
    id: "missed_only",
    title: "Chỉ sắp xếp lại phiên bị lỡ hoặc xung đột",
    desc: "Giữ nguyên lịch hợp lệ sắp tới, chỉ phân bổ lại các phiên quá giờ hoặc trùng khung bận mới.",
    icon: Clock,
    accent: "text-sky-700 bg-sky-50 dark:bg-sky-950/60 dark:text-sky-300",
  },
  {
    id: "rebalance_all",
    title: "Tối ưu lại toàn bộ lịch chưa hoàn thành",
    desc: "Chạy lại thuật toán phân bổ đều cho tất cả phiên còn lại theo mức ưu tiên và hạn chót mới nhất.",
    icon: RefreshCw,
    accent: "text-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  {
    id: "custom_busy",
    title: "Chặn khung giờ bận đột xuất",
    desc: "Chọn ngày và khung giờ phát sinh việc bận — hệ thống tự khóa khung đó và dời mọi phiên bị trùng.",
    icon: Flame,
    accent: "text-rose-600 bg-rose-50 dark:bg-rose-950/60 dark:text-rose-300",
  },
];

export function PanicRescheduleDialog({
  open,
  onClose,
  onCompleted,
}: PanicRescheduleDialogProps) {
  const [preset, setPreset] = useState<ReschedulePreset>("tonight_off");
  const [reason, setReason] = useState("");
  const [customDate, setCustomDate] = useState(() => getVNDateString(Date.now()));
  const [customStart, setCustomStart] = useState("19:00");
  const [customEnd, setCustomEnd] = useState("22:00");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RescheduleApiResponse | null>(null);

  const handleClose = () => {
    setResult(null);
    setError(null);
    onClose();
  };

  useEscapeKey(open && !loading, handleClose);

  if (!open) return null;

  const handleRun = async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await apiFetch<RescheduleApiResponse>(
        "/api/schedule/reschedule",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            preset,
            reason: reason.trim() || undefined,
            customBusy:
              preset === "custom_busy"
                ? {
                    title: reason.trim() || "Bận đột xuất",
                    dateStr: customDate,
                    startTime: customStart,
                    endTime: customEnd,
                  }
                : undefined,
            logToChat: true,
          }),
          fallbackErrorMessage: "Không thể xếp lại lịch lúc này.",
        }
      );
      setResult(payload);
      await onCompleted(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã có lỗi xảy ra.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-gradient-to-r from-orange-50 via-rose-50 to-white px-5 py-4 dark:border-slate-800 dark:from-orange-950/30 dark:via-rose-950/20 dark:to-slate-900">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-rose-600 text-white shadow-sm">
              <Flame className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-50">
                Điều phối lại lịch trình tự động
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Thuật toán xác định tự động gom các phiên dở dang và phân bổ vào khung giờ trống (0% trùng).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/80 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {!result ? (
            <>
              <div className="space-y-2">
                {PRESETS.map((item) => {
                  const Icon = item.icon;
                  const active = preset === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPreset(item.id)}
                      className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                        active
                          ? "border-orange-500 bg-orange-50/50 ring-2 ring-orange-500/15 dark:border-orange-500 dark:bg-orange-950/25"
                          : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900"
                      }`}
                    >
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${item.accent}`}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {item.desc}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {preset === "custom_busy" && (
                <div className="grid grid-cols-3 gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-700 dark:bg-slate-800/40">
                  <label className="space-y-1 text-xs">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      Ngày bận
                    </span>
                    <input
                      type="date"
                      value={customDate}
                      onChange={(e) => setCustomDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      Từ giờ (24h)
                    </span>
                    <TimeSelect24h
                      value={customStart}
                      onChange={setCustomStart}
                      ariaLabel="Từ giờ (24h)"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      Đến giờ (24h)
                    </span>
                    <TimeSelect24h
                      value={customEnd}
                      onChange={setCustomEnd}
                      ariaLabel="Đến giờ (24h)"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </label>
                </div>
              )}

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  Ghi chú lý do (tùy chọn — hiển thị trên lịch bận)
                </span>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="VD: Mệt cần nghỉ sớm / Họp nhóm đột xuất..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-orange-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
              </label>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                  {error}
                </div>
              )}
            </>
          ) : (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-4"
            >
              {/* Verification Banner */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 dark:border-emerald-900 dark:bg-emerald-950/40">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  <div>
                    <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                      {result.cancelledCount > 0
                        ? `Đã chữa cháy xong: dời ${result.cancelledCount} phiên → ${result.createdCount} khung giờ mới!`
                        : "Đã khóa lịch bận — không có phiên học nào bị đụng giờ!"}
                    </p>
                    {result.addedBusyBlock && (
                      <p className="text-xs text-emerald-700 dark:text-emerald-300">
                        Đã ghi nhận bận: {result.addedBusyBlock.title} (
                        {result.addedBusyBlock.specificDate}{" "}
                        {result.addedBusyBlock.startTime}–
                        {result.addedBusyBlock.endTime})
                      </p>
                    )}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-700 shadow-2xs ring-1 ring-emerald-200 dark:bg-slate-900 dark:text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  0% Trùng lịch
                </span>
              </div>

              {/* Before -> After Diff */}
              {result.changes.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    So sánh Trước / Sau khi xếp lại ({result.changes.length} đầu việc)
                  </h3>
                  <div className="space-y-2">
                    {result.changes.map((item, idx) => (
                      <motion.div
                        key={item.taskId}
                        initial={{ opacity: 0, x: -6 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: idx * 0.05 }}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                      >
                        <p className="font-semibold text-slate-800 dark:text-slate-100">
                          {item.taskTitle}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <div className="flex flex-wrap gap-1">
                            {item.previousRanges.map((r) => (
                              <span
                                key={`old-${r}`}
                                className="rounded-md bg-rose-50 px-2 py-0.5 font-mono text-[11px] text-rose-700 line-through dark:bg-rose-950/60 dark:text-rose-300"
                              >
                                {r}
                              </span>
                            ))}
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <div className="flex flex-wrap gap-1">
                            {item.newRanges.length > 0 ? (
                              item.newRanges.map((r) => (
                                <span
                                  key={`new-${r}`}
                                  className="rounded-md bg-emerald-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                                >
                                  {r}
                                </span>
                              ))
                            ) : (
                              <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                Quá tải — chưa đủ giờ trống trước deadline
                              </span>
                            )}
                          </div>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                </div>
              )}

              {/* Overload Guard & AI Advisor */}
              {result.overload.isOverloaded && (
                <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50/90 p-4 dark:border-amber-800 dark:bg-amber-950/40">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                    <div>
                      <p className="text-sm font-bold text-amber-950 dark:text-amber-200">
                        {result.aiAdvice?.headline ||
                          `Cảnh báo quá tải: thiếu ${result.overload.shortfallMinutes} phút trước deadline`}
                      </p>
                      <p className="mt-0.5 text-xs text-amber-900/90 dark:text-amber-300">
                        {result.aiAdvice?.analysis ||
                          result.overload.suggestions[0]}
                      </p>
                    </div>
                  </div>

                  {result.aiAdvice && (
                    <div className="space-y-2 border-t border-amber-200/80 pt-3 dark:border-amber-800/70">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                          <Sparkles className="h-3.5 w-3.5" />
                          AI Overload Advisor đề xuất
                        </span>
                        {result.advisorModelId && (
                          <span className="font-mono text-[10px] text-amber-700/75">
                            {result.advisorModelId}
                          </span>
                        )}
                      </div>
                      <div className="grid gap-2 sm:grid-cols-3">
                        {result.aiAdvice.actionOptions.map((opt, idx) => (
                          <div
                            key={idx}
                            className="rounded-lg border border-amber-200 bg-white/90 p-2.5 text-xs dark:border-amber-900 dark:bg-slate-900/80"
                          >
                            <p className="font-bold text-slate-900 dark:text-slate-100">
                              {opt.title}
                            </p>
                            <p className="mt-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                              {opt.impact}
                            </p>
                            <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                              {opt.detail}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3.5 dark:border-slate-800">
          {!result ? (
            <>
              <button
                type="button"
                onClick={handleClose}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleRun}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-rose-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:opacity-95 disabled:opacity-50"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Flame className="h-4 w-4" />
                )}
                {loading
                  ? "Đang tính lại khung giờ trống..."
                  : "Điều phối lại lịch ngay"}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleClose}
              className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-bold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
            >
              Xem trên Lịch ngay
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
