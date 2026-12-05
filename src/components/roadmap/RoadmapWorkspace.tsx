"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  Award,
  BookCheck,
  Briefcase,
  CalendarPlus,
  CheckCircle2,
  Circle,
  Clock,
  FileText,
  GraduationCap,
  HeartHandshake,
  Loader2,
  Pencil,
  QrCode,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { usePersona } from "@/components/persona/PersonaProvider";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { LhuSmartImportModal } from "@/components/lhu/LhuSmartImportModal";
import { PortfolioModal } from "./PortfolioModal";
import { PublicCvStudioModal } from "./PublicCvStudioModal";
import { apiFetch } from "@/lib/http/api-client";
import {
  computeGraduationReadiness,
  computeMilestoneProgressPercent,
  extractCommunityServicePointsFromItems,
  type GraduationMilestoneInput,
  type MilestoneStatus,
} from "@/lib/graduation/readiness";
import { computeDrlSummary, isDrlSubjectName } from "@/lib/subjects/drl";
import { computeFourYearAcademicSummary, DEFAULT_SEMESTERS_4_YEARS } from "@/lib/subjects/gpa";
import type { GraduationMilestoneDTO, SubjectDTO } from "@/types/studyflow";

interface RoadmapWorkspaceProps {
  subjects: SubjectDTO[];
  milestones: GraduationMilestoneDTO[];
  onRefreshSubjects: () => Promise<void>;
  onRefreshMilestones: () => Promise<void>;
  onAskAiPrompt: (prompt: string) => void;
  onNotifyToast: (msg: string) => void;
}

const STATUS_META: Record<
  MilestoneStatus,
  { label: string; badgeClass: string; icon: typeof Circle }
> = {
  not_started: {
    label: "Chưa bắt đầu",
    badgeClass:
      "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
    icon: Circle,
  },
  in_progress: {
    label: "Đang thực hiện",
    badgeClass:
      "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300",
    icon: Clock,
  },
  completed: {
    label: "Đã hoàn thành",
    badgeClass:
      "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300",
    icon: CheckCircle2,
  },
};

function getAiPlanPromptForMilestone(m: GraduationMilestoneInput): string | null {
  if (m.key === "english_cert") {
    return `Lập kế hoạch ôn thi ${m.title} (mục tiêu ${m.targetValue} ${m.unit}) trong 4 tuần tới song song với thời khóa biểu hiện tại giúp mình!`;
  }
  if (m.key === "it_cert") {
    return `Lập kế hoạch ôn thi chứng chỉ ${m.title} trong 3 tuần tới vào các khung giờ trống giúp mình!`;
  }
  if (m.key === "internship") {
    return `Lập kế hoạch chuẩn bị hồ sơ CV, portfolio và ôn phỏng vấn cho đợt ${m.title} trong 3 tuần tới giúp mình!`;
  }
  if (m.key === "thesis") {
    return `Chia nhỏ các đầu việc quan trọng theo Backward Planning cho ${m.title} trong 4 tuần tới giúp mình!`;
  }
  return null;
}

export function RoadmapWorkspace({
  subjects,
  milestones,
  onRefreshSubjects,
  onRefreshMilestones,
  onAskAiPrompt,
  onNotifyToast,
}: RoadmapWorkspaceProps) {
  const persona = usePersona();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [portfolioOpen, setPortfolioOpen] = useState(false);
  const [publicCvOpen, setPublicCvOpen] = useState(false);
  const [lhuImportOpen, setLhuImportOpen] = useState(false);
  const [editing, setEditing] = useState<GraduationMilestoneInput | null>(null);
  const [editCurrent, setEditCurrent] = useState("0");
  const [editTarget, setEditTarget] = useState("1");

  useEscapeKey(Boolean(editing) && !busyId, () => setEditing(null));
  const [editUnit, setEditUnit] = useState("");
  const [editStatus, setEditStatus] = useState<MilestoneStatus>("not_started");
  const [editDeadline, setEditDeadline] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const readiness = useMemo(() => {
    const drlSubject = subjects.find((s) => isDrlSubjectName(s.name)) ?? null;
    const drlItems = drlSubject?.items ?? [];

    const academic = computeFourYearAcademicSummary(
      subjects.map((s) => ({
        id: s.id,
        name: s.name,
        credits: s.credits,
        semester: s.semester || DEFAULT_SEMESTERS_4_YEARS[0],
        status: s.status || "active",
        finalScore10: s.finalScore10 ?? null,
        categoryGroup: s.categoryGroup || "major",
      }))
    );

    const drl = computeDrlSummary(
      drlItems.map((i) => ({
        id: i.id,
        title: i.title,
        category: i.category,
        scoreValue: i.scoreValue,
        aiSummary: i.aiSummary,
        note: i.note,
        imagePath: i.imagePath,
        capturedAt: i.capturedAt,
      }))
    );

    const vaultCommunityPoints = extractCommunityServicePointsFromItems(
      drlItems.map((i) => ({
        title: i.title,
        scoreValue: i.scoreValue,
        aiSummary: i.aiSummary,
        note: i.note,
      }))
    );

    return computeGraduationReadiness({
      academic,
      drl,
      milestones,
      vaultCommunityPoints,
    });
  }, [subjects, milestones]);

  const pvcdMilestone = persona.modules.showPvcdProgress
    ? readiness.milestones.find((m) => m.key === "community_service")
    : undefined;
  const otherMilestones = pvcdMilestone
    ? readiness.milestones.filter((m) => m.key !== "community_service")
    : readiness.milestones;

  const milestoneCompletedCount = readiness.milestones.filter(
    (m) => m.status === "completed"
  ).length;
  const milestoneOnlyPercent =
    readiness.milestones.length > 0
      ? Math.round(
          (readiness.milestones.reduce(
            (acc, m) => acc + computeMilestoneProgressPercent(m),
            0
          ) /
            (readiness.milestones.length * 100)) *
            100
        )
      : 0;
  const displayPercent = persona.modules.showGpaTracker
    ? readiness.overallPercent
    : milestoneOnlyPercent;
  const displayCompleted = persona.modules.showGpaTracker
    ? readiness.completedItems
    : milestoneCompletedCount;
  const displayTotal = persona.modules.showGpaTracker
    ? readiness.totalItems
    : readiness.milestones.length;

  const openEditModal = (m: GraduationMilestoneInput) => {
    setEditing(m);
    setEditCurrent(String(m.currentValue));
    setEditTarget(String(m.targetValue));
    setEditUnit(m.unit);
    setEditStatus(m.status);
    setEditDeadline(m.deadlineDate ?? "");
    setEditNotes(m.notes ?? "");
  };

  const quickPatchMilestone = async (
    m: GraduationMilestoneInput,
    patch: Record<string, unknown>,
    toastMsg: string
  ) => {
    setBusyId(m.id);
    try {
      await apiFetch(`/api/graduation/${m.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      await onRefreshMilestones();
      onNotifyToast(toastMsg);
    } catch (err) {
      onNotifyToast(
        err instanceof Error ? err.message : "Không thể cập nhật tiến độ."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const cur = Number(editCurrent.replace(",", "."));
    const tgt = Number(editTarget.replace(",", "."));
    if (!Number.isFinite(cur) || cur < 0 || !Number.isFinite(tgt) || tgt <= 0) {
      onNotifyToast("Giá trị hiện tại / mục tiêu không hợp lệ.");
      return;
    }

    setSavingEdit(true);
    try {
      await apiFetch(`/api/graduation/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentValue: cur,
          targetValue: tgt,
          unit: editUnit.trim() || editing.unit,
          status: editStatus,
          deadlineDate: editDeadline.trim() || null,
          notes: editNotes.trim() || null,
        }),
      });
      await onRefreshMilestones();
      setEditing(null);
      onNotifyToast(`Đã cập nhật "${editing.title}"!`);
    } catch (err) {
      onNotifyToast(
        err instanceof Error ? err.message : "Không thể cập nhật mốc tốt nghiệp."
      );
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="flex h-full flex-col bg-slate-50/70 dark:bg-slate-950">
      {/* Clean Header */}
      <div className="border-b border-slate-200 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
              <GraduationCap className="h-4.5 w-4.5 text-emerald-600" />
              {persona.roadmap.sectionTitle}
            </h2>
            <p className="text-[11px] text-slate-500">
              {persona.roadmap.sectionSubtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {persona.modules.showPublicCv && (
              <button
                type="button"
                onClick={() => setPublicCvOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300"
              >
                <QrCode className="h-3.5 w-3.5" />
                Public CV &amp; QR
              </button>
            )}
            <button
              type="button"
              onClick={() => setPortfolioOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-indigo-700"
            >
              <FileText className="h-3.5 w-3.5" />
              {persona.roadmap.portfolioButtonLabel}
            </button>
            <button
              type="button"
              onClick={() =>
                onAskAiPrompt(
                  `Đánh giá giúp mình tiến độ các cột mốc hiện có trong "${persona.roadmap.sectionTitle}" và gợi ý ưu tiên tiếp theo!`
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Hỏi AI đánh giá tiến độ
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-5 overflow-y-auto p-5">
        {/* 1. Overall Readiness Hero + Auto Pillars (controlled via persona.modules) */}
        <section className="rounded-2xl border border-emerald-200/80 bg-white p-4 shadow-2xs dark:border-emerald-900/60 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="text-2xl font-black tracking-tight text-emerald-700 dark:text-emerald-300">
                  {displayPercent}%
                </span>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200">
                  {displayCompleted}/{displayTotal} cột mốc hoàn thành
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {persona.roadmap.summaryHeading}
              </p>
            </div>
            {persona.modules.showGpaTracker && readiness.nextRecommendedActions[0] && (
              <div className="rounded-xl border border-blue-200/80 bg-blue-50/70 px-3 py-1.5 text-[11px] font-medium text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
                <strong>Ưu tiên tiếp:</strong> {readiness.nextRecommendedActions[0]}
              </div>
            )}
          </div>

          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-600 via-teal-500 to-emerald-500 transition-all duration-300"
              style={{ width: `${displayPercent}%` }}
            />
          </div>

          {/* 3 Auto-Synced Student Pillars (only shown when persona enables GPA/ĐRL tracking) */}
          {persona.modules.showGpaTracker && (
          <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
            {readiness.autoPillars.map((pillar) => (
              <div
                key={pillar.key}
                className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60"
              >
                <div className="flex items-center justify-between gap-1 text-xs">
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    {pillar.title}
                  </span>
                  {pillar.completed ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <span className="font-mono text-[10px] font-semibold text-slate-400">
                      Tự đồng bộ
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm font-extrabold text-slate-900 dark:text-white">
                  {pillar.currentText}
                </p>
                <p className="text-[10px] text-slate-500">
                  Chuẩn ra trường: {pillar.targetText}
                </p>
              </div>
            ))}
          </div>
          )}
        </section>

        {/* 2. Spotlight Card: Điểm Phục vụ Cộng đồng (PVCĐ / CTXH) */}
        {pvcdMilestone && (
          <section className="rounded-2xl border border-rose-200/90 bg-white p-4 shadow-2xs dark:border-rose-900/60 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">
                  <HeartHandshake className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {pvcdMilestone.title}
                    </h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        readiness.communityService.completed
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                          : "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                      }`}
                    >
                      {readiness.communityService.completed
                        ? "✓ Đủ điểm tốt nghiệp"
                        : `Còn thiếu ${readiness.communityService.remainingPoints} ${pvcdMilestone.unit}`}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Hiện đạt{" "}
                    <strong className="font-mono text-slate-900 dark:text-white">
                      {readiness.communityService.currentPoints}/{readiness.communityService.targetPoints} {pvcdMilestone.unit}
                    </strong>{" "}
                    ({readiness.communityService.percent}%)
                    {readiness.communityService.vaultDetectedPoints > 0 && (
                      <span className="ml-1.5 text-emerald-600 dark:text-emerald-400">
                        · Tự bóc {readiness.communityService.vaultDetectedPoints}đ từ Kho Hoạt động
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={busyId === pvcdMilestone.id}
                  onClick={() =>
                    void quickPatchMilestone(
                      pvcdMilestone,
                      {
                        currentValue:
                          readiness.communityService.currentPoints + 5,
                      },
                      "Đã cộng +5 điểm Phục vụ Cộng đồng!"
                    )
                  }
                  className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 font-mono text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
                >
                  +5 PVCĐ
                </button>
                <button
                  type="button"
                  disabled={busyId === pvcdMilestone.id}
                  onClick={() =>
                    void quickPatchMilestone(
                      pvcdMilestone,
                      {
                        currentValue:
                          readiness.communityService.currentPoints + 10,
                      },
                      "Đã cộng +10 điểm Phục vụ Cộng đồng!"
                    )
                  }
                  className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 font-mono text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
                >
                  +10 PVCĐ
                </button>
                <button
                  type="button"
                  onClick={() => setLhuImportOpen(true)}
                  className="inline-flex items-center gap-1 rounded-xl border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-bold text-teal-700 hover:bg-teal-100 dark:border-teal-900 dark:bg-teal-950/60 dark:text-teal-300"
                >
                  <Sparkles className="h-3 w-3" />
                  Đồng bộ ME
                </button>
                <button
                  type="button"
                  onClick={() => openEditModal(pvcdMilestone)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Pencil className="h-3 w-3" />
                  Chỉnh mốc
                </button>
              </div>
            </div>

            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-rose-500 to-emerald-500 transition-all duration-300"
                style={{ width: `${readiness.communityService.percent}%` }}
              />
            </div>

            {pvcdMilestone.notes && (
              <p className="mt-2 text-[11px] text-slate-500">
                {pvcdMilestone.notes}
              </p>
            )}
          </section>
        )}

        {/* 3. Checklist Chứng chỉ, Học phần bắt buộc & Thực tập / Đồ án TN */}
        <section className="space-y-2.5">
          <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300">
            <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
            Checklist Chuẩn đầu ra bắt buộc (Năm 1 → Năm 4)
          </h3>

          <div className="grid gap-3 md:grid-cols-2">
            {otherMilestones.map((m) => {
              const pct = computeMilestoneProgressPercent(m);
              const meta = STATUS_META[m.status];
              const StatusIcon = meta.icon;
              const aiPrompt = getAiPlanPromptForMilestone(m);
              const CategoryIcon =
                m.category === "certificate"
                  ? Award
                  : m.category === "mandatory_course"
                  ? BookCheck
                  : Briefcase;

              return (
                <article
                  key={m.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <CategoryIcon className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          Mục tiêu Năm {m.targetYear}
                        </span>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                      >
                        <StatusIcon className="h-3 w-3" />
                        {meta.label}
                      </span>
                    </div>

                    <h4 className="mt-2 text-sm font-bold text-slate-900 dark:text-white">
                      {m.title}
                    </h4>

                    <div className="mt-1.5 flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                        {m.currentValue}/{m.targetValue} {m.unit}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {pct}%
                        {m.deadlineDate ? ` · Hạn ${m.deadlineDate}` : ""}
                      </span>
                    </div>

                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          m.status === "completed"
                            ? "bg-emerald-500"
                            : "bg-blue-600"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    {m.notes && (
                      <p className="mt-2 line-clamp-2 text-[11px] text-slate-500">
                        {m.notes}
                      </p>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {m.status !== "completed" ? (
                        m.key === "physical_ed" ? (
                          <button
                            type="button"
                            disabled={busyId === m.id}
                            onClick={() =>
                              void quickPatchMilestone(
                                m,
                                {
                                  currentValue: Math.min(
                                    m.targetValue,
                                    m.currentValue + 1
                                  ),
                                },
                                `Đã cộng +1 học phần ${m.title}!`
                              )
                            }
                            className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300"
                          >
                            +1 học phần
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === m.id}
                            onClick={() =>
                              void quickPatchMilestone(
                                m,
                                {
                                  status: "completed",
                                  currentValue: m.targetValue,
                                },
                                `Chúc mừng! Đã hoàn thành "${m.title}"!`
                              )
                            }
                            className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300"
                          >
                            Đánh dấu xong
                          </button>
                        )
                      ) : (
                        <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          ✓ Đã đạt chuẩn
                        </span>
                      )}

                      {aiPrompt && m.status !== "completed" && (
                        <button
                          type="button"
                          onClick={() => onAskAiPrompt(aiPrompt)}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300"
                        >
                          <CalendarPlus className="h-3 w-3" />
                          AI xếp lịch ôn
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => openEditModal(m)}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Pencil className="h-3 w-3" />
                      Sửa
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>

      {/* Modal Chỉnh sửa Mốc Chuẩn đầu ra */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h3 className="truncate pr-2 text-sm font-bold">
                Cập nhật: {editing.title}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 p-5 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <label className="block space-y-1">
                  <span className="font-semibold">Hiện đạt</span>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={editCurrent}
                    onChange={(e) => setEditCurrent(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold">Mục tiêu</span>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    value={editTarget}
                    onChange={(e) => setEditTarget(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold">Đơn vị</span>
                  <input
                    type="text"
                    value={editUnit}
                    onChange={(e) => setEditUnit(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="font-semibold">Trạng thái</span>
                  <select
                    value={editStatus}
                    onChange={(e) =>
                      setEditStatus(e.target.value as MilestoneStatus)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="not_started">Chưa bắt đầu</option>
                    <option value="in_progress">Đang thực hiện</option>
                    <option value="completed">Đã hoàn thành</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="font-semibold">Hạn mục tiêu (tùy chọn)</span>
                  <input
                    type="date"
                    value={editDeadline}
                    onChange={(e) => setEditDeadline(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-semibold">Ghi chú / Minh chứng</span>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="VD: Đã tham gia Tiếp sức mùa thi (+15 PVCĐ), Hiến máu (+10 PVCĐ)..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-xl px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Lưu thay đổi
              </button>
            </div>
          </form>
        </div>
      )}

      <LhuSmartImportModal
        open={lhuImportOpen}
        onClose={() => setLhuImportOpen(false)}
        defaultDataType="pvcd"
        existingDrlTitles={
          (subjects.find((s) => isDrlSubjectName(s.name))?.items ?? []).map(
            (i) => i.title
          )
        }
        onImported={async (msg) => {
          await Promise.all([onRefreshSubjects(), onRefreshMilestones()]);
          onNotifyToast(msg);
        }}
      />

      <PortfolioModal
        open={portfolioOpen}
        onClose={() => setPortfolioOpen(false)}
        onNotifyToast={onNotifyToast}
        onOpenPublicCvStudio={
          persona.modules.showPublicCv
            ? () => setPublicCvOpen(true)
            : undefined
        }
      />

      {persona.modules.showPublicCv && (
        <PublicCvStudioModal
          open={publicCvOpen}
          onClose={() => setPublicCvOpen(false)}
          subjects={subjects}
          milestones={milestones}
          onRefreshSubjects={onRefreshSubjects}
          onRefreshMilestones={onRefreshMilestones}
          onNotifyToast={onNotifyToast}
        />
      )}
    </div>
  );
}
