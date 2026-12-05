"use client";

import { useState, type ChangeEvent } from "react";
import {
  Camera,
  Check,
  ImagePlus,
  Loader2,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { CameraCaptureModal } from "@/components/media/CameraCaptureModal";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { apiFetch } from "@/lib/http/api-client";
import { DAY_LABELS_FULL, type OcrBlockDraft } from "@/types/studyflow";

interface TimetableUploadModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (summaryMsg: string) => void;
}

export function TimetableUploadModal({
  open,
  onClose,
  onSaved,
}: TimetableUploadModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [usedModel, setUsedModel] = useState<string | null>(null);
  const [blocks, setBlocks] = useState<OcrBlockDraft[]>([]);
  const [replaceExistingOcr, setReplaceExistingOcr] = useState(true);
  const [autoRescheduleConflicts, setAutoRescheduleConflicts] = useState(true);
  const [autoSyncSubjects, setAutoSyncSubjects] = useState(true);
  const [cameraOpen, setCameraOpen] = useState(false);

  useEscapeKey(open && !parsing && !saving, onClose);

  if (!open) return null;

  const setSelectedImageFile = (selected: File) => {
    if (selected.size > 5 * 1024 * 1024) {
      setError("Ảnh vượt quá giới hạn 5MB. Vui lòng chọn ảnh nhẹ hơn.");
      return;
    }
    setFile(selected);
    setError(null);
    setSummary(null);
    setBlocks([]);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(selected);
    });
  };

  const handleFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    e.target.value = "";
    if (!selected) return;
    setSelectedImageFile(selected);
  };

  const handleParse = async () => {
    if (!file) return;
    setParsing(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      const json = await apiFetch<{
        summary: string;
        usedModelId?: string | null;
        blocks?: Array<Omit<OcrBlockDraft, "id" | "selected">>;
      }>("/api/timetable/parse", {
        method: "POST",
        body: formData,
      });

      setSummary(json.summary);
      setUsedModel(json.usedModelId || null);
      setBlocks(
        (json.blocks || []).map(
          (b, idx): OcrBlockDraft => ({
            ...b,
            id: `ocr-${idx}-${Date.now()}`,
            selected: true,
          })
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi đọc ảnh TKB.");
    } finally {
      setParsing(false);
    }
  };

  const updateBlock = (id: string, patch: Partial<OcrBlockDraft>) => {
    setBlocks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, ...patch } : b))
    );
  };

  const removeBlock = (id: string) => {
    setBlocks((prev) => prev.filter((b) => b.id !== id));
  };

  const handleSave = async () => {
    const selectedBlocks = blocks.filter((b) => b.selected);
    if (selectedBlocks.length === 0) {
      setError("Hãy chọn ít nhất 1 khung giờ để lưu vào Thời khóa biểu.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const data = await apiFetch<{
        insertedCount: number;
        rescheduleReport?: { cancelledCount?: number } | null;
        syncedSubjects?: { createdCount?: number; updatedCount?: number };
      }>("/api/fixed-blocks/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          replaceExistingOcr,
          autoRescheduleConflicts,
          autoSyncSubjects,
          blocks: selectedBlocks.map((b) => ({
            title: b.title,
            category: b.category,
            dayOfWeek: b.dayOfWeek,
            startTime: b.startTime,
            endTime: b.endTime,
            room: b.room?.trim() || null,
            lecturer: b.lecturer?.trim() || null,
            code: b.code?.trim() || null,
          })),
        }),
        fallbackErrorMessage: "Không thể lưu Thời khóa biểu.",
      });

      const movedCount = data.rescheduleReport?.cancelledCount ?? 0;
      const subjCreated = data.syncedSubjects?.createdCount ?? 0;
      const subjUpdated = data.syncedSubjects?.updatedCount ?? 0;
      const syncNote =
        subjCreated + subjUpdated > 0
          ? ` · Đồng bộ ${subjCreated} môn mới & cập nhật ${subjUpdated} môn (phòng/GV)`
          : "";
      const msg =
        movedCount > 0
          ? `Đã lưu ${data.insertedCount} khung TKB, dời ${movedCount} phiên trùng${syncNote}!`
          : `Đã lưu ${data.insertedCount} khung TKB cố định${syncNote}!`;

      onSaved(msg);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi khi lưu TKB.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400">
              <ImagePlus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold">
                Quét ảnh Thời khóa biểu bằng AI
              </h2>
              <p className="text-xs text-slate-500">
                Tải ảnh chụp TKB trường — AI tự động trích xuất để né 100% giờ học cố định.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại quét ảnh thời khóa biểu"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Upload Zone */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <label className="flex flex-1 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 text-center transition hover:border-blue-400 hover:bg-blue-50/40 dark:border-slate-700 dark:bg-slate-800/40">
                <UploadCloud className="mb-1.5 h-7 w-7 text-blue-500" />
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  {file ? file.name : "Chọn hoặc kéo ảnh TKB vào đây"}
                </span>
                <span className="mt-1 text-xs text-slate-500">
                  Hỗ trợ PNG, JPG, WEBP (tối đa 5MB · tự động tối ưu dung lượng)
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileSelect}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => setCameraOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50/80 px-3 py-2 text-xs font-bold text-teal-700 transition hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300"
              >
                <Camera className="h-3.5 w-3.5" />
                Chụp ảnh Thời khóa biểu trực tiếp
              </button>
            </div>

            <div className="flex flex-col items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100/70 p-2 dark:border-slate-800 dark:bg-slate-950">
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt="Xem trước Thời khóa biểu"
                  className="max-h-44 w-full rounded-lg object-contain"
                />
              ) : (
                <p className="text-xs text-slate-400">
                  Ảnh xem trước sẽ hiển thị tại đây
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={!file || parsing}
              onClick={handleParse}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {parsing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {parsing
                ? "AI Vision đang phân tích ảnh TKB..."
                : "Trích xuất lịch học bằng AI"}
            </button>

            {usedModel && (
              <span className="rounded-full bg-violet-50 px-2.5 py-1 font-mono text-[11px] text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                Model: {usedModel}
              </span>
            )}
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
              {error}
            </div>
          )}

          {summary && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
              <strong>AI nhận diện:</strong> {summary}
            </div>
          )}

          {blocks.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Kiểm tra & chỉnh nhanh trước khi lưu ({blocks.filter((b) => b.selected).length}/{blocks.length})
                </h3>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 dark:bg-slate-800/70">
                    <tr>
                      <th className="w-8 px-2 py-2 text-center">Chọn</th>
                      <th className="px-2 py-2">Môn học / Phòng / GV</th>
                      <th className="w-28 px-2 py-2">Thứ</th>
                      <th className="w-24 px-2 py-2">Bắt đầu</th>
                      <th className="w-24 px-2 py-2">Kết thúc</th>
                      <th className="w-10 px-2 py-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {blocks.map((block) => (
                      <tr key={block.id} className="bg-white dark:bg-slate-900">
                        <td className="px-2 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={block.selected}
                            onChange={(e) =>
                              updateBlock(block.id, {
                                selected: e.target.checked,
                              })
                            }
                            className="h-4 w-4 rounded accent-blue-600"
                          />
                        </td>
                        <td className="space-y-1 px-2 py-1.5">
                          <input
                            type="text"
                            value={block.title}
                            onChange={(e) =>
                              updateBlock(block.id, { title: e.target.value })
                            }
                            className="w-full rounded-lg border border-slate-200 bg-transparent px-2 py-1 text-xs font-semibold focus:border-blue-500 focus:outline-none dark:border-slate-700"
                          />
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={block.room ?? ""}
                              onChange={(e) =>
                                updateBlock(block.id, { room: e.target.value })
                              }
                              placeholder="Phòng (VD: C302)"
                              className="w-28 rounded-md border border-slate-200 bg-slate-50/60 px-1.5 py-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-800/50"
                            />
                            <input
                              type="text"
                              value={block.lecturer ?? ""}
                              onChange={(e) =>
                                updateBlock(block.id, {
                                  lecturer: e.target.value,
                                })
                              }
                              placeholder="Giảng viên"
                              className="flex-1 rounded-md border border-slate-200 bg-slate-50/60 px-1.5 py-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-800/50"
                            />
                          </div>
                          {block.note && (
                            <p className="text-[10px] text-slate-400">
                              {block.note}
                            </p>
                          )}
                        </td>
                        <td className="px-2 py-1.5">
                          <select
                            value={block.dayOfWeek}
                            onChange={(e) =>
                              updateBlock(block.id, {
                                dayOfWeek: Number(e.target.value),
                              })
                            }
                            className="w-full rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                          >
                            {DAY_LABELS_FULL.map((label, idx) => (
                              <option key={label} value={idx}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="time"
                            value={block.startTime}
                            onChange={(e) =>
                              updateBlock(block.id, {
                                startTime: e.target.value,
                              })
                            }
                            className="w-full rounded-lg border border-slate-200 bg-transparent px-1.5 py-1 font-mono text-xs dark:border-slate-700"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="time"
                            value={block.endTime}
                            onChange={(e) =>
                              updateBlock(block.id, { endTime: e.target.value })
                            }
                            className="w-full rounded-lg border border-slate-200 bg-transparent px-1.5 py-1 font-mono text-xs dark:border-slate-700"
                          />
                        </td>
                        <td className="px-2 py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => removeBlock(block.id)}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap gap-4 pt-1 text-xs text-slate-600 dark:text-slate-300">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={replaceExistingOcr}
                    onChange={(e) => setReplaceExistingOcr(e.target.checked)}
                    className="rounded accent-blue-600"
                  />
                  Thay thế TKB OCR trước đó
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={autoSyncSubjects}
                    onChange={(e) => setAutoSyncSubjects(e.target.checked)}
                    className="rounded accent-blue-600"
                  />
                  Tự đồng bộ sang Danh sách Môn học (kèm Phòng & Giảng viên)
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={autoRescheduleConflicts}
                    onChange={(e) =>
                      setAutoRescheduleConflicts(e.target.checked)
                    }
                    className="rounded accent-blue-600"
                  />
                  Tự động dời phiên tự học nếu trùng TKB mới
                </label>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Đóng
          </button>
          <button
            type="button"
            disabled={blocks.filter((b) => b.selected).length === 0 || saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" />
            )}
            Lưu vào Thời khóa biểu
          </button>
        </div>
      </div>

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(captured) => setSelectedImageFile(captured)}
        title="Chụp ảnh Thời khóa biểu"
        subtitle="Căn thẳng khung TKB trong lưới để AI đọc chuẩn Thứ, Giờ & Phòng học"
      />
    </div>
  );
}
