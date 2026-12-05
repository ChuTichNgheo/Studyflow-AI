"use client";

import { useMemo, useState, type ChangeEvent } from "react";
import {
  Camera,
  Check,
  ClipboardPaste,
  GraduationCap,
  HeartHandshake,
  Image as ImageIcon,
  Loader2,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { CameraCaptureModal } from "@/components/media/CameraCaptureModal";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { apiFetch } from "@/lib/http/api-client";
import {
  markDuplicatePvcdRows,
  parseMeGradesText,
  parseMePvcdText,
  type ParsedMeGradeRow,
  type ParsedMePvcdRow,
} from "@/lib/lhu/me-parser";
import { DEFAULT_SEMESTERS_4_YEARS } from "@/lib/subjects/gpa";

export interface LhuSmartImportModalProps {
  open: boolean;
  onClose: () => void;
  defaultDataType?: "pvcd" | "grades";
  existingDrlTitles?: string[];
  onImported: (message: string) => Promise<void> | void;
}

export function LhuSmartImportModal({
  open,
  onClose,
  defaultDataType = "pvcd",
  existingDrlTitles = [],
  onImported,
}: LhuSmartImportModalProps) {
  const [dataType, setDataType] = useState<"pvcd" | "grades">(defaultDataType);
  const [inputMode, setInputMode] = useState<"paste" | "ocr">("paste");
  const [rawText, setRawText] = useState("");
  const [semester, setSemester] = useState<string>(DEFAULT_SEMESTERS_4_YEARS[0]);

  const [ocrFile, setOcrFile] = useState<File | null>(null);
  const [ocrPreviewUrl, setOcrPreviewUrl] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);

  const [parsing, setParsing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [pvcdRows, setPvcdRows] = useState<
    Array<ParsedMePvcdRow & { selected: boolean }>
  >([]);
  const [gradeRows, setGradeRows] = useState<
    Array<ParsedMeGradeRow & { selected: boolean }>
  >([]);

  useEscapeKey(open && !parsing && !committing, onClose);

  const existingTitleObjs = useMemo(
    () => existingDrlTitles.map((title) => ({ title })),
    [existingDrlTitles]
  );

  if (!open) return null;

  const handleParsePaste = () => {
    setError(null);
    if (!rawText.trim()) {
      setError("Hãy dán nội dung bảng copy từ ME LHU vào ô phía trên.");
      return;
    }

    if (dataType === "pvcd") {
      const parsed = markDuplicatePvcdRows(
        parseMePvcdText(rawText),
        existingTitleObjs
      );
      if (parsed.length === 0) {
        setError(
          "Chưa nhận diện được dòng hoạt động KN-PVCĐ nào. Hãy dán mỗi hoạt động trên 1 dòng (VD: Hiến máu nhân đạo | 15/10/2026 | 20)."
        );
        return;
      }
      setPvcdRows(parsed.map((r) => ({ ...r, selected: !r.isDuplicate })));
    } else {
      const parsed = parseMeGradesText(rawText, semester);
      if (parsed.length === 0) {
        setError(
          "Chưa nhận diện được dòng môn học nào. Hãy copy cả dòng bảng điểm gồm Tên môn, Tín chỉ và Điểm hệ 10 từ ME LHU."
        );
        return;
      }
      setGradeRows(parsed.map((r) => ({ ...r, selected: true })));
    }
  };

  const handlePickOcrFile = (file: File) => {
    if (!file.type.startsWith("image/")) {
      setError("Vui lòng chọn ảnh chụp màn hình PNG, JPG hoặc WEBP.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Ảnh vượt quá 5MB. Vui lòng chọn ảnh nhẹ hơn.");
      return;
    }
    setError(null);
    setOcrFile(file);
    setOcrPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
  };

  const handleRunOcr = async () => {
    if (!ocrFile) return;
    setParsing(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", ocrFile);
      fd.append("mode", dataType);
      if (dataType === "pvcd") {
        const res = await apiFetch<{
          activities: Array<{
            title: string;
            points: number;
            dateStr?: string | null;
          }>;
        }>("/api/lhu/import", { method: "POST", body: fd });
        const rawParsed: ParsedMePvcdRow[] = (res.activities ?? []).map(
          (a, idx) => ({
            id: `ocr-pvcd-${idx}-${Date.now()}`,
            title: a.title,
            points: a.points,
            dateStr: a.dateStr ?? null,
            note: a.dateStr
              ? `OCR từ ảnh ME App · Ngày ${a.dateStr}`
              : "OCR từ ảnh ME App",
            isDuplicate: false,
          })
        );
        const checked = markDuplicatePvcdRows(rawParsed, existingTitleObjs);
        if (checked.length === 0) {
          setError("AI chưa tìm thấy hoạt động KN-PVCĐ nào trong ảnh này.");
        }
        setPvcdRows(checked.map((r) => ({ ...r, selected: !r.isDuplicate })));
      } else {
        const res = await apiFetch<{
          semester?: string;
          subjects: Array<{
            code?: string | null;
            name: string;
            credits: number;
            finalScore10?: number | null;
          }>;
        }>("/api/lhu/import", { method: "POST", body: fd });
        const sem = res.semester || semester;
        const list = (res.subjects ?? []).map((s, idx) => ({
          id: `ocr-grade-${idx}-${Date.now()}`,
          code: s.code ?? null,
          name: s.name,
          credits: s.credits ?? 3,
          finalScore10:
            typeof s.finalScore10 === "number" ? s.finalScore10 : null,
          semester: sem,
          selected: true,
        }));
        if (list.length === 0) {
          setError("AI chưa tìm thấy dòng môn học/điểm nào trong ảnh này.");
        }
        setGradeRows(list);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể đọc ảnh chụp ME App."
      );
    } finally {
      setParsing(false);
    }
  };

  const selectedPvcd = pvcdRows.filter((r) => r.selected);
  const selectedGrades = gradeRows.filter((r) => r.selected);
  const canCommit =
    dataType === "pvcd" ? selectedPvcd.length > 0 : selectedGrades.length > 0;

  const handleCommit = async () => {
    if (!canCommit) return;
    setCommitting(true);
    setError(null);
    try {
      if (dataType === "pvcd") {
        const res = await apiFetch<{ message: string }>("/api/lhu/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "commit_pvcd",
            activities: selectedPvcd.map((r) => ({
              title: r.title,
              points: r.points,
              dateStr: r.dateStr,
              note: r.note,
            })),
          }),
        });
        await onImported(res.message);
      } else {
        const res = await apiFetch<{ message: string }>("/api/lhu/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "commit_grades",
            semester,
            subjects: selectedGrades.map((r) => ({
              code: r.code,
              name: r.name,
              credits: r.credits,
              finalScore10: r.finalScore10,
            })),
          }),
        });
        await onImported(res.message);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi đồng bộ dữ liệu ME LHU.");
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div
      onClick={() => {
        if (!parsing && !committing) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Đồng bộ nhanh từ ME LHU (An toàn · Không cần mật khẩu)
              </h3>
              <p className="text-[11px] text-slate-500">
                Dán trực tiếp bảng copy từ me.lhu.edu.vn (0đ AI) hoặc quét ảnh chụp màn hình Me App
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Selectors */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/50">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setDataType("pvcd");
                setError(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-bold transition ${
                dataType === "pvcd"
                  ? "bg-rose-600 text-white shadow-2xs"
                  : "bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              <HeartHandshake className="h-3.5 w-3.5" />
              Hoạt động KN-PVCĐ
            </button>
            <button
              type="button"
              onClick={() => {
                setDataType("grades");
                setError(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-bold transition ${
                dataType === "grades"
                  ? "bg-blue-600 text-white shadow-2xs"
                  : "bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              <GraduationCap className="h-3.5 w-3.5" />
              Bảng điểm học kỳ
            </button>
          </div>

          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setInputMode("paste")}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                inputMode === "paste"
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <ClipboardPaste className="h-3 w-3" />
              Dán bảng (0đ AI)
            </button>
            <button
              type="button"
              onClick={() => setInputMode("ocr")}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                inputMode === "ocr"
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Sparkles className="h-3 w-3" />
              Quét ảnh ME App
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {dataType === "grades" && (
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                Học kỳ áp dụng:
              </span>
              <select
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
              >
                {DEFAULT_SEMESTERS_4_YEARS.map((sem) => (
                  <option key={sem} value={sem}>
                    {sem}
                  </option>
                ))}
              </select>
            </div>
          )}

          {inputMode === "paste" ? (
            <div className="space-y-2">
              <label className="block font-semibold text-slate-700 dark:text-slate-200">
                {dataType === "pvcd"
                  ? "Bước 1: Bôi đen & Copy bảng hoạt động KN-PVCĐ trên me.lhu.edu.vn rồi dán (Ctrl+V) vào đây:"
                  : "Bước 1: Bôi đen & Copy bảng điểm trên me.lhu.edu.vn rồi dán (Ctrl+V) vào đây:"}
              </label>
              <textarea
                rows={5}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={
                  dataType === "pvcd"
                    ? "VD:\n1\tHiến máu nhân đạo đợt 1 LHU\t15/10/2026\t20\n2\tHội thảo kỹ năng viết CV CNTT\t20/11/2026\t10"
                    : "VD:\n1\tIT101\tNhập môn ngành CNTT\t3\t8.5\n2\tMA202\tToán rời rạc\t3\t7.8"
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 font-mono text-xs focus:border-teal-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={handleParsePaste}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-700"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                Phân tích bảng ngay (Miễn phí)
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <label className="flex flex-1 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 text-center hover:border-teal-400 dark:border-slate-700 dark:bg-slate-800/40">
                    <ImageIcon className="mb-1.5 h-6 w-6 text-teal-600" />
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {ocrFile
                        ? ocrFile.name
                        : dataType === "pvcd"
                        ? "Chọn ảnh chụp màn hình Điểm KN-PVCĐ"
                        : "Chọn ảnh chụp màn hình Bảng điểm ME App"}
                    </span>
                    <span className="mt-0.5 text-[10px] text-slate-400">
                      PNG, JPG, WEBP tối đa 5MB
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e: ChangeEvent<HTMLInputElement>) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f) handlePickOcrFile(f);
                      }}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setCameraOpen(true)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-bold text-teal-700 hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-300"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Chụp trực tiếp màn hình ME
                  </button>
                </div>

                <div className="flex items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100/70 p-2 dark:border-slate-800 dark:bg-slate-950">
                  {ocrPreviewUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={ocrPreviewUrl}
                      alt="Ảnh ME App"
                      className="max-h-40 w-full rounded-lg object-contain"
                    />
                  ) : (
                    <span className="text-[11px] text-slate-400">
                      Xem trước ảnh chụp ME App
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                disabled={!ocrFile || parsing}
                onClick={() => void handleRunOcr()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-40"
              >
                {parsing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {parsing ? "AI đang bóc tách ảnh ME App..." : "Bóc tách bằng AI Vision"}
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* Preview Table: KN-PVCĐ */}
          {dataType === "pvcd" && pvcdRows.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-slate-700 dark:text-slate-200">
                  Xem trước hoạt động KN-PVCĐ ({selectedPvcd.length}/{pvcdRows.length} mục chọn lưu)
                </h4>
                <span className="font-mono text-[11px] font-bold text-rose-600">
                  +{selectedPvcd.reduce((s, r) => s + r.points, 0)} KN-PVCĐ
                </span>
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] text-slate-500 dark:bg-slate-800/70">
                    <tr>
                      <th className="w-8 px-2 py-2 text-center">Lưu</th>
                      <th className="px-2 py-2">Tên hoạt động</th>
                      <th className="w-24 px-2 py-2">Ngày</th>
                      <th className="w-20 px-2 py-2 text-right">Điểm</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {pvcdRows.map((row) => (
                      <tr
                        key={row.id}
                        className={
                          row.isDuplicate
                            ? "bg-amber-50/50 dark:bg-amber-950/20"
                            : "bg-white dark:bg-slate-900"
                        }
                      >
                        <td className="px-2 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) =>
                              setPvcdRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? { ...r, selected: e.target.checked }
                                    : r
                                )
                              )
                            }
                            className="h-3.5 w-3.5 rounded accent-teal-600"
                          />
                        </td>
                        <td className="px-2 py-2 font-medium text-slate-800 dark:text-slate-100">
                          {row.title}
                          {row.isDuplicate && (
                            <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                              Đã có trong kho
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2 font-mono text-[11px] text-slate-500">
                          {row.dateStr ?? "—"}
                        </td>
                        <td className="px-2 py-2 text-right font-mono font-bold text-rose-600">
                          +{row.points}đ
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Preview Table: Bảng điểm */}
          {dataType === "grades" && gradeRows.length > 0 && (
            <div className="space-y-2">
              <h4 className="font-bold text-slate-700 dark:text-slate-200">
                Xem trước Bảng điểm ({selectedGrades.length}/{gradeRows.length} môn chọn lưu)
              </h4>
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] text-slate-500 dark:bg-slate-800/70">
                    <tr>
                      <th className="w-8 px-2 py-2 text-center">Lưu</th>
                      <th className="px-2 py-2">Môn học</th>
                      <th className="w-16 px-2 py-2 text-center">TC</th>
                      <th className="w-20 px-2 py-2 text-right">Điểm 10</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {gradeRows.map((row) => (
                      <tr key={row.id} className="bg-white dark:bg-slate-900">
                        <td className="px-2 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) =>
                              setGradeRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? { ...r, selected: e.target.checked }
                                    : r
                                )
                              )
                            }
                            className="h-3.5 w-3.5 rounded accent-blue-600"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            {row.name}
                          </span>
                          {row.code && (
                            <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                              ({row.code})
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2 text-center font-mono">
                          {row.credits}
                        </td>
                        <td className="px-2 py-2 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                          {row.finalScore10 !== null ? row.finalScore10.toFixed(1) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Đóng
          </button>
          <button
            type="button"
            disabled={!canCommit || committing}
            onClick={() => void handleCommit()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-40"
          >
            {committing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            Đồng bộ vào StudyFlow AI
          </button>
        </div>
      </div>

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => handlePickOcrFile(file)}
        title="Chụp màn hình ME LHU"
      />
    </div>
  );
}
