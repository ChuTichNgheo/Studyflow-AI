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
  Plus,
  Search,
  Sparkles,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import { usePersona } from "@/components/persona/PersonaProvider";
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
  onAskAiPrompt,
  onOpenLightbox,
  onNotifyToast,
}: ActivitiesWorkspaceProps) {
  const persona = usePersona();
  const [todayVN, setTodayVN] = useState<string>("");
  const [filterMode, setFilterMode] = useState<"all" | "with_photo" | "missing_photo">("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Modal Thêm hoạt động / Minh chứng check-in ĐRL
  const [modalOpen, setModalOpen] = useState(false);
  const [actTitle, setActTitle] = useState("");
  const [actPoints, setActPoints] = useState("+5 ĐRL");
  const [actNote, setActNote] = useState("");
  const [actFile, setActFile] = useState<File | null>(null);
  const [actPreviewUrl, setActPreviewUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTodayVN(getVNDateString(Date.now()));
  }, []);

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
          imagePath: i.imagePath,
          capturedAt: i.capturedAt,
        }))
      ),
    [items]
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
    setActTitle(prefill?.title ?? "");
    setActPoints(prefill?.points ?? persona.activities.defaultPointsValue);
    setActNote(prefill?.note ?? "");
    setActFile(null);
    setActPreviewUrl(null);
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

  const ensureDrlSubjectId = async (): Promise<string> => {
    if (drlSubject?.id) return drlSubject.id;
    const data = await apiFetch<{ subject?: { id?: string } }>("/api/subjects", {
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
    return String(data.subject.id);
  };

  const handleSaveActivity = async (e: FormEvent) => {
    e.preventDefault();
    if (!actFile && !actTitle.trim()) return;
    setSaving(true);
    try {
      const subjectId = await ensureDrlSubjectId();

      if (actFile) {
        const fd = new FormData();
        fd.append("file", actFile);
        fd.append("subjectId", subjectId);
        fd.append("category", "bonus_point");
        if (actTitle.trim()) fd.append("title", actTitle.trim());
        if (actPoints.trim()) fd.append("scoreValue", actPoints.trim());
        if (actNote.trim()) fd.append("note", actNote.trim());
        await apiFetch("/api/subjects/items", { method: "POST", body: fd });
      } else {
        await apiFetch("/api/subjects/items", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subjectId,
            category: "bonus_point",
            title: actTitle.trim(),
            scoreValue: actPoints.trim() || null,
            note: actNote.trim() || null,
            tags: ["drl", "hoat-dong"],
          }),
        });
      }

      await onRefreshSubjects();
      setModalOpen(false);
      onNotifyToast(persona.activities.savedToast);
    } catch (err) {
      onNotifyToast(err instanceof Error ? err.message : "Lỗi khi lưu hoạt động.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteItem = async (item: SubjectItemDTO) => {
    try {
      await apiFetch(`/api/subjects/items/${item.id}`, {
        method: "DELETE",
      });
      await onRefreshSubjects();
      onNotifyToast(`Đã xóa hoạt động "${item.title}".`);
    } catch (err) {
      onNotifyToast(
        err instanceof Error ? err.message : "Không thể xóa hoạt động."
      );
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

          {/* Progress Bar with 80 & 90 markers */}
          <div className="relative mt-3.5">
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-600 via-indigo-500 to-emerald-500 transition-all duration-300"
                style={{ width: `${drlSummary.totalScore}%` }}
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono text-slate-400">
              <span>0</span>
              <span>Nền 70</span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                Tốt 80
              </span>
              <span className="font-semibold text-violet-600 dark:text-violet-400">
                Xuất sắc 90
              </span>
              <span>100</span>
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
              Mẹo: Dán ảnh Poster hoặc ảnh check-in (`Ctrl+V`) vào Chat AI để tự động lưu & tính ĐRL!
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
              Worker tự nhắc trước 30 phút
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
                          points: "+5 ĐRL",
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
                        <button
                          type="button"
                          onClick={() => void handleDeleteItem(item)}
                          title="Xóa hoạt động này"
                          className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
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

      {/* Modal Thêm Hoạt động / Minh chứng ĐRL */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveActivity}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h3 className="text-sm font-bold">
                Lưu Hoạt động & Minh chứng ĐRL
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 p-5 text-xs">
              <label className="block space-y-1">
                <span className="font-semibold">Tên sự kiện / Hoạt động *</span>
                <input
                  type="text"
                  required={!actFile}
                  value={actTitle}
                  onChange={(e) => setActTitle(e.target.value)}
                  placeholder="VD: Hội thảo AI Ứng dụng LHU / Hiến máu tình nguyện"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="font-semibold">Điểm Rèn Luyện</span>
                  <input
                    type="text"
                    value={actPoints}
                    onChange={(e) => setActPoints(e.target.value)}
                    placeholder="VD: +5 ĐRL"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="font-semibold">Ảnh check-in / Chứng nhận</span>
                  <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-violet-300 bg-violet-50/70 px-3 py-2 font-semibold text-violet-700 hover:bg-violet-100 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-300">
                    <ImageIcon className="h-3.5 w-3.5" />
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
                </label>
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
                disabled={saving || (!actFile && !actTitle.trim())}
                className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Lưu hoạt động
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
