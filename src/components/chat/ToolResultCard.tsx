"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  Maximize2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { LightboxPhotoPayload } from "@/components/subjects/SubjectsWorkspace";
import type { ToolResultDTO } from "@/types/studyflow";

interface PreviewSlot {
  taskTitle: string;
  range: string;
  durationMinutes: number;
}

interface ChangeDiff {
  taskTitle: string;
  previousRanges: string[];
  newRanges: string[];
}

interface MatchedVaultItem {
  id: string;
  subjectName: string;
  category: string;
  title: string;
  scoreValue?: string | null;
  aiSummary?: string | null;
  hasImage?: boolean;
  imagePath?: string | null;
  date?: string;
}

interface OverloadPayload {
  isOverloaded?: boolean;
  shortfallMinutes?: number;
  suggestions?: string[];
}

interface GradeTargetRow {
  label: string;
  gradeLetter: string;
  targetTotal: number;
  statusText: string;
  achievable: boolean;
}

interface GradePayload {
  bonusTotal?: number;
  estimatedProcessScore?: number;
  assumptionNote?: string | null;
  targets?: GradeTargetRow[];
}

interface WhatIfEventPayload {
  title: string;
  dateStr: string;
  startTime: string;
  endTime: string;
  location?: string | null;
}

interface WhatIfPayload {
  event?: WhatIfEventPayload;
  canAttendSafely?: boolean;
  conflictingSessionsCount?: number;
  shortfallMinutes?: number;
  movedPreview?: ChangeDiff[];
}

interface DrlPayload {
  baseScore?: number;
  earnedPoints?: number;
  totalScore?: number;
  maxScore?: number;
  rank?: string;
  pointsToGood?: number;
  pointsToExcellent?: number;
  activitiesCount?: number;
  verifiedProofCount?: number;
  missingProofCount?: number;
  transparencyNote?: string;
}

interface AcademicProgressPayload {
  targetGraduationCredits?: number;
  earnedCredits?: number;
  inProgressCredits?: number;
  progressPercent?: number;
  cumulativeGpa4?: number | null;
  cumulativeGpa10?: number | null;
  standing?: string;
  requiredFutureGpaForHonors?: number | null;
  alerts?: string[];
}

interface GraduationReadinessPayload {
  overallPercent?: number;
  completedItems?: number;
  totalItems?: number;
  communityService?: {
    currentPoints?: number;
    targetPoints?: number;
    percent?: number;
    remainingPoints?: number;
  };
  nextRecommendedActions?: string[];
}

interface ToolResultCardProps {
  result: ToolResultDTO;
  onOpenSubject?: (subjectId: string) => void;
  onOpenLightbox?: (payload: LightboxPhotoPayload) => void;
  onCommitWhatIfEvent?: (event: WhatIfEventPayload) => Promise<void>;
}

export function ToolResultCard({
  result,
  onOpenSubject,
  onOpenLightbox,
  onCommitWhatIfEvent,
}: ToolResultCardProps) {
  const [committingEvent, setCommittingEvent] = useState(false);
  const [committedEvent, setCommittedEvent] = useState(false);

  const data = result.data || {};
  const overload = data.overload as OverloadPayload | undefined;
  const previewSlots = (data.previewSlots as PreviewSlot[] | undefined) ?? [];
  const changes = (data.changes as ChangeDiff[] | undefined) ?? [];
  const matchedItems =
    (data.matchedItems as MatchedVaultItem[] | undefined) ?? [];
  const whatIfData =
    result.toolName === "simulateEventImpact"
      ? (data as unknown as WhatIfPayload)
      : undefined;

  const isPlan = result.toolName === "createStudyPlan";
  const isResched =
    result.toolName === "rescheduleSchedule" ||
    result.toolName === "addFixedBusyBlock";
  const isSubjectTool =
    result.toolName === "saveSubjectImage" ||
    result.toolName === "saveSubjectNote" ||
    result.toolName === "searchSubjectVault" ||
    result.toolName === "generateSubjectCramSheet" ||
    result.toolName === "calculateSubjectGradeProgress" ||
    result.toolName === "getDrlSummary" ||
    result.toolName === "getFourYearAcademicProgress" ||
    result.toolName === "getGraduationReadiness";

  const gradeData = data.grade as GradePayload | undefined;
  const drlData = data.drl as DrlPayload | undefined;
  const academicData = data.academic as AcademicProgressPayload | undefined;
  const readinessData = data.readiness as GraduationReadinessPayload | undefined;

  const savedImagePath =
    typeof data.imagePath === "string" ? data.imagePath : null;
  const savedIsPdf =
    data.assetMimeType === "application/pdf" ||
    Boolean(savedImagePath?.toLowerCase().endsWith(".pdf"));
  const savedSubjectId =
    typeof data.subjectId === "string" ? data.subjectId : null;
  const savedSubjectName =
    typeof data.subjectName === "string" ? data.subjectName : "Môn học";
  const savedSubjectColor =
    typeof data.subjectColor === "string" ? data.subjectColor : "#7c3aed";
  const savedTitle =
    typeof data.title === "string" ? data.title : result.title;
  const savedScore =
    typeof data.scoreValue === "string" ? data.scoreValue : null;
  const savedSummary =
    typeof data.aiSummary === "string" ? data.aiSummary : result.summary;

  return (
    <div className="mt-2 rounded-xl border border-slate-200/90 bg-slate-50/90 p-3 text-xs dark:border-slate-700/80 dark:bg-slate-900/80">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
          {isPlan ? (
            <CalendarCheck2 className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
          ) : isResched ? (
            <RefreshCw className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-400" />
          ) : isSubjectTool ? (
            <BookOpen className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-400" />
          ) : (
            <CalendarClock className="h-4 w-4 shrink-0 text-slate-500" />
          )}
          <span>{result.title}</span>
        </div>

        {result.ok && result.mutatedSchedule && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300">
            <ShieldCheck className="h-3 w-3" />
            0% trùng
          </span>
        )}
        {savedScore && (
          <span className="shrink-0 rounded-full bg-amber-500 px-2 py-0.5 font-mono text-[10px] font-extrabold text-white">
            {savedScore}
          </span>
        )}
      </div>

      <p className="mt-1 text-slate-600 dark:text-slate-300">{result.summary}</p>

      {/* Ảnh hoặc tài liệu PDF vừa lưu vào Kho môn học */}
      {savedImagePath && (
        <div className="mt-2 flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-950">
          {savedIsPdf ? (
            <a
              href={savedImagePath}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-md border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
              title="Mở xem tài liệu PDF"
            >
              <FileText className="h-5 w-5" />
              <span className="mt-0.5 font-mono text-[9px] font-extrabold">
                PDF
              </span>
            </a>
          ) : (
            <button
              type="button"
              onClick={() =>
                onOpenLightbox?.({
                  imagePath: savedImagePath,
                  title: savedTitle,
                  subjectName: savedSubjectName,
                  subjectColor: savedSubjectColor,
                  scoreValue: savedScore,
                  aiSummary: savedSummary,
                })
              }
              className="group relative h-14 w-14 shrink-0 overflow-hidden rounded-md"
              title="Bấm để phóng to ảnh gốc"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={savedImagePath}
                alt="Ảnh đã lưu"
                className="h-full w-full object-cover"
              />
              <span className="absolute inset-0 flex items-center justify-center bg-black/35 text-white opacity-0 transition group-hover:opacity-100">
                <Maximize2 className="h-3.5 w-3.5" />
              </span>
            </button>
          )}
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 text-[11px] text-slate-600 dark:text-slate-300">
              {savedSummary}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-3">
              {savedIsPdf && (
                <a
                  href={savedImagePath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:underline dark:text-rose-400"
                >
                  Xem PDF
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {savedSubjectId && onOpenSubject && (
                <button
                  type="button"
                  onClick={() => onOpenSubject(savedSubjectId)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-violet-600 hover:underline dark:text-violet-400"
                >
                  Mở môn {savedSubjectName}
                  <ExternalLink className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Kết quả tìm kiếm Kho ảnh bằng Voice/Chat — Bấm phóng to NGAY trong Chat! */}
      {matchedItems.length > 0 && (
        <div className="mt-2 space-y-1.5 border-t border-slate-200/80 pt-2 dark:border-slate-700/70">
          {matchedItems.slice(0, 4).map((item) => {
            const itemIsPdf = Boolean(
              item.imagePath?.toLowerCase().endsWith(".pdf")
            );
            return (
            <div
              key={item.id}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-1.5 dark:border-slate-700 dark:bg-slate-950"
            >
              {item.imagePath && (
                itemIsPdf ? (
                  <a
                    href={item.imagePath}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-md border border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
                    title="Mở tài liệu PDF"
                  >
                    <FileText className="h-4 w-4" />
                    <span className="font-mono text-[8px] font-extrabold">PDF</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenLightbox?.({
                        imagePath: item.imagePath!,
                        title: item.title,
                        subjectName: item.subjectName,
                        scoreValue: item.scoreValue,
                        aiSummary: item.aiSummary,
                      })
                    }
                    className="group relative h-11 w-11 shrink-0 overflow-hidden rounded-md"
                    title="Phóng to ảnh gốc"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.imagePath}
                      alt={item.title}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-white opacity-0 transition group-hover:opacity-100">
                      <Maximize2 className="h-3 w-3" />
                    </span>
                  </button>
                )
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
                    {item.title}
                  </span>
                  {item.scoreValue && (
                    <span className="shrink-0 rounded-full bg-amber-500 px-1.5 py-0.2 font-mono text-[10px] font-bold text-white">
                      {item.scoreValue}
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-slate-400">
                  {item.subjectName} {item.date ? `· ${item.date}` : ""}
                </p>
              </div>
              {item.imagePath && (
                itemIsPdf ? (
                  <a
                    href={item.imagePath}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 rounded-lg bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-700 hover:bg-rose-100 dark:bg-rose-950/60 dark:text-rose-300"
                  >
                    Mở PDF
                  </a>
                ) : (
                  onOpenLightbox && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenLightbox({
                          imagePath: item.imagePath!,
                          title: item.title,
                          subjectName: item.subjectName,
                          scoreValue: item.scoreValue,
                          aiSummary: item.aiSummary,
                        })
                      }
                      className="shrink-0 rounded-lg bg-violet-50 px-2 py-1 text-[10px] font-bold text-violet-700 hover:bg-violet-100 dark:bg-violet-950/60 dark:text-violet-300"
                    >
                      Xem ảnh
                    </button>
                  )
                )
              )}
            </div>
          );
          })}
        </div>
      )}

      {/* Thẻ Mô phỏng What-If Dry-Run (Chặng 7A) + Nút 1 chạm Chốt tham gia */}
      {whatIfData?.event && (
        <div className="mt-2 space-y-2 border-t border-slate-200/80 pt-2 dark:border-slate-700/70">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              {whatIfData.event.dateStr} · {whatIfData.event.startTime}–
              {whatIfData.event.endTime}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                whatIfData.canAttendSafely
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                  : "bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-300"
              }`}
            >
              {whatIfData.canAttendSafely
                ? "✅ Đi được · Kịp deadline"
                : `⚠️ Thiếu ${whatIfData.shortfallMinutes ?? 0}p`}
            </span>
          </div>

          {whatIfData.movedPreview && whatIfData.movedPreview.length > 0 && (
            <div className="space-y-1">
              {whatIfData.movedPreview.slice(0, 3).map((ch, idx) => (
                <div key={idx} className="text-[11px]">
                  <p className="truncate font-medium text-slate-700 dark:text-slate-200">
                    {ch.taskTitle}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1 font-mono text-[10px]">
                    <span className="rounded bg-rose-50 px-1 text-rose-700 line-through dark:bg-rose-950/60 dark:text-rose-300">
                      {ch.previousRanges[0]}
                    </span>
                    <ArrowRight className="h-3 w-3 text-slate-400" />
                    <span className="rounded bg-emerald-100 px-1 font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                      {ch.newRanges[0] ?? "Quá tải"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {onCommitWhatIfEvent && (
            <button
              type="button"
              disabled={committingEvent || committedEvent}
              onClick={async () => {
                if (!whatIfData.event) return;
                setCommittingEvent(true);
                try {
                  await onCommitWhatIfEvent(whatIfData.event);
                  setCommittedEvent(true);
                } finally {
                  setCommittingEvent(false);
                }
              }}
              className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold transition ${
                committedEvent
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : "bg-violet-600 text-white hover:bg-violet-700"
              }`}
            >
              {committingEvent ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : committedEvent ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {committedEvent
                ? "Đã chốt tham gia & dời lịch (0% trùng)!"
                : "Chốt tham gia & tự dời phiên bị trùng"}
            </button>
          )}
        </div>
      )}

      {/* Bảng mốc điểm thi cuối kỳ cần đạt (Chặng 5B) */}
      {gradeData?.targets && gradeData.targets.length > 0 && (
        <div className="mt-2 space-y-1.5 border-t border-slate-200/80 pt-2 dark:border-slate-700/70">
          <div className="grid grid-cols-3 gap-1.5">
            {gradeData.targets.map((t) => (
              <div
                key={t.label}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-center dark:border-slate-700 dark:bg-slate-950"
              >
                <p className="text-[10px] text-slate-500">
                  {t.label} ({t.targetTotal.toFixed(1)})
                </p>
                <p
                  className={`mt-0.5 font-mono text-[11px] font-bold ${
                    t.achievable
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {t.statusText}
                </p>
              </div>
            ))}
          </div>
          {gradeData.assumptionNote && (
            <p className="text-[10px] text-slate-400">
              {gradeData.assumptionNote}
            </p>
          )}
        </div>
      )}

      {/* Thẻ tổng kết Điểm Rèn Luyện ĐRL (Chặng 7B) */}
      {drlData && typeof drlData.totalScore === "number" && (
        <div className="mt-2 space-y-1.5 border-t border-slate-200/80 pt-2 dark:border-slate-700/70">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-violet-700 dark:text-violet-300">
              {drlData.totalScore}/{drlData.maxScore ?? 100} điểm · Xếp loại {drlData.rank}
            </span>
            <span className="font-mono text-[10px] text-slate-500">
              {drlData.verifiedProofCount ?? 0}/{drlData.activitiesCount ?? 0} có ảnh
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-violet-500 to-emerald-500 transition-all"
              style={{
                width: `${Math.min(100, Math.max(0, drlData.totalScore))}%`,
              }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
            <span>
              Tốt (80):{" "}
              <strong className="text-emerald-700 dark:text-emerald-400">
                {(drlData.pointsToGood ?? 0) === 0
                  ? "Đã đạt"
                  : `thiếu ${drlData.pointsToGood}đ`}
              </strong>
            </span>
            <span>·</span>
            <span>
              Xuất sắc (90):{" "}
              <strong className="text-violet-700 dark:text-violet-400">
                {(drlData.pointsToExcellent ?? 0) === 0
                  ? "Đã đạt"
                  : `thiếu ${drlData.pointsToExcellent}đ`}
              </strong>
            </span>
            {(drlData.missingProofCount ?? 0) > 0 && (
              <>
                <span>·</span>
                <span className="font-semibold text-amber-600 dark:text-amber-400">
                  ⚠️ {drlData.missingProofCount} mục thiếu ảnh check-in
                </span>
              </>
            )}
          </div>
          {drlData.transparencyNote && (
            <p className="text-[10px] text-slate-400">
              {drlData.transparencyNote}
            </p>
          )}
        </div>
      )}

      {/* Thẻ Tiến độ 4 năm: GPA & Tín chỉ (Chặng 8B) */}
      {academicData && typeof academicData.targetGraduationCredits === "number" && (
        <div className="mt-2 space-y-1.5 border-t border-slate-200/80 pt-2 dark:border-slate-700/70">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-blue-700 dark:text-blue-300">
              {academicData.cumulativeGpa4 !== null &&
              academicData.cumulativeGpa4 !== undefined
                ? `GPA ${academicData.cumulativeGpa4.toFixed(2)}/4.0 · ${academicData.standing}`
                : "Chưa chốt điểm tổng kết môn"}
            </span>
            <span className="font-mono text-[10px] text-slate-500">
              {academicData.earnedCredits ?? 0}/{academicData.targetGraduationCredits} TC
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-600 to-emerald-500 transition-all"
              style={{
                width: `${Math.min(100, Math.max(0, academicData.progressPercent ?? 0))}%`,
              }}
            />
          </div>
          {academicData.alerts && academicData.alerts.length > 0 && (
            <p className="text-[10px] font-medium text-amber-700 dark:text-amber-300">
              {academicData.alerts[0]}
            </p>
          )}
        </div>
      )}

      {/* Thẻ Chuẩn đầu ra 4 năm & Điểm PVCĐ (Chặng 8C) */}
      {readinessData && typeof readinessData.overallPercent === "number" && (
        <div className="mt-2 space-y-1.5 border-t border-slate-200/80 pt-2 dark:border-slate-700/70">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-emerald-700 dark:text-emerald-300">
              Sẵn sàng ra trường: {readinessData.overallPercent}% ({readinessData.completedItems ?? 0}/{readinessData.totalItems ?? 10})
            </span>
            {readinessData.communityService && (
              <span className="font-mono text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                PVCĐ {readinessData.communityService.currentPoints ?? 0}/{readinessData.communityService.targetPoints ?? 100}
              </span>
            )}
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all"
              style={{
                width: `${Math.min(100, Math.max(0, readinessData.overallPercent))}%`,
              }}
            />
          </div>
          {readinessData.nextRecommendedActions &&
            readinessData.nextRecommendedActions.length > 0 && (
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                Ưu tiên tiếp: {readinessData.nextRecommendedActions[0]}
              </p>
            )}
        </div>
      )}

      {!savedImagePath && savedSubjectId && onOpenSubject && (
        <button
          type="button"
          onClick={() => onOpenSubject(savedSubjectId)}
          className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-violet-600 hover:underline dark:text-violet-400"
        >
          Mở môn {savedSubjectName}
          <ExternalLink className="h-3 w-3" />
        </button>
      )}

      {previewSlots.length > 0 && (
        <div className="mt-2 space-y-1 border-t border-slate-200/80 pt-2 dark:border-slate-700/70">
          {previewSlots.slice(0, 4).map((slot, idx) => (
            <div
              key={`${slot.range}-${idx}`}
              className="flex items-center justify-between gap-2 text-[11px]"
            >
              <span className="flex items-center gap-1.5 truncate text-slate-700 dark:text-slate-200">
                <CheckCircle2 className="h-3 w-3 shrink-0 text-blue-500" />
                <span className="truncate">{slot.taskTitle}</span>
              </span>
              <span className="shrink-0 rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700">
                {slot.range}
              </span>
            </div>
          ))}
          {previewSlots.length > 4 && (
            <p className="text-[10px] text-slate-400">
              + {previewSlots.length - 4} phiên học khác đã hiển thị trên lịch
            </p>
          )}
        </div>
      )}

      {changes.length > 0 && (
        <div className="mt-2 space-y-1.5 border-t border-slate-200/80 pt-2 dark:border-slate-700/70">
          {changes.slice(0, 3).map((ch, idx) => (
            <div key={`${ch.taskTitle}-${idx}`} className="text-[11px]">
              <p className="truncate font-medium text-slate-700 dark:text-slate-200">
                {ch.taskTitle}
              </p>
              <div className="mt-0.5 flex flex-wrap items-center gap-1 font-mono text-[10px]">
                <span className="rounded bg-rose-50 px-1 text-rose-700 line-through dark:bg-rose-950/60 dark:text-rose-300">
                  {ch.previousRanges[0]}
                </span>
                <ArrowRight className="h-3 w-3 text-slate-400" />
                <span className="rounded bg-emerald-100 px-1 font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                  {ch.newRanges[0] ?? "Quá tải"}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {overload?.isOverloaded && (
        <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">
              Cảnh báo quá tải: thiếu {overload.shortfallMinutes} phút trước deadline
            </p>
            {overload.suggestions?.[0] && (
              <p className="mt-0.5 opacity-90">{overload.suggestions[0]}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
