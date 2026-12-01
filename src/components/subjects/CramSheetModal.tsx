"use client";

import { useState } from "react";
import {
  BookMarked,
  BookmarkCheck,
  CalendarPlus,
  CheckSquare,
  Lightbulb,
  Loader2,
  Sigma,
  Sparkles,
  X,
} from "lucide-react";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import type { CramSheetResult } from "@/lib/ai/cram-sheet";
import { apiFetch } from "@/lib/http/api-client";

interface CramSheetModalProps {
  open: boolean;
  loading: boolean;
  error: string | null;
  data: CramSheetResult | null;
  onClose: () => void;
  onSavedToVault: () => Promise<void>;
  onScheduleStudy: (prompt: string) => void;
}

export function CramSheetModal({
  open,
  loading,
  error,
  data,
  onClose,
  onSavedToVault,
  onScheduleStudy,
}: CramSheetModalProps) {
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);

  useEscapeKey(open && !saving, onClose);

  if (!open) return null;

  const isSaved = Boolean(savedId || data?.savedItemId);

  const handleSaveToVault = async () => {
    if (!data || saving || isSaved) return;
    setSaving(true);
    try {
      const json = await apiFetch<CramSheetResult>(
        `/api/subjects/${data.subjectId}/cram-sheet`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ saveToVault: true }),
        }
      );
      setSavedId(json.savedItemId || "saved");
      await onSavedToVault();
    } catch {
      // ignore transient save failure
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-gradient-to-r from-violet-50 via-blue-50 to-white px-5 py-4 dark:border-slate-800 dark:from-violet-950/40 dark:via-blue-950/30 dark:to-slate-900">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-blue-600 text-white shadow-xs">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                {data?.cramSheet.title || "AI Cram Sheet — Đề cương ôn thi 1 chạm"}
              </h2>
              <p className="text-xs text-slate-500">
                {data
                  ? `Tổng hợp tự động từ ${data.sourceItemCount} ảnh bảng, điểm cộng & tài liệu môn ${data.subjectName}`
                  : "Đang tổng hợp toàn bộ ảnh chụp bảng & ghi chú của môn học..."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/80 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {loading && (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <Loader2 className="mb-3 h-8 w-8 animate-spin text-violet-600" />
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                AI đang đọc lại toàn bộ kho ảnh & ghi chú của môn...
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Đang chắt lọc công thức trọng tâm, bài đã lên bảng và checklist ôn tập.
              </p>
            </div>
          )}

          {error && !loading && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
              {error}
            </div>
          )}

          {data && !loading && (
            <>
              <div className="rounded-xl border border-violet-200/80 bg-violet-50/60 p-3.5 text-xs leading-relaxed text-violet-950 dark:border-violet-900 dark:bg-violet-950/30 dark:text-violet-200">
                {data.cramSheet.overview}
              </div>

              {/* Công thức / Khái niệm cốt lõi */}
              {data.cramSheet.keyFormulas.length > 0 && (
                <section className="space-y-2.5">
                  <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-500">
                    <Sigma className="h-4 w-4 text-blue-600" />
                    Công thức & Khái niệm cốt lõi
                  </h3>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {data.cramSheet.keyFormulas.map((f, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                      >
                        <p className="font-bold text-slate-900 dark:text-slate-100">
                          {f.name}
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-blue-700 dark:text-blue-300">
                          {f.content}
                        </p>
                        {f.note && (
                          <p className="mt-1 text-[11px] text-slate-500">
                            {f.note}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Chủ đề trọng tâm */}
              <section className="space-y-2.5">
                <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-500">
                  <BookMarked className="h-4 w-4 text-violet-600" />
                  Chủ đề trọng tâm hay ra thi
                </h3>
                <div className="space-y-2">
                  {data.cramSheet.coreTopics.map((topic, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                    >
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {idx + 1}. {topic.topic}
                      </p>
                      <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
                        {topic.summary}
                      </p>
                      <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                        <strong>Cần nhớ:</strong> {topic.mustRemember}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              {/* Checklist & Mẹo thi */}
              <div className="grid gap-3 sm:grid-cols-2">
                <section className="rounded-xl border border-slate-200 p-3.5 text-xs dark:border-slate-800">
                  <h4 className="mb-2 flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
                    <CheckSquare className="h-4 w-4 text-emerald-600" />
                    Checklist luyện trước giờ thi
                  </h4>
                  <ul className="space-y-1.5 text-slate-600 dark:text-slate-300">
                    {data.cramSheet.practiceChecklist.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="rounded-xl border border-slate-200 p-3.5 text-xs dark:border-slate-800">
                  <h4 className="mb-2 flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
                    <Lightbulb className="h-4 w-4 text-amber-500" />
                    Mẹo làm bài đạt điểm cao
                  </h4>
                  <ul className="space-y-1.5 text-slate-600 dark:text-slate-300">
                    {data.cramSheet.examTips.map((tip, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        {data && !loading && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <span className="font-mono text-[10px] text-slate-400">
              {data.usedModelId ? `Model: ${data.usedModelId}` : "Deterministic summary"}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={saving || isSaved}
                onClick={handleSaveToVault}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <BookmarkCheck className="h-3.5 w-3.5 text-emerald-600" />
                )}
                {isSaved ? "Đã lưu vào Kho môn" : "Lưu vào Kho tài liệu"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const topicList = data.cramSheet.coreTopics
                    .map((t) => t.topic)
                    .join(", ");
                  onClose();
                  onScheduleStudy(
                    `Xếp lịch ôn thi môn ${data.subjectName} trong 5 ngày tới theo đề cương trọng tâm gồm: ${topicList}`
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-blue-700"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                Xếp lịch ôn đề cương này
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
