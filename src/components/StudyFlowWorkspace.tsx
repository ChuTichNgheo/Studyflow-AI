"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BellRing,
  BookOpen,
  CalendarDays,
  Flame,
  GraduationCap,
  ImagePlus,
  MessageSquareText,
  Settings,
  ShieldCheck,
  Sparkles,
  Trophy,
  X,
} from "lucide-react";
import { ActivitiesWorkspace } from "@/components/activities/ActivitiesWorkspace";
import { CalendarWorkspace } from "@/components/calendar/CalendarWorkspace";
import { RoadmapWorkspace } from "@/components/roadmap/RoadmapWorkspace";
import { MissedSessionsBanner } from "@/components/calendar/MissedSessionsBanner";
import { OverloadBanner } from "@/components/calendar/OverloadBanner";
import { SessionDetailModal } from "@/components/calendar/SessionDetailModal";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { TimetableUploadModal } from "@/components/chat/TimetableUploadModal";
import { FocusSessionModal } from "@/components/focus/FocusSessionModal";
import {
  PanicRescheduleDialog,
  type OverloadAdviceDTO,
  type RescheduleApiResponse,
} from "@/components/reschedule/PanicRescheduleDialog";
import {
  DemoToolkitModal,
  type BeforeInstallPromptEvent,
} from "@/components/settings/DemoToolkitModal";
import { SettingsScheduleModal } from "@/components/settings/SettingsScheduleModal";
import {
  SubjectsWorkspace,
  type LightboxPhotoPayload,
} from "@/components/subjects/SubjectsWorkspace";
import { toVNDateParts } from "@/lib/scheduler/timezone";
import { isDrlSubjectName } from "@/lib/subjects/drl";
import type {
  ChatMessageDTO,
  GraduationMilestoneDTO,
  ScheduleSnapshotDTO,
  SessionDTO,
  SubjectDTO,
} from "@/types/studyflow";

interface StudyFlowWorkspaceProps {
  initialSchedule: ScheduleSnapshotDTO;
  initialMessages: ChatMessageDTO[];
  initialSubjects: SubjectDTO[];
  initialMilestones: GraduationMilestoneDTO[];
}

export function StudyFlowWorkspace({
  initialSchedule,
  initialMessages,
  initialSubjects,
  initialMilestones,
}: StudyFlowWorkspaceProps) {
  const [schedule, setSchedule] = useState<ScheduleSnapshotDTO>(initialSchedule);
  const [messages, setMessages] = useState<ChatMessageDTO[]>(initialMessages);
  const [subjects, setSubjects] = useState<SubjectDTO[]>(initialSubjects);
  const [milestones, setMilestones] =
    useState<GraduationMilestoneDTO[]>(initialMilestones);

  const [rightView, setRightView] = useState<
    "calendar" | "subjects" | "activities" | "roadmap"
  >("calendar");
  const [mobileTab, setMobileTab] = useState<
    "chat" | "calendar" | "subjects" | "activities" | "roadmap"
  >("chat");
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<LightboxPhotoPayload | null>(null);

  const [selectedSession, setSelectedSession] = useState<SessionDTO | null>(null);
  const [focusSession, setFocusSession] = useState<SessionDTO | null>(null);
  const [timetableModalOpen, setTimetableModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [rescheduleModalOpen, setRescheduleModalOpen] = useState(false);
  const [demoToolkitOpen, setDemoToolkitOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [installPromptEvent, setInstallPromptEvent] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalonePwa, setIsStandalonePwa] = useState(false);

  const [latestShortfall, setLatestShortfall] = useState<number>(0);
  const [latestAdvice, setLatestAdvice] = useState<OverloadAdviceDTO | null>(null);
  const [overloadBannerDismissed, setOverloadBannerDismissed] = useState(false);
  const [externalPrompt, setExternalPrompt] = useState<{
    id: number;
    text: string;
  } | null>(null);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as unknown as { standalone?: boolean }).standalone);
    setIsStandalonePwa(standalone);

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPromptEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handleBeforeInstall);

    // Tự mở Focus Mode (`/?focus=<sessionId>`) hoặc Kho Môn học (`/?subject=<subjectId>`) khi bấm thông báo Web Push
    const params = new URLSearchParams(window.location.search);
    const focusId = params.get("focus");
    const subjectParamId = params.get("subject");
    if (focusId) {
      const target = initialSchedule.sessions.find((s) => s.id === focusId);
      if (target) {
        setFocusSession(target);
      }
      window.history.replaceState({}, "", "/");
    } else if (subjectParamId) {
      const targetSubj = initialSubjects.find((s) => s.id === subjectParamId);
      if (targetSubj && isDrlSubjectName(targetSubj.name)) {
        setRightView("activities");
        setMobileTab("activities");
      } else {
        setSelectedSubjectId(subjectParamId);
        setRightView("subjects");
        setMobileTab("subjects");
      }
      window.history.replaceState({}, "", "/");
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
    };
  }, [initialSchedule.sessions]);

  const showToast = useCallback((text: string) => {
    setToast(text);
    setTimeout(() => {
      setToast((curr) => (curr === text ? null : curr));
    }, 4500);
  }, []);

  const refreshSchedule = useCallback(async () => {
    const res = await fetch("/api/schedule", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as ScheduleSnapshotDTO;
      setSchedule(data);
    }
  }, []);

  const refreshMessages = useCallback(async () => {
    const res = await fetch("/api/chat", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { messages: ChatMessageDTO[] };
      setMessages(data.messages);
    }
  }, []);

  const refreshSubjects = useCallback(async () => {
    const res = await fetch("/api/subjects", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { subjects: SubjectDTO[] };
      setSubjects(data.subjects);
    }
  }, []);

  const refreshMilestones = useCallback(async () => {
    const res = await fetch("/api/graduation", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as {
        milestones: GraduationMilestoneDTO[];
      };
      setMilestones(data.milestones);
    }
  }, []);

  const drlSubject = useMemo(
    () => subjects.find((s) => isDrlSubjectName(s.name)) ?? null,
    [subjects]
  );

  const academicSubjects = useMemo(
    () => subjects.filter((s) => !isDrlSubjectName(s.name)),
    [subjects]
  );

  const handleOpenSubjectFromChat = useCallback(
    (subjectId: string) => {
      const target = subjects.find((s) => s.id === subjectId);
      if (target && isDrlSubjectName(target.name)) {
        setRightView("activities");
        setMobileTab("activities");
        return;
      }
      setSelectedSubjectId(subjectId);
      setRightView("subjects");
      setMobileTab("subjects");
    },
    [subjects]
  );

  const handleInstallPwa = useCallback(async () => {
    if (!installPromptEvent) return;
    await installPromptEvent.prompt();
    const choice = await installPromptEvent.userChoice;
    if (choice.outcome === "accepted") {
      setInstallPromptEvent(null);
      setIsStandalonePwa(true);
      showToast("Đang cài đặt StudyFlow AI lên thiết bị của bạn!");
    }
  }, [installPromptEvent, showToast]);

  const handleQuickToggleSession = useCallback(
    async (session: SessionDTO) => {
      const nextStatus =
        session.status === "completed" ? "scheduled" : "completed";
      const res = await fetch(`/api/sessions/${session.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        await refreshSchedule();
        showToast(
          nextStatus === "completed"
            ? `Đã hoàn thành "${session.taskTitle}"!`
            : `Đã mở lại "${session.taskTitle}".`
        );
      }
    },
    [refreshSchedule, showToast]
  );

  const handleDeleteGoal = useCallback(
    async (goalId: string) => {
      const res = await fetch(`/api/goals/${goalId}`, { method: "DELETE" });
      if (res.ok) {
        await refreshSchedule();
        showToast("Đã xóa mục tiêu và các phiên học liên quan.");
      }
    },
    [refreshSchedule, showToast]
  );

  const handleRescheduleCompleted = useCallback(
    async (result: RescheduleApiResponse) => {
      await Promise.all([refreshSchedule(), refreshMessages()]);
      setOverloadBannerDismissed(false);
      if (result.overload.isOverloaded) {
        setLatestShortfall(result.overload.shortfallMinutes);
        setLatestAdvice(result.aiAdvice);
        showToast(
          `Đã dời ${result.cancelledCount} phiên — Cảnh báo thiếu ${result.overload.shortfallMinutes} phút!`
        );
      } else {
        setLatestShortfall(0);
        setLatestAdvice(null);
        showToast(
          result.cancelledCount > 0
            ? `Đã tự động dời ${result.cancelledCount} phiên sang khung giờ trống mới (0% trùng)!`
            : "Đã cập nhật khung giờ bận thành công!"
        );
      }
    },
    [refreshMessages, refreshSchedule, showToast]
  );

  const handleAskAiPrompt = useCallback((prompt: string) => {
    setMobileTab("chat");
    setExternalPrompt({ id: Date.now(), text: prompt });
  }, []);

  const handleCommitWhatIfEvent = useCallback(
    async (event: {
      title: string;
      dateStr: string;
      startTime: string;
      endTime: string;
      location?: string | null;
    }) => {
      const res = await fetch("/api/schedule/reschedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preset: "custom_busy",
          reason: `Tham gia sự kiện: ${event.title}`,
          customBusy: {
            title: event.title,
            dateStr: event.dateStr,
            startTime: event.startTime,
            endTime: event.endTime,
          },
          logToChat: true,
        }),
      });
      if (res.ok) {
        await Promise.all([refreshSchedule(), refreshMessages()]);
        showToast(
          `Đã chốt lịch "${event.title}" (${event.dateStr}) & tự dời các phiên trùng!`
        );
      }
    },
    [refreshMessages, refreshSchedule, showToast]
  );

  const atRiskGoals = schedule.goals.filter((g) => g.status === "at_risk");

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-50 dark:bg-slate-950">
      {/* Ultra-Clean Top Bar */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-xs">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="flex items-center gap-2">
            <h1 className="text-base font-extrabold tracking-tight">
              StudyFlow AI
            </h1>
            <span className="hidden items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200 sm:inline-flex dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800">
              <ShieldCheck className="h-3 w-3" />
              0% trùng
            </span>
          </div>
        </div>

        {/* Desktop Right-Pane Mode Switcher */}
        <div className="hidden rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-xs lg:inline-flex dark:border-slate-700 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setRightView("calendar")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-semibold transition ${
              rightView === "calendar"
                ? "bg-white text-blue-600 shadow-2xs dark:bg-slate-900 dark:text-blue-400"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5" />
            Lịch học
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedSubjectId(null);
              setRightView("subjects");
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-semibold transition ${
              rightView === "subjects"
                ? "bg-white text-violet-600 shadow-2xs dark:bg-slate-900 dark:text-violet-400"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Môn học ({academicSubjects.length})
          </button>
          <button
            type="button"
            onClick={() => setRightView("activities")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-semibold transition ${
              rightView === "activities"
                ? "bg-white text-amber-600 shadow-2xs dark:bg-slate-900 dark:text-amber-400"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            <Trophy className="h-3.5 w-3.5" />
            Hoạt động
            {(drlSubject?.items.length ?? 0) > 0 && (
              <span className="ml-0.5">({drlSubject!.items.length})</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setRightView("roadmap")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-semibold transition ${
              rightView === "roadmap"
                ? "bg-white text-emerald-600 shadow-2xs dark:bg-slate-900 dark:text-emerald-400"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            <GraduationCap className="h-3.5 w-3.5" />
            Lộ trình
          </button>
        </div>

        {/* Mobile 5-Tab Switcher */}
        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-xs lg:hidden dark:border-slate-700 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setMobileTab("chat")}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold ${
              mobileTab === "chat"
                ? "bg-white text-blue-600 shadow-2xs dark:bg-slate-900 dark:text-blue-400"
                : "text-slate-500"
            }`}
          >
            <MessageSquareText className="h-3.5 w-3.5" />
            AI
          </button>
          <button
            type="button"
            onClick={() => setMobileTab("calendar")}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold ${
              mobileTab === "calendar"
                ? "bg-white text-blue-600 shadow-2xs dark:bg-slate-900 dark:text-blue-400"
                : "text-slate-500"
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5" />
            Lịch
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedSubjectId(null);
              setMobileTab("subjects");
            }}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold ${
              mobileTab === "subjects"
                ? "bg-white text-violet-600 shadow-2xs dark:bg-slate-900 dark:text-violet-400"
                : "text-slate-500"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Môn
          </button>
          <button
            type="button"
            onClick={() => setMobileTab("activities")}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold ${
              mobileTab === "activities"
                ? "bg-white text-amber-600 shadow-2xs dark:bg-slate-900 dark:text-amber-400"
                : "text-slate-500"
            }`}
          >
            <Trophy className="h-3.5 w-3.5" />
            ĐRL
          </button>
          <button
            type="button"
            onClick={() => setMobileTab("roadmap")}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold ${
              mobileTab === "roadmap"
                ? "bg-white text-emerald-600 shadow-2xs dark:bg-slate-900 dark:text-emerald-400"
                : "text-slate-500"
            }`}
          >
            <GraduationCap className="h-3.5 w-3.5" />
            4N
          </button>
        </div>

        {/* Compact Top Actions */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setRescheduleModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-rose-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:opacity-95"
            title="Vỡ kế hoạch - Xếp lại hộ tôi (Auto-Reschedule 1 chạm)"
          >
            <Flame className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Vỡ kế hoạch</span>
          </button>
          <button
            type="button"
            onClick={() => setDemoToolkitOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            title="Thông báo Web Push, Cài PWA, Xuất .ics & Demo Hội đồng"
          >
            <BellRing className="h-3.5 w-3.5 text-emerald-600" />
            <span className="hidden xl:inline">Push & Demo</span>
          </button>
          <button
            type="button"
            onClick={() => setTimetableModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            title="Quét ảnh Thời khóa biểu bằng Gemini Vision"
          >
            <ImagePlus className="h-3.5 w-3.5 text-blue-600" />
            <span className="hidden xl:inline">Ảnh TKB</span>
          </button>
          <button
            type="button"
            onClick={() => setSettingsModalOpen(true)}
            className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            title="Cài đặt TKB cố định & Giờ ngủ"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Toast Feedback */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-xl dark:bg-blue-600">
          {toast}
        </div>
      )}

      {/* Main Split-View Workspace */}
      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[400px_1fr] xl:grid-cols-[420px_1fr]">
        <section
          className={`min-h-0 border-r border-slate-200 dark:border-slate-800 ${
            mobileTab === "chat" ? "block" : "hidden lg:block"
          }`}
        >
          <ChatPanel
            messages={messages}
            onMessagesChange={setMessages}
            onScheduleMutated={async () => {
              await refreshSchedule();
              setOverloadBannerDismissed(false);
              showToast("Lịch học đã tự động cập nhật (0% trùng lịch)!");
            }}
            onSubjectsMutated={async () => {
              await refreshSubjects();
              showToast("Đã lưu vào Kho Môn học!");
            }}
            onOpenSubject={handleOpenSubjectFromChat}
            onOpenLightbox={setLightboxPhoto}
            onCommitWhatIfEvent={handleCommitWhatIfEvent}
            externalPrompt={externalPrompt}
          />
        </section>

        <section
          className={`flex min-h-0 flex-col ${
            mobileTab !== "chat" ? "flex" : "hidden lg:flex"
          }`}
        >
          {mobileTab === "roadmap" ||
          (mobileTab !== "calendar" &&
            mobileTab !== "subjects" &&
            mobileTab !== "activities" &&
            rightView === "roadmap") ? (
            <div className="min-h-0 flex-1">
              <RoadmapWorkspace
                subjects={subjects}
                milestones={milestones}
                onRefreshMilestones={refreshMilestones}
                onAskAiPrompt={handleAskAiPrompt}
                onNotifyToast={showToast}
              />
            </div>
          ) : mobileTab === "activities" ||
            (mobileTab !== "calendar" &&
              mobileTab !== "subjects" &&
              rightView === "activities") ? (
            <div className="min-h-0 flex-1">
              <ActivitiesWorkspace
                drlSubject={drlSubject}
                fixedBlocks={schedule.fixedBlocks}
                pvcdMilestone={
                  milestones.find((m) => m.key === "community_service") ?? null
                }
                onOpenRoadmap={() => {
                  setRightView("roadmap");
                  setMobileTab("roadmap");
                }}
                onRefreshSubjects={refreshSubjects}
                onAskAiPrompt={handleAskAiPrompt}
                onOpenLightbox={setLightboxPhoto}
                onNotifyToast={showToast}
              />
            </div>
          ) : mobileTab === "subjects" ||
            (mobileTab !== "calendar" && rightView === "subjects") ? (
            <div className="min-h-0 flex-1">
              <SubjectsWorkspace
                subjects={academicSubjects}
                selectedSubjectId={selectedSubjectId}
                onSelectSubjectId={setSelectedSubjectId}
                onRefreshSubjects={refreshSubjects}
                onAskAiPlan={handleAskAiPrompt}
                onOpenLightbox={setLightboxPhoto}
                onNotifyToast={showToast}
              />
            </div>
          ) : (
            <>
              <MissedSessionsBanner
                sessions={schedule.sessions}
                onRescued={async (msg) => {
                  await Promise.all([refreshSchedule(), refreshMessages()]);
                  showToast(msg);
                }}
              />
              {!overloadBannerDismissed && (
                <OverloadBanner
                  atRiskGoals={atRiskGoals}
                  shortfallMinutes={latestShortfall}
                  aiAdvice={latestAdvice}
                  onOpenReschedule={() => setRescheduleModalOpen(true)}
                  onAskAiRescue={handleAskAiPrompt}
                  onDismiss={() => setOverloadBannerDismissed(true)}
                />
              )}
              <div className="min-h-0 flex-1">
                <CalendarWorkspace
                  preferences={schedule.preferences}
                  fixedBlocks={schedule.fixedBlocks}
                  goals={schedule.goals}
                  sessions={schedule.sessions}
                  onSelectSession={setSelectedSession}
                  onQuickToggleSession={handleQuickToggleSession}
                  onDeleteGoal={handleDeleteGoal}
                />
              </div>
            </>
          )}
        </section>
      </main>

      {/* Global Full-Screen Photo Lightbox (dùng chung cho cả Chat AI & Kho Môn học!) */}
      {lightboxPhoto && (
        <div
          onClick={() => setLightboxPhoto(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="rounded-full px-2.5 py-0.5 text-xs font-bold text-white"
                  style={{
                    backgroundColor: lightboxPhoto.subjectColor || "#7c3aed",
                  }}
                >
                  {lightboxPhoto.subjectName}
                </span>
                <span className="text-sm font-bold">{lightboxPhoto.title}</span>
                {lightboxPhoto.scoreValue && (
                  <span className="rounded-full bg-amber-500 px-2 py-0.5 font-mono text-xs font-extrabold text-white">
                    {lightboxPhoto.scoreValue}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-1 items-center justify-center overflow-auto bg-black p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lightboxPhoto.imagePath}
                alt={lightboxPhoto.title}
                className="max-h-[72vh] w-auto rounded-lg object-contain"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 px-4 py-3 text-xs text-slate-300">
              <p className="max-w-2xl">
                {lightboxPhoto.aiSummary || "Ảnh minh chứng gốc"}
              </p>
              {lightboxPhoto.capturedAt && (
                <span className="font-mono text-[11px] text-slate-400">
                  Ngày lưu: {toVNDateParts(lightboxPhoto.capturedAt).dateStr}{" "}
                  {toVNDateParts(lightboxPhoto.capturedAt).timeStr}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <PanicRescheduleDialog
        open={rescheduleModalOpen}
        onClose={() => setRescheduleModalOpen(false)}
        onCompleted={handleRescheduleCompleted}
      />

      <DemoToolkitModal
        open={demoToolkitOpen}
        installPromptEvent={installPromptEvent}
        isStandalonePwa={isStandalonePwa}
        onInstallPwa={handleInstallPwa}
        onClose={() => setDemoToolkitOpen(false)}
        onDemoResetDone={async () => {
          await Promise.all([
            refreshSchedule(),
            refreshMessages(),
            refreshSubjects(),
            refreshMilestones(),
          ]);
          setLatestShortfall(0);
          setLatestAdvice(null);
        }}
        onNotifyToast={showToast}
      />

      <TimetableUploadModal
        open={timetableModalOpen}
        onClose={() => setTimetableModalOpen(false)}
        onSaved={async (summaryMsg) => {
          await Promise.all([refreshSchedule(), refreshSubjects()]);
          showToast(summaryMsg);
        }}
      />

      <SettingsScheduleModal
        open={settingsModalOpen}
        preferences={schedule.preferences}
        fixedBlocks={schedule.fixedBlocks}
        onClose={() => setSettingsModalOpen(false)}
        onUpdated={async (msg) => {
          await refreshSchedule();
          showToast(msg);
        }}
      />

      <SessionDetailModal
        key={selectedSession?.id ?? "closed"}
        session={selectedSession}
        onClose={() => setSelectedSession(null)}
        onUpdated={async (msg) => {
          await refreshSchedule();
          if (msg) showToast(msg);
        }}
        onStartFocus={(sess) => setFocusSession(sess)}
      />

      <FocusSessionModal
        key={focusSession?.id ?? "focus-closed"}
        session={focusSession}
        onClose={() => setFocusSession(null)}
        onCompletedSession={async (sess) => {
          await refreshSchedule();
          showToast(`Tuyệt vời! Bạn đã hoàn thành phiên "${sess.taskTitle}"!`);
        }}
        onAutoRescued={async (msg) => {
          await Promise.all([refreshSchedule(), refreshMessages()]);
          showToast(msg);
        }}
      />
    </div>
  );
}
