"use client";

import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import {
  AlertTriangle,
  Award,
  BellRing,
  CalendarClock,
  Camera,
  CheckCircle2,
  HeartHandshake,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import { LhuSmartImportModal } from "@/components/lhu/LhuSmartImportModal";
import { CameraCaptureModal } from "@/components/media/CameraCaptureModal";
import { usePersona } from "@/components/persona/PersonaProvider";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import {
  DEFAULT_LHU_DRL_SELF_ASSESSMENT,
  LHU_DRL_RUBRIC,
  LHU_PVCD_PRESETS,
  type LhuDrlSelfAssessmentConfig,
  type LhuSection3OptionKey,
} from "@/config/lhu-rules";
import { apiFetch } from "@/lib/http/api-client";
import { getVNDateString, toVNDateParts } from "@/lib/scheduler/timezone";
import { extractCommunityServicePointsFromItems } from "@/lib/graduation/readiness";
import { computeDrlSummary } from "@/lib/subjects/drl";
import { isCampusOrDrlEventTitle } from "@/lib/push/event-prep";
import type { LightboxPhotoPayload } from "@/components/subjects/SubjectsWorkspace";
import type {
  FixedBlockDTO,
  GraduationMilestoneDTO,
  SubjectDTO,
  SubjectItemDTO,
} from "@/types/studyflow";

interface ActivitiesWorkspaceProps {
  drlSubject: SubjectDTO | null;
  fixedBlocks: FixedBlockDTO[];
  pvcdMilestone?: GraduationMilestoneDTO | null;
  onOpenRoadmap?: () => void;
  onRefreshSubjects: () => Promise<void>;
  onAddItemOptimistic?: (
    subjectId: string,
    item: SubjectItemDTO,
    fallbackSubject?: SubjectDTO
  ) => void;
  onPatchItemLocal?: (
    subjectId: string,
    itemId: string,
    patch: Partial<SubjectItemDTO>
  ) => void;
  onDeleteItemOptimistic?: (subjectId: string, itemId: string) => Promise<void>;
  onAskAiPrompt: (prompt: string) => void;
  onOpenLightbox: (payload: LightboxPhotoPayload) => void;
  onNotifyToast: (msg: string) => void;
}

export function ActivitiesWorkspace({
  drlSubject,
  fixedBlocks,
  pvcdMilestone,
  onOpenRoadmap,
  onRefreshSubjects,
  onAddItemOptimistic,
  onPatchItemLocal,
  onDeleteItemOptimistic,
  onAskAiPrompt,
  onOpenLightbox,
  onNotifyToast,
}: ActivitiesWorkspaceProps) {
  const persona = usePersona();
  const [todayVN, setTodayVN] = useState<string>("");
  const [filterMode, setFilterMode] = useState<"all" | "with_photo" | "missing_photo">("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Modal Thêm / Sửa hoạt động & Minh chứng ĐRL
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SubjectItemDTO | null>(null);
  const [actTitle, setActTitle] = useState("");
  const [actPoints, setActPoints] = useState("10");
  const [actNote, setActNote] = useState("");
  const [actFile, setActFile] = useState<File | null>(null);
  const [actPreviewUrl, setActPreviewUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [lhuImportOpen, setLhuImportOpen] = useState(false);

  // Cấu hình Phiếu Đánh giá Rèn luyện LHU (Mục I & Mục III)
  const [selfAssessment, setSelfAssessment] =
    useState<LhuDrlSelfAssessmentConfig>(DEFAULT_LHU_DRL_SELF_ASSESSMENT);
  const [savingConfig, setSavingConfig] = useState(false);

  // Confirm Dialog & per-item deleting guard
  const [pendingDeleteItem, setPendingDeleteItem] =
    useState<SubjectItemDTO | null>(null);
  const [deletingIds, setDeletingIds] = useState<Set<string>>(() => new Set());

  useEscapeKey(modalOpen && !saving, () => setModalOpen(false));

  const parseDrlNumericInput = (raw: string | null | undefined): string => {
    if (!raw) return "10";
    const m = raw.match(/\d+(?:[.,]\d+)?/);
    return m ? m[0].replace(",", ".") : "10";
  };

  const formatScoreValueForSave = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (persona.modules.showDrlScore) {
      const num = Number(trimmed.replace(",", "."));
      if (Number.isFinite(num) && num >= 0) {
        return `+${num} KN-PVCĐ`;
      }
    }
    return trimmed;
  };

  useEffect(() => {
    setTodayVN(getVNDateString(Date.now()));
  }, []);

  useEffect(() => {
    if (!persona.modules.showDrlScore) return;
    let active = true;
    apiFetch<{
      bySemester?: Record<string, LhuDrlSelfAssessmentConfig>;
    }>("/api/lhu/drl-config")
      .then((res) => {
        if (!active) return;
        const cfg = res.bySemester?.default;
        if (cfg) setSelfAssessment(cfg);
      })
      .catch(() => {
        // Keep default LHU config silently
      });
    return () => {
      active = false;
    };
  }, [persona.modules.showDrlScore]);

  const persistSelfAssessment = async (next: LhuDrlSelfAssessmentConfig) => {
    setSelfAssessment(next);
    setSavingConfig(true);
    try {
      await apiFetch("/api/lhu/drl-config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          semester: "default",
          ...next,
        }),
      });
    } catch (err) {
      onNotifyToast(
        err instanceof Error
          ? err.message
          : "Không thể lưu cấu hình Phiếu ĐRL LHU."
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const items: SubjectItemDTO[] = useMemo(
    () => drlSubject?.items ?? [],
    [drlSubject]
  );

  const drlSummary = useMemo(
    () =>
      computeDrlSummary(
        items.map((i) => ({
          id: i.id,
          title: i.title,
          category: i.category,
          scoreValue: i.scoreValue,
          aiSummary: i.aiSummary,
          note: i.note,
          tags: i.tags,
          imagePath: i.imagePath,
          capturedAt: i.capturedAt,
        })),
        { selfAssessment }
      ),
    [items, selfAssessment]
  );

  const pvcdDisplay = useMemo(() => {
    const vaultPts = extractCommunityServicePointsFromItems(
      items.map((i) => ({
        title: i.title,
        scoreValue: i.scoreValue,
        aiSummary: i.aiSummary,
        note: i.note,
      }))
    );
    const current = Math.max(pvcdMilestone?.currentValue ?? 0, vaultPts);
    const target = pvcdMilestone?.targetValue ?? 100;
    const unit = pvcdMilestone?.unit ?? "điểm PVCĐ";
    return { current, target, unit };
  }, [items, pvcdMilestone]);

  // Các sự kiện 1 lần sắp tới trên lịch (hội thảo, CLB, sự kiện trường...)
  const upcomingEvents = useMemo(() => {
    return fixedBlocks
      .filter((b) => {
        if (b.isRecurring || !b.specificDate) return false;
        if (todayVN && b.specificDate < todayVN) return false;
        return true;
      })
      .sort((a, b) => {
        const da = `${a.specificDate ?? ""} ${a.startTime}`;
        const db = `${b.specificDate ?? ""} ${b.startTime}`;
        return da.localeCompare(db);
      });
  }, [fixedBlocks, todayVN]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items
      .filter((item) => {
        if (filterMode === "with_photo" && !item.imagePath) return false;
        if (filterMode === "missing_photo" && item.imagePath) return false;
        if (!q) return true;
        const text = `${item.title} ${item.aiSummary ?? ""} ${item.note ?? ""} ${item.scoreValue ?? ""}`.toLowerCase();
        return text.includes(q);
      })
      .sort((a, b) => b.capturedAt - a.capturedAt);
  }, [items, filterMode, searchQuery]);

  const openAddModal = (prefill?: { title?: string; points?: string; note?: string }) => {
    setEditingItem(null);
    setActTitle(prefill?.title ?? "");
    setActPoints(
      persona.modules.showDrlScore
        ? parseDrlNumericInput(prefill?.points ?? persona.activities.defaultPointsValue)
        : prefill?.points ?? persona.activities.defaultPointsValue
    );
    setActNote(prefill?.note ?? "");
    setActFile(null);
    setActPreviewUrl(null);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (item: SubjectItemDTO) => {
    setEditingItem(item);
    setActTitle(item.title);
    setActPoints(
      persona.modules.showDrlScore
        ? parseDrlNumericInput(item.scoreValue)
        : item.scoreValue ?? ""
    );
    setActNote(item.note ?? item.aiSummary ?? "");
    setActFile(null);
    setActPreviewUrl(item.imagePath ?? null);
    setFormError(null);
    setModalOpen(true);
  };

  const handlePickFile = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) {
      onNotifyToast("Ảnh quá lớn (tối đa 5MB). Vui lòng chọn ảnh nhẹ hơn.");
      return;
    }
    setActFile(f);
    setActPreviewUrl(URL.createObjectURL(f));
  };

  const ensureDrlSubject = async (): Promise<{
    id: string;
    createdSubject?: SubjectDTO;
  }> => {
    if (drlSubject?.id) return { id: drlSubject.id };
    const data = await apiFetch<{
      subject?: {
        id?: string;
        name?: string;
        color?: string;
        semester?: string;
        notes?: string | null;
        createdAt?: number | string;
      };
    }>("/api/subjects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create",
        name: "Hoạt động & Điểm rèn luyện",
        notes: "Kho lưu trữ minh chứng hoạt động ngoại khóa, hội thảo, CLB và Điểm Rèn Luyện suốt 4 năm đại học.",
      }),
      fallbackErrorMessage: "Không thể khởi tạo kho Hoạt động.",
    });
    if (!data.subject?.id) {
      throw new Error("Không thể khởi tạo kho Hoạt động.");
    }
    const createdSubject: SubjectDTO = {
      id: String(data.subject.id),
      name: data.subject.name || "Hoạt động & Điểm rèn luyện",
      code: null,
      lecturer: null,
      room: null,
      credits: 3,
      semester: data.subject.semester || "HK1 2026-2027",
      status: "active",
      finalScore10: null,
      categoryGroup: "major",
      color: data.subject.color || "#7c3aed",
      notes: data.subject.notes ?? null,
      isPublic: false,
      createdAt:
        typeof data.subject.createdAt === "number"
          ? data.subject.createdAt
          : Date.now(),
      counts: { total: 0, bonusPoints: 0, photos: 0 },
      items: [],
    };
    return { id: createdSubject.id, createdSubject };
  };

  const handleSaveActivity = async (e: FormEvent) => {
    e.preventDefault();
    if (!actFile && !actTitle.trim()) {
      setFormError("Vui lòng nhập tên sự kiện/hoạt động hoặc chọn ảnh minh chứng.");
      return;
    }
    setFormError(null);
    const formattedScore = formatScoreValueForSave(actPoints);
    setSaving(true);
    try {
      if (editingItem && !actFile) {
        const res = await apiFetch<{ item?: SubjectItemDTO }>(
          `/api/subjects/items/${editingItem.id}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: actTitle.trim(),
              scoreValue: formattedScore,
              note: actNote.trim() || null,
            }),
            fallbackErrorMessage: "Không thể cập nhật hoạt động.",
          }
        );
        if (onPatchItemLocal && drlSubject?.id) {
          onPatchItemLocal(drlSubject.id, editingItem.id, {
            title: res.item?.title ?? actTitle.trim(),
            scoreValue: res.item?.scoreValue ?? formattedScore,
            note: res.item?.note ?? (actNote.trim() || null),
            aiSummary: res.item?.aiSummary ?? (actNote.trim() || actTitle.trim()),
          });
        } else {
          await onRefreshSubjects();
        }
        setModalOpen(false);
        setEditingItem(null);
        onNotifyToast("Đã cập nhật hoạt động thành công!");
        return;
      }

      const { id: subjectId, createdSubject } = await ensureDrlSubject();

      let savedItem: SubjectItemDTO | null = null;
      if (actFile) {
        const fd = new FormData();
        fd.append("file", actFile);
        fd.append("subjectId", subjectId);
        fd.append("category", "bonus_point");
        if (actTitle.trim()) fd.append("title", actTitle.trim());
        if (formattedScore) fd.append("scoreValue", formattedScore);
        if (actNote.trim()) fd.append("note", actNote.trim());
        const res = await apiFetch<{ item?: SubjectItemDTO }>(
          "/api/subjects/items",
          { method: "POST", body: fd }
        );
        savedItem = res.item ?? null;
      } else {
        const res = await apiFetch<{ item?: SubjectItemDTO }>(
          "/api/subjects/items",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              subjectId,
              category: "bonus_point",
              title: actTitle.trim(),
              scoreValue: formattedScore,
              note: actNote.trim() || null,
              tags: ["drl", "hoat-dong"],
            }),
          }
        );
        savedItem = res.item ?? null;
      }

      if (savedItem && onAddItemOptimistic) {
        onAddItemOptimistic(subjectId, savedItem, createdSubject);
      } else {
        await onRefreshSubjects();
      }
      setModalOpen(false);
      setEditingItem(null);
      onNotifyToast(persona.activities.savedToast);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Lỗi khi lưu hoạt động.";
      setFormError(msg);
      onNotifyToast(msg);
    } finally {
      setSaving(false);
    }
  };

  const confirmDeleteItem = async () => {
    const item = pendingDeleteItem;
    if (!item || deletingIds.has(item.id)) return;
    setPendingDeleteItem(null);
    setDeletingIds((prev) => new Set(prev).add(item.id));
    try {
      if (onDeleteItemOptimistic && drlSubject?.id) {
        await onDeleteItemOptimistic(drlSubject.id, item.id);
      } else {
        await apiFetch(`/api/subjects/items/${item.id}`, {
          method: "DELETE",
        });
        await onRefreshSubjects();
        onNotifyToast(`Đã xóa hoạt động "${item.title}".`);
      }
    } catch (err) {
      onNotifyToast(
        err instanceof Error ? err.message : "Không thể xóa hoạt động."
      );
    } finally {
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }
  };

  return (
    <div className="flex h-full flex-col bg-slate-50/70 dark:bg-slate-950">
      {/* Clean Header */}
      <div className="border-b border-slate-200 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
              <Trophy className="h-4.5 w-4.5 text-amber-500" />
              {persona.activities.sectionTitle}
            </h2>
            <p className="text-[11px] text-slate-500">
              {persona.activities.sectionSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {persona.modules.showDrlScore && (
              <button
                type="button"
                onClick={() => setLhuImportOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-700 hover:bg-teal-100 dark:border-teal-900 dark:bg-teal-950/60 dark:text-teal-300"
              >
                <HeartHandshake className="h-3.5 w-3.5" />
                Đồng bộ ME LHU
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onAskAiPrompt(
                  "Cuối tuần này có sự kiện/hội thảo 14:00–17:00, mình đi có bị trễ deadline mục tiêu nào không?"
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-100 dark:border-violet-900 dark:bg-violet-950/60 dark:text-violet-300"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Hỏi AI thử đi sự kiện
            </button>
            <button
              type="button"
              onClick={() => openAddModal()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-violet-600 dark:hover:bg-violet-700"
            >
              <Plus className="h-3.5 w-3.5" />
              {persona.activities.addButtonLabel}
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-5 overflow-y-auto p-5">
        {/* 1. Hero ĐRL Tracker Card (enabled declaratively via persona.modules.showDrlScore) */}
        {persona.modules.showDrlScore && (
        <section className="rounded-2xl border border-violet-200/80 bg-white p-4 shadow-2xs dark:border-violet-900/60 dark:bg-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">
                  {drlSummary.totalScore}
                  <span className="text-sm font-semibold text-slate-400">/100</span>
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-extrabold text-violet-800 dark:bg-violet-950/70 dark:text-violet-200">
                  <Award className="h-3.5 w-3.5" />
                  Xếp loại {drlSummary.rank}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {drlSummary.transparencyNote}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 dark:border-emerald-900 dark:bg-emerald-950/40">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                  Mục tiêu Tốt (80)
                </p>
                <p className="font-mono font-bold text-emerald-800 dark:text-emerald-200">
                  {drlSummary.pointsToGood === 0
                    ? "✓ Đã đạt"
                    : `Cần +${drlSummary.pointsToGood}đ`}
                </p>
              </div>
              <div className="rounded-xl border border-violet-200 bg-violet-50/70 px-3 py-1.5 dark:border-violet-900 dark:bg-violet-950/40">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-violet-700 dark:text-violet-300">
                  Xuất sắc (90)
                </p>
                <p className="font-mono font-bold text-violet-800 dark:text-violet-200">
                  {drlSummary.pointsToExcellent === 0
                    ? "🏆 Đã đạt"
                    : `Cần +${drlSummary.pointsToExcellent}đ`}
                </p>
              </div>
              {persona.modules.showPvcdProgress && (
              <button
                type="button"
                onClick={onOpenRoadmap}
                className="rounded-xl border border-rose-200 bg-rose-50/80 px-3 py-1.5 text-left transition hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40"
                title="Bấm để mở tab Lộ trình & cập nhật điểm Phục vụ Cộng đồng"
              >
                <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-rose-700 dark:text-rose-300">
                  <HeartHandshake className="h-3 w-3" />
                  Phục vụ CĐ
                </p>
                <p className="font-mono font-bold text-rose-800 dark:text-rose-200">
                  {pvcdDisplay.current}/{pvcdDisplay.target}đ
                </p>
              </button>
              )}
            </div>
          </div>

          {/* Progress Bar with TRUE proportional LHU 6-tier markers (35 / 50 / 65 / 80 / 90) */}
          <div className="mt-3.5">
            <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-600 via-indigo-500 to-emerald-500 transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, drlSummary.totalScore))}%` }}
              />
              {[35, 50, 65, 80, 90].map((mark) => (
                <span
                  key={mark}
                  aria-hidden="true"
                  className={`pointer-events-none absolute top-0 bottom-0 ${
                    mark === 80
                      ? "w-[1.5px] bg-emerald-500/90"
                      : mark === 90
                      ? "w-[1.5px] bg-violet-500/90"
                      : "w-px bg-slate-400/65 dark:bg-slate-500/75"
                  }`}
                  style={{ left: `${mark}%` }}
                />
              ))}
            </div>
            <div className="relative mt-1.5 h-4 font-mono text-[10px] text-slate-400">
              <span className="absolute left-0">0</span>
              <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: "35%" }} title="Từ 35: Loại Yếu (<35: Kém)">
                35
              </span>
              <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: "50%" }} title="Từ 50: Trung bình">
                50
              </span>
              <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: "65%" }} title="Từ 65: Khá">
                <span className="hidden sm:inline">Khá </span>65
              </span>
              <span
                className="absolute -translate-x-1/2 whitespace-nowrap font-semibold text-emerald-600 dark:text-emerald-400"
                style={{ left: "80%" }}
                title="Mốc Tốt 80"
              >
                <span className="hidden sm:inline">Tốt </span>80
              </span>
              <span
                className="absolute -translate-x-1/2 whitespace-nowrap font-semibold text-violet-600 dark:text-violet-400"
                style={{ left: "90%" }}
                title="Mốc Xuất sắc 90"
              >
                <span className="hidden sm:inline">XS </span>90
              </span>
              <span className="absolute right-0">100</span>
            </div>
          </div>

          {/* Phiếu Đánh giá Kết quả Rèn luyện LHU — 3 Mục tương tác */}
          <div className="mt-3.5 grid gap-2.5 border-t border-slate-100 pt-3 text-xs md:grid-cols-3 dark:border-slate-800">
            {/* Mục I (0-40đ) */}
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  Mục I · Chấp hành
                </span>
                <span className="font-mono text-xs font-extrabold text-slate-900 dark:text-white">
                  {drlSummary.section1Score}/40đ
                </span>
              </div>
              <div className="mt-2 space-y-1.5 text-[11px]">
                <label className="flex cursor-pointer items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      disabled={savingConfig}
                      checked={selfAssessment.noLawViolation}
                      onChange={(e) =>
                        void persistSelfAssessment({
                          ...selfAssessment,
                          noLawViolation: e.target.checked,
                        })
                      }
                      className="h-3.5 w-3.5 rounded accent-teal-600"
                    />
                    Không vi phạm pháp luật
                  </span>
                  <span className="font-mono text-[10px] font-bold text-emerald-600">
                    +20đ
                  </span>
                </label>
                <label className="flex cursor-pointer items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      disabled={savingConfig}
                      checked={selfAssessment.noSchoolViolation}
                      onChange={(e) =>
                        void persistSelfAssessment({
                          ...selfAssessment,
                          noSchoolViolation: e.target.checked,
                        })
                      }
                      className="h-3.5 w-3.5 rounded accent-teal-600"
                    />
                    Không vi phạm quy định trường
                  </span>
                  <span className="font-mono text-[10px] font-bold text-emerald-600">
                    +20đ
                  </span>
                </label>
              </div>
            </div>

            {/* Mục II (0-40đ, thưởng vượt trần +5đ = 45đ) */}
            <div className="rounded-xl border border-rose-200/80 bg-rose-50/40 p-3 dark:border-rose-900/50 dark:bg-rose-950/20">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-bold text-rose-800 dark:text-rose-200">
                  Mục II · KN-PVCĐ
                </span>
                <span className="font-mono text-xs font-extrabold text-rose-700 dark:text-rose-300">
                  {drlSummary.section2Score}/40đ
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                Tổng minh chứng:{" "}
                <strong className="font-mono text-slate-900 dark:text-white">
                  {drlSummary.section2RawPvcd}đ
                </strong>
                {drlSummary.section2OverflowBonus > 0 && (
                  <span className="ml-1 inline-flex rounded-full bg-emerald-100 px-1.5 py-0.2 font-mono text-[10px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                    +{drlSummary.section2OverflowBonus}đ vượt trần
                  </span>
                )}
              </p>
              <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                Tham dự/ngồi nghe <strong>+10đ</strong> · Hiến máu/khám SK{" "}
                <strong>+20đ</strong> (tối đa 45đ Mục II)
              </p>
            </div>

            {/* Mục III (0-20đ, chọn 1/4) */}
            <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3 dark:border-indigo-900/50 dark:bg-indigo-950/20">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-bold text-indigo-800 dark:text-indigo-200">
                  Mục III · BCS / Đoàn-Hội / Khen thưởng
                </span>
                <span className="font-mono text-xs font-extrabold text-indigo-700 dark:text-indigo-300">
                  {drlSummary.section3Score}/20đ
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <select
                  aria-label="Chọn nhóm Mục III Phiếu ĐRL LHU"
                  disabled={savingConfig}
                  value={selfAssessment.section3Option}
                  onChange={(e) => {
                    const key = e.target.value as LhuSection3OptionKey;
                    const opt = LHU_DRL_RUBRIC.section3.options.find(
                      (o) => o.key === key
                    );
                    void persistSelfAssessment({
                      ...selfAssessment,
                      section3Option: key,
                      section3Points:
                        key === "none"
                          ? 0
                          : selfAssessment.section3Points > 0
                          ? selfAssessment.section3Points
                          : opt?.defaultPoints ?? 20,
                    });
                  }}
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
                >
                  {LHU_DRL_RUBRIC.section3.options.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.shortLabel}
                    </option>
                  ))}
                </select>
                {selfAssessment.section3Option !== "none" && (
                  <input
                    type="number"
                    min={0}
                    max={20}
                    step={1}
                    disabled={savingConfig}
                    aria-label="Số điểm Mục III"
                    value={selfAssessment.section3Points}
                    onChange={(e) => {
                      const val = Math.max(
                        0,
                        Math.min(20, Number(e.target.value) || 0)
                      );
                      void persistSelfAssessment({
                        ...selfAssessment,
                        section3Points: val,
                      });
                    }}
                    className="w-14 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] font-bold dark:border-slate-700 dark:bg-slate-900"
                  />
                )}
              </div>
            </div>
          </div>

          {/* Proof warning */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                {drlSummary.verifiedProofCount}/{drlSummary.activitiesCount} hoạt động có ảnh minh chứng
              </span>
              {drlSummary.missingProofCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                  <AlertTriangle className="h-3 w-3" />
                  {drlSummary.missingProofCount} hoạt động chưa có ảnh check-in
                </span>
              )}
            </div>
            <span className="text-[11px] text-slate-400">
              Mẹo: Dán ảnh Poster hoặc ảnh check-in (
              <kbd className="rounded border border-slate-200 bg-slate-100 px-1 py-0.2 font-mono text-[10px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                Ctrl+V
              </kbd>
              ) vào Chat AI để tự động lưu &amp; tính ĐRL!
            </span>
          </div>
        </section>
        )}

        {/* 2. Upcoming Events (Synced from Lịch / Poster OCR) */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              <CalendarClock className="h-3.5 w-3.5 text-violet-600" />
              {persona.activities.upcomingSectionTitle} ({upcomingEvents.length})
            </h3>
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
              <BellRing className="h-3 w-3 text-emerald-500" />
              Tự động nhắc trước 30 phút
            </span>
          </div>

          {upcomingEvents.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white/70 px-4 py-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/40">
              Chưa có sự kiện trường nào sắp diễn ra. Dán ảnh Poster hội thảo/CLB vào ô Chat AI để tự bóc giờ & mô phỏng trùng lịch!
            </div>
          ) : (
            <div className="grid gap-2.5 md:grid-cols-2">
              {upcomingEvents.map((ev) => {
                const isDrl = isCampusOrDrlEventTitle(ev.title);
                return (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isDrl
                              ? "bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-200"
                              : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                          }`}
                        >
                          {isDrl ? "Sự kiện ĐRL" : "Lịch 1 lần"}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          {ev.specificDate} · {ev.startTime}–{ev.endTime}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-sm font-bold text-slate-900 dark:text-white">
                        {ev.title}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        openAddModal({
                          title: ev.title,
                          points: "+10 KN-PVCĐ",
                          note: `Tham gia ngày ${ev.specificDate} (${ev.startTime}–${ev.endTime})`,
                        })
                      }
                      className="shrink-0 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
                    >
                      Lưu minh chứng
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 3. Recorded Activities & Check-in Proof Vault */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setFilterMode("all")}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  filterMode === "all"
                    ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                    : "text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                Tất cả ({items.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode("with_photo")}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  filterMode === "with_photo"
                    ? "bg-emerald-600 text-white"
                    : "text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                Có ảnh check-in ({drlSummary.verifiedProofCount})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode("missing_photo")}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  filterMode === "missing_photo"
                    ? "bg-amber-600 text-white"
                    : "text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                Thiếu ảnh ({drlSummary.missingProofCount})
              </button>
            </div>

            <div className="relative w-52">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm hoạt động, hội thảo..."
                className="w-full rounded-lg border border-slate-200 bg-white py-1 pl-8 pr-2.5 text-xs focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-white/80 px-6 py-10 text-center dark:border-slate-800 dark:bg-slate-900/50">
              <Trophy className="mb-2 h-8 w-8 text-slate-300 dark:text-slate-700" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                Chưa có minh chứng hoạt động nào
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-500">
                Gửi ảnh check-in hội thảo, giấy chứng nhận tình nguyện hoặc ảnh Poster vào ô Chat AI — hệ thống tự lưu vào đây để cuối kỳ đối chiếu Điểm Rèn Luyện trong 1 giây!
              </p>
              <button
                type="button"
                onClick={() => openAddModal()}
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-violet-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm hoạt động đầu tiên
              </button>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {filteredItems.map((item) => {
                const dateParts = toVNDateParts(item.capturedAt);
                return (
                  <article
                    key={item.id}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs transition hover:border-violet-300 dark:border-slate-800 dark:bg-slate-900"
                  >
                    {item.imagePath && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenLightbox({
                            imagePath: item.imagePath!,
                            title: item.title,
                            subjectName: "Hoạt động & Điểm rèn luyện",
                            subjectColor: "#7c3aed",
                            scoreValue: item.scoreValue,
                            aiSummary: item.aiSummary,
                            capturedAt: item.capturedAt,
                          })
                        }
                        className="relative h-40 w-full overflow-hidden bg-slate-100 dark:bg-slate-950"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.imagePath}
                          alt={item.title}
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-slate-900/75 px-2 py-1 text-[10px] font-semibold text-white backdrop-blur-xs">
                          <Maximize2 className="h-3 w-3" />
                          Phóng to
                        </span>
                      </button>
                    )}

                    <div className="flex flex-1 flex-col p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {item.scoreValue && (
                            <span className="rounded-full bg-amber-500 px-2 py-0.5 font-mono text-[10px] font-extrabold text-white">
                              {item.scoreValue}
                            </span>
                          )}
                          {!item.imagePath && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              <Camera className="h-2.5 w-2.5" />
                              Thiếu ảnh check-in
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            title="Chỉnh sửa hoạt động"
                            aria-label={`Chỉnh sửa hoạt động ${item.title}`}
                            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={deletingIds.has(item.id)}
                            onClick={() => setPendingDeleteItem(item)}
                            title="Xóa hoạt động này"
                            aria-label={`Xóa hoạt động ${item.title}`}
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {deletingIds.has(item.id) ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-rose-500" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      <h4 className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">
                        {item.title}
                      </h4>

                      {(item.aiSummary || item.note) && (
                        <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                          {item.aiSummary || item.note}
                        </p>
                      )}

                      <div className="mt-auto flex items-center justify-between pt-2.5 text-[10px] text-slate-400">
                        <span className="font-mono">
                          Lưu ngày {dateParts.dateStr}
                        </span>
                        {!item.imagePath && (
                          <button
                            type="button"
                            onClick={() =>
                              openAddModal({
                                title: item.title,
                                points: item.scoreValue ?? "+5 ĐRL",
                                note: item.note ?? "",
                              })
                            }
                            className="font-semibold text-violet-600 hover:underline dark:text-violet-400"
                          >
                            + Tải ảnh check-in
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Modal Thêm / Sửa Hoạt động & Minh chứng ĐRL */}
      {modalOpen && (
        <div
          onClick={() => {
            if (!saving) setModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={handleSaveActivity}
            onClick={(e) => e.stopPropagation()}
            noValidate
            className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h3 className="text-sm font-bold">
                {editingItem
                  ? "Chỉnh sửa Hoạt động & Minh chứng"
                  : "Lưu Hoạt động & Minh chứng"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Đóng hộp thoại hoạt động"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 p-5 text-xs">
              {formError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
                  {formError}
                </div>
              )}

              <label className="block space-y-1">
                <span className="font-semibold">Tên sự kiện / Hoạt động *</span>
                <input
                  type="text"
                  required={!actFile}
                  value={actTitle}
                  onChange={(e) => {
                    setActTitle(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="VD: Hội thảo AI Ứng dụng / Hiến máu tình nguyện"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
              </label>

              {persona.modules.showDrlScore && (
                <div className="space-y-1">
                  <span className="block font-semibold text-slate-600 dark:text-slate-300">
                    Mức điểm KN-PVCĐ nhanh (Chuẩn LHU)
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {LHU_PVCD_PRESETS.map((preset) => {
                      const active = actPoints === String(preset.points);
                      return (
                        <button
                          key={preset.tier}
                          type="button"
                          onClick={() => setActPoints(String(preset.points))}
                          className={`rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-bold transition ${
                            active
                              ? "border-rose-500 bg-rose-50 text-rose-700 dark:border-rose-500 dark:bg-rose-950/60 dark:text-rose-200"
                              : "border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300"
                          }`}
                        >
                          {preset.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="font-semibold">
                    {persona.modules.showDrlScore
                      ? "Điểm KN-PVCĐ (Mục II)"
                      : persona.activities.pointsFieldLabel}
                  </span>
                  {persona.modules.showDrlScore ? (
                    <div className="flex items-center rounded-xl border border-slate-200 bg-white px-2.5 dark:border-slate-700 dark:bg-slate-950">
                      <span className="font-mono text-xs font-bold text-slate-400">+</span>
                      <input
                        type="number"
                        min={0}
                        max={45}
                        step={1}
                        aria-label="Số điểm KN-PVCĐ cộng thêm"
                        value={actPoints}
                        onChange={(e) => setActPoints(e.target.value)}
                        className="w-full bg-transparent px-1.5 py-2 font-mono text-xs focus:outline-none"
                      />
                      <span className="shrink-0 font-mono text-[10px] font-semibold text-slate-400">
                        KN-PVCĐ
                      </span>
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={actPoints}
                      onChange={(e) => setActPoints(e.target.value)}
                      placeholder={persona.activities.defaultPointsValue}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  )}
                </label>

                {!editingItem && (
                  <div className="block space-y-1">
                    <span className="block font-semibold">Ảnh check-in / Chứng nhận</span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCameraOpen(true)}
                        className="flex items-center justify-center gap-1 rounded-xl border border-teal-200 bg-teal-50/70 px-2 py-2 text-[11px] font-semibold text-teal-700 hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300"
                      >
                        <Camera className="h-3.5 w-3.5 shrink-0" />
                        <span>Chụp ngay</span>
                      </button>
                      <label className="flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-dashed border-violet-300 bg-violet-50/70 px-2 py-2 text-[11px] font-semibold text-violet-700 hover:bg-violet-100 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-300">
                        <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          {actFile ? actFile.name : "Chọn ảnh"}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handlePickFile}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {actPreviewUrl && (
                <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={actPreviewUrl}
                    alt="Xem trước ảnh minh chứng"
                    className="max-h-40 w-full object-cover"
                  />
                </div>
              )}

              <label className="block space-y-1">
                <span className="font-semibold">Ghi chú (Hội trường / Vai trò)</span>
                <textarea
                  rows={2}
                  value={actNote}
                  onChange={(e) => setActNote(e.target.value)}
                  placeholder="VD: Hội trường A301 · Đã quét QR điểm danh Đoàn trường"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {editingItem ? "Lưu thay đổi" : "Lưu hoạt động"}
              </button>
            </div>
          </form>
        </div>
      )}

      <LhuSmartImportModal
        open={lhuImportOpen}
        onClose={() => setLhuImportOpen(false)}
        defaultDataType="pvcd"
        existingDrlTitles={items.map((i) => i.title)}
        onImported={async (msg) => {
          await onRefreshSubjects();
          onNotifyToast(msg);
        }}
      />

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => {
          setActFile(file);
          setActPreviewUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return URL.createObjectURL(file);
          });
        }}
        title="Chụp ảnh check-in hoạt động KN-PVCĐ"
        subtitle="Chụp ảnh tham dự hội thảo, hiến máu, tình nguyện hoặc giấy chứng nhận"
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteItem)}
        title="Xóa hoạt động & minh chứng?"
        description={
          pendingDeleteItem
            ? `Bạn có chắc muốn xóa "${pendingDeleteItem.title}"? Điểm rèn luyện ước tính sẽ được cập nhật lại.`
            : ""
        }
        confirmLabel="Xóa hoạt động"
        onConfirm={confirmDeleteItem}
        onCancel={() => setPendingDeleteItem(null)}
      />
    </div>
  );
}
