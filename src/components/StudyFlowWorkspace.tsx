"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Flame,
  ImagePlus,
  MessageSquareText,
  PanelLeft,
  PanelLeftClose,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { ActivitiesWorkspace } from "@/components/activities/ActivitiesWorkspace";
import { CalendarWorkspace } from "@/components/calendar/CalendarWorkspace";
import { MissedSessionsBanner } from "@/components/calendar/MissedSessionsBanner";
import { OverloadBanner } from "@/components/calendar/OverloadBanner";
import { SessionDetailModal } from "@/components/calendar/SessionDetailModal";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { TimetableUploadModal } from "@/components/chat/TimetableUploadModal";
import { FocusSessionModal } from "@/components/focus/FocusSessionModal";
import {
  PersonaIcon,
  PersonaProvider,
} from "@/components/persona/PersonaProvider";
import {
  PanicRescheduleDialog,
  type OverloadAdviceDTO,
  type RescheduleApiResponse,
} from "@/components/reschedule/PanicRescheduleDialog";
import { RoadmapWorkspace } from "@/components/roadmap/RoadmapWorkspace";
import type { BeforeInstallPromptEvent } from "@/components/settings/DemoToolkitModal";
import {
  SettingsScheduleModal,
  type SettingsModalTab,
} from "@/components/settings/SettingsScheduleModal";
import {
  SubjectsWorkspace,
  type LightboxPhotoPayload,
} from "@/components/subjects/SubjectsWorkspace";
import { ThemeToggleButton } from "@/components/theme/ThemeToggleButton";
import { CommandPalette } from "@/components/workspace/CommandPalette";
import { CreateWorkspaceModal } from "@/components/workspace/CreateWorkspaceModal";
import { OnboardingModal } from "@/components/workspace/OnboardingModal";
import { WorkspaceSwitcher } from "@/components/workspace/WorkspaceSwitcher";
import { BRAND_CONFIG } from "@/config/brand";
import {
  getPersonaConfig,
  PERSONA_TAB_ORDER,
  type PersonaTabKey,
} from "@/config/personas";
import { apiFetch } from "@/lib/http/api-client";
import { toVNDateParts } from "@/lib/scheduler/timezone";
import { isDrlSubjectName } from "@/lib/subjects/drl";
import type {
  ChatMessageDTO,
  CurrentUserSummaryDTO,
  GraduationMilestoneDTO,
  ScheduleSnapshotDTO,
  SessionDTO,
  SubjectDTO,
  WorkspaceSummaryDTO,
} from "@/types/studyflow";

interface StudyFlowWorkspaceProps {
  initialUser: CurrentUserSummaryDTO;
  initialActiveWorkspace: WorkspaceSummaryDTO;
  initialWorkspaces: WorkspaceSummaryDTO[];
  maxWorkspaces: number;
  initialSchedule: ScheduleSnapshotDTO;
  initialMessages: ChatMessageDTO[];
  initialSubjects: SubjectDTO[];
  initialMilestones: GraduationMilestoneDTO[];
}

export function StudyFlowWorkspace({
  initialUser,
  initialActiveWorkspace,
  initialWorkspaces,
  maxWorkspaces,
  initialSchedule,
  initialMessages,
  initialSubjects,
  initialMilestones,
}: StudyFlowWorkspaceProps) {
  const router = useRouter();

  const [user, setUser] = useState<CurrentUserSummaryDTO>(initialUser);
  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceSummaryDTO>(
    initialActiveWorkspace
  );
  const [workspaces, setWorkspaces] =
    useState<WorkspaceSummaryDTO[]>(initialWorkspaces);
  const [switchingWorkspace, setSwitchingWorkspace] = useState(false);

  const [schedule, setSchedule] =
    useState<ScheduleSnapshotDTO>(initialSchedule);
  const [messages, setMessages] = useState<ChatMessageDTO[]>(initialMessages);
  const [subjects, setSubjects] = useState<SubjectDTO[]>(initialSubjects);
  const [milestones, setMilestones] =
    useState<GraduationMilestoneDTO[]>(initialMilestones);

  const [rightView, setRightView] = useState<PersonaTabKey>("calendar");
  const [mobileTab, setMobileTab] = useState<"chat" | PersonaTabKey>("chat");
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(
    null
  );
  const [lightboxPhoto, setLightboxPhoto] =
    useState<LightboxPhotoPayload | null>(null);

  const [selectedSession, setSelectedSession] = useState<SessionDTO | null>(
    null
  );
  const [focusSession, setFocusSession] = useState<SessionDTO | null>(null);
  const [timetableModalOpen, setTimetableModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] =
    useState<SettingsModalTab>("fixed");
  const [createWorkspaceOpen, setCreateWorkspaceOpen] = useState(false);
  const [rescheduleModalOpen, setRescheduleModalOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [desktopChatOpen, setDesktopChatOpen] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // Global Ctrl+K (Command Palette) & Ctrl+J (Toggle AI Sidebar) shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setDesktopChatOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const [installPromptEvent, setInstallPromptEvent] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalonePwa, setIsStandalonePwa] = useState(false);

  const [latestShortfall, setLatestShortfall] = useState<number>(0);
  const [latestAdvice, setLatestAdvice] = useState<OverloadAdviceDTO | null>(
    null
  );
  const [overloadBannerDismissed, setOverloadBannerDismissed] = useState(false);
  const [externalPrompt, setExternalPrompt] = useState<{
    id: number;
    text: string;
  } | null>(null);

  const persona = useMemo(
    () => getPersonaConfig(activeWorkspace.persona),
    [activeWorkspace.persona]
  );

  // Sync SSR props if Next router refreshes into a different workspace
  useEffect(() => {
    setUser(initialUser);
    setActiveWorkspace(initialActiveWorkspace);
    setWorkspaces(initialWorkspaces);
    setSchedule(initialSchedule);
    setMessages(initialMessages);
    setSubjects(initialSubjects);
    setMilestones(initialMilestones);
  }, [
    initialUser,
    initialActiveWorkspace,
    initialWorkspaces,
    initialSchedule,
    initialMessages,
    initialSubjects,
    initialMilestones,
  ]);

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
  }, [initialSchedule.sessions, initialSubjects]);

  const showToast = useCallback((text: string) => {
    setToast(text);
    setTimeout(() => {
      setToast((curr) => (curr === text ? null : curr));
    }, 4500);
  }, []);

  const refreshSchedule = useCallback(async () => {
    try {
      const data = await apiFetch<ScheduleSnapshotDTO>("/api/schedule", {
        cache: "no-store",
      });
      setSchedule(data);
    } catch {
      // Ignore silent refresh failures
    }
  }, []);

  const refreshMessages = useCallback(async () => {
    try {
      const data = await apiFetch<{ messages: ChatMessageDTO[] }>("/api/chat", {
        cache: "no-store",
      });
      setMessages(data.messages);
    } catch {
      // Ignore silent refresh failures
    }
  }, []);

  const refreshSubjects = useCallback(async () => {
    try {
      const data = await apiFetch<{ subjects: SubjectDTO[] }>("/api/subjects", {
        cache: "no-store",
      });
      setSubjects(data.subjects);
    } catch {
      // Ignore silent refresh failures
    }
  }, []);

  const refreshMilestones = useCallback(async () => {
    try {
      const data = await apiFetch<{
        milestones: GraduationMilestoneDTO[];
      }>("/api/graduation", { cache: "no-store" });
      setMilestones(data.milestones);
    } catch {
      // Ignore silent refresh failures
    }
  }, []);

  const resetLocalWorkspaceUiState = useCallback(() => {
    setSelectedSubjectId(null);
    setSelectedSession(null);
    setFocusSession(null);
    setLightboxPhoto(null);
    setLatestShortfall(0);
    setLatestAdvice(null);
    setOverloadBannerDismissed(false);
    setExternalPrompt(null);
  }, []);

  const reloadAllWorkspaceData = useCallback(async () => {
    await Promise.all([
      refreshSchedule(),
      refreshMessages(),
      refreshSubjects(),
      refreshMilestones(),
    ]);
  }, [
    refreshMessages,
    refreshMilestones,
    refreshSchedule,
    refreshSubjects,
  ]);

  const handleSwitchWorkspace = useCallback(
    async (targetWorkspaceId: string) => {
      if (targetWorkspaceId === activeWorkspace.id) return;
      setSwitchingWorkspace(true);
      try {
        await apiFetch("/api/workspaces/switch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ workspaceId: targetWorkspaceId }),
          fallbackErrorMessage: "Không thể chuyển đổi không gian làm việc.",
        });

        const nextWs = workspaces.find((w) => w.id === targetWorkspaceId);
        if (nextWs) {
          setActiveWorkspace(nextWs);
        }
        resetLocalWorkspaceUiState();
        await reloadAllWorkspaceData();
        router.refresh();
        if (nextWs) {
          showToast(
            `Đã chuyển sang "${nextWs.name}" (${getPersonaConfig(nextWs.persona).name}).`
          );
        }
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : "Không thể chuyển không gian làm việc."
        );
      } finally {
        setSwitchingWorkspace(false);
      }
    },
    [
      activeWorkspace.id,
      reloadAllWorkspaceData,
      resetLocalWorkspaceUiState,
      router,
      showToast,
      workspaces,
    ]
  );

  const handleLogout = useCallback(async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } finally {
      window.location.href = "/login";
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

  const tabCounts: Record<PersonaTabKey, number | null> = {
    calendar: null,
    subjects: academicSubjects.length,
    activities: (drlSubject?.items.length ?? 0) > 0 ? drlSubject!.items.length : null,
    roadmap: null,
  };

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
      showToast(`Đang cài đặt ${BRAND_CONFIG.appName} lên thiết bị của bạn!`);
    }
  }, [installPromptEvent, showToast]);

  const handleQuickToggleSession = useCallback(
    async (session: SessionDTO) => {
      const nextStatus =
        session.status === "completed" ? "scheduled" : "completed";
      try {
        await apiFetch(`/api/sessions/${session.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        });
        await refreshSchedule();
        showToast(
          nextStatus === "completed"
            ? `Đã hoàn thành "${session.taskTitle}"!`
            : `Đã mở lại "${session.taskTitle}".`
        );
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : "Không thể cập nhật phiên."
        );
      }
    },
    [refreshSchedule, showToast]
  );

  const handleDeleteGoal = useCallback(
    async (goalId: string) => {
      try {
        await apiFetch(`/api/goals/${goalId}`, { method: "DELETE" });
        await refreshSchedule();
        showToast("Đã xóa mục tiêu và các phiên liên quan.");
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : "Không thể xóa mục tiêu."
        );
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
    setDesktopChatOpen(true);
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
      try {
        await apiFetch("/api/schedule/reschedule", {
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
        await Promise.all([refreshSchedule(), refreshMessages()]);
        showToast(
          `Đã chốt lịch "${event.title}" (${event.dateStr}) & tự dời các phiên trùng!`
        );
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : "Không thể chốt lịch sự kiện."
        );
      }
    },
    [refreshMessages, refreshSchedule, showToast]
  );

  const atRiskGoals = schedule.goals.filter((g) => g.status === "at_risk");
  const showOnboarding = user.onboardingCompletedAt === null;

  return (
    <PersonaProvider
      activeWorkspace={activeWorkspace}
      workspaces={workspaces}
      user={user}
      maxWorkspaces={maxWorkspaces}
    >
      <div className="flex h-dvh flex-col overflow-hidden bg-[var(--background)] text-[var(--foreground)]">
        {/* Precision Utility Top Bar (2026 Calm SaaS — z-40 keeps dropdowns cleanly above main & sticky calendar headers) */}
        <header className="relative z-40 flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--card)]/90 px-3.5 py-2 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-2">
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[var(--primary-foreground)] shadow-xs transition-colors"
              style={{ backgroundColor: "var(--primary)" }}
            >
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="hidden items-center gap-2 xl:flex">
              <h1 className="text-[15px] font-extrabold tracking-tight text-[var(--foreground)]">
                {BRAND_CONFIG.appName}
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200/80 bg-emerald-50/80 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                {persona.header.zeroConflictLabel}
              </span>
            </div>

            <WorkspaceSwitcher
              user={user}
              activeWorkspace={activeWorkspace}
              workspaces={workspaces}
              maxWorkspaces={maxWorkspaces}
              switching={switchingWorkspace}
              onSwitchWorkspace={handleSwitchWorkspace}
              onOpenCreateModal={() => setCreateWorkspaceOpen(true)}
              onOpenWorkspaceSettings={() => {
                setSettingsInitialTab("workspace");
                setSettingsModalOpen(true);
              }}
              onLogout={handleLogout}
            />

            <button
              type="button"
              onClick={() => setDesktopChatOpen((prev) => !prev)}
              title={
                desktopChatOpen
                  ? "Thu gọn khung AI Chat để xem rộng (Ctrl+J)"
                  : "Mở lại khung AI Chat (Ctrl+J)"
              }
              aria-label="Ẩn hoặc hiện khung AI Chat"
              className={`hidden items-center gap-1.5 rounded-xl border px-2 py-1.5 text-xs font-semibold transition lg:inline-flex ${
                desktopChatOpen
                  ? "border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
                  : "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
              }`}
            >
              {desktopChatOpen ? (
                <PanelLeftClose className="h-3.5 w-3.5" />
              ) : (
                <>
                  <PanelLeft className="h-3.5 w-3.5" />
                  <span className="hidden xl:inline">Mở AI</span>
                </>
              )}
            </button>
          </div>

          {/* Desktop Right-Pane Mode Switcher with Framer Motion Sliding Pill */}
          <nav
            aria-label="Điều hướng module"
            className="hidden items-center rounded-xl border border-[var(--border)] bg-[var(--muted)] p-0.5 text-xs lg:inline-flex"
          >
            {PERSONA_TAB_ORDER.map((tabKey) => {
              const tab = persona.tabs[tabKey];
              const count = tabCounts[tabKey];
              const active = rightView === tabKey;
              return (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => {
                    if (tabKey === "subjects") setSelectedSubjectId(null);
                    setRightView(tabKey);
                  }}
                  title={tab.subtitle}
                  className={`relative inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                    active
                      ? tab.activeClass
                      : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="desktop-active-tab-pill"
                      transition={{ type: "spring", stiffness: 520, damping: 36 }}
                      className="absolute inset-0 rounded-lg border border-[var(--border)] bg-[var(--card)] shadow-2xs"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-1.5">
                    <PersonaIcon name={tab.icon} className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                    {count !== null && (
                      <span className="font-mono text-[11px] opacity-75">
                        ({count})
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Compact Top Actions + Command Palette Trigger (Desktop Ctrl+K & Mobile Touch) */}
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              title="Mở Bảng lệnh nhanh (Ctrl+K / ⌘K)"
              aria-label="Mở Bảng lệnh nhanh"
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Lệnh nhanh</span>
              <kbd className="hidden rounded-md border border-[var(--border)] bg-[var(--card)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--muted-foreground)] sm:inline-block">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setRescheduleModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-rose-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:opacity-95"
              title={persona.header.rescheduleTitle}
            >
              <Flame className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {persona.header.rescheduleLabel}
              </span>
            </button>

            {persona.modules.showTimetableOcr && (
              <button
                type="button"
                onClick={() => setTimetableModalOpen(true)}
                className="hidden items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs font-semibold text-[var(--foreground)]/85 transition hover:bg-[var(--muted)] md:inline-flex"
                title={persona.header.timetableTitle}
              >
                <ImagePlus className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                <span className="hidden 2xl:inline">
                  {persona.header.timetableLabel}
                </span>
              </button>
            )}

            <ThemeToggleButton />

            <button
              type="button"
              onClick={() => {
                setSettingsInitialTab("fixed");
                setSettingsModalOpen(true);
              }}
              className="inline-flex items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--card)] p-1.5 text-[var(--muted-foreground)] transition hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
              title="Trung tâm Cài đặt: Lịch cố định, Giờ nghỉ, Thông báo PWA, AI & Không gian"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Tactile Toast Feedback (positioned cleanly above Mobile Bottom Bar) */}
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.18 }}
              className="fixed bottom-20 right-4 z-50 max-w-sm rounded-xl border border-white/10 bg-zinc-900/95 px-4 py-2.5 text-xs font-medium text-zinc-50 shadow-xl backdrop-blur-md lg:bottom-5 dark:bg-zinc-100/95 dark:text-zinc-950"
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main Split-View Workspace (collapsible AI Chat on desktop for full-width breathing room) */}
        <main
          key={activeWorkspace.id}
          className={`grid min-h-0 flex-1 grid-cols-1 ${
            desktopChatOpen
              ? "lg:grid-cols-[380px_1fr] xl:grid-cols-[400px_1fr]"
              : "lg:grid-cols-1"
          }`}
        >
          <section
            className={`min-h-0 border-r border-[var(--border)] ${
              mobileTab === "chat"
                ? desktopChatOpen
                  ? "block"
                  : "block lg:hidden"
                : desktopChatOpen
                ? "hidden lg:block"
                : "hidden"
            }`}
          >
            <ChatPanel
              messages={messages}
              onMessagesChange={setMessages}
              onScheduleMutated={async () => {
                await refreshSchedule();
                setOverloadBannerDismissed(false);
                showToast(persona.chat.scheduleUpdatedToast);
              }}
              onSubjectsMutated={async () => {
                await refreshSubjects();
                showToast(persona.chat.vaultUpdatedToast);
              }}
              onOpenSubject={handleOpenSubjectFromChat}
              onOpenLightbox={setLightboxPhoto}
              onCommitWhatIfEvent={handleCommitWhatIfEvent}
              externalPrompt={externalPrompt}
              onCollapse={() => setDesktopChatOpen(false)}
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
                  onRefreshSubjects={refreshSubjects}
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

        {/* Mobile PWA Bottom Navigation Bar (thumb-friendly, never covers Chat Composer) */}
        <nav
          aria-label="Điều hướng di động"
          className="grid shrink-0 grid-cols-5 border-t border-[var(--border)] bg-[var(--card)]/95 px-1.5 pt-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden"
        >
          <button
            type="button"
            onClick={() => setMobileTab("chat")}
            className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition-colors ${
              mobileTab === "chat"
                ? "text-[var(--accent-text)]"
                : "text-[var(--muted-foreground)]"
            }`}
          >
            {mobileTab === "chat" && (
              <motion.span
                layoutId="mobile-active-tab-pill"
                transition={{ type: "spring", stiffness: 520, damping: 36 }}
                className="absolute inset-0 rounded-xl bg-[var(--accent-soft)]"
              />
            )}
            <MessageSquareText className="relative z-10 h-4 w-4" />
            <span className="relative z-10 leading-none">AI</span>
          </button>

          {PERSONA_TAB_ORDER.map((tabKey) => {
            const tab = persona.tabs[tabKey];
            const active = mobileTab === tabKey;
            return (
              <button
                key={tabKey}
                type="button"
                onClick={() => {
                  if (tabKey === "subjects") setSelectedSubjectId(null);
                  setRightView(tabKey);
                  setMobileTab(tabKey);
                }}
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition-colors ${
                  active
                    ? tab.activeClass
                    : "text-[var(--muted-foreground)]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-active-tab-pill"
                    transition={{ type: "spring", stiffness: 520, damping: 36 }}
                    className="absolute inset-0 rounded-xl bg-[var(--muted)]"
                  />
                )}
                <PersonaIcon name={tab.icon} className="relative z-10 h-4 w-4" />
                <span className="relative z-10 leading-none">
                  {tab.mobileLabel}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Global Full-Screen Photo Lightbox */}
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

        {/* First-Time Onboarding Modal */}
        <OnboardingModal
          open={showOnboarding}
          user={user}
          activeWorkspace={activeWorkspace}
          onCompleted={async (payload) => {
            setUser(payload.user);
            setActiveWorkspace(payload.activeWorkspace);
            setWorkspaces(payload.workspaces);
            resetLocalWorkspaceUiState();
            await reloadAllWorkspaceData();
            router.refresh();
            showToast(
              `Đã sẵn sàng với vai trò ${getPersonaConfig(payload.activeWorkspace.persona).name}!`
            );
          }}
        />

        {/* Create New Workspace Modal */}
        <CreateWorkspaceModal
          open={createWorkspaceOpen}
          onClose={() => setCreateWorkspaceOpen(false)}
          onCreated={async (payload) => {
            setActiveWorkspace(payload.workspace);
            setWorkspaces(payload.workspaces);
            resetLocalWorkspaceUiState();
            await reloadAllWorkspaceData();
            router.refresh();
            showToast(
              `Đã tạo & chuyển sang "${payload.workspace.name}" (${getPersonaConfig(payload.workspace.persona).name})!`
            );
          }}
        />

        {/* Modals */}
        <PanicRescheduleDialog
          open={rescheduleModalOpen}
          onClose={() => setRescheduleModalOpen(false)}
          onCompleted={handleRescheduleCompleted}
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
          initialTab={settingsInitialTab}
          preferences={schedule.preferences}
          fixedBlocks={schedule.fixedBlocks}
          activeWorkspace={activeWorkspace}
          workspacesCount={workspaces.length}
          installPromptEvent={installPromptEvent}
          isStandalonePwa={isStandalonePwa}
          onInstallPwa={handleInstallPwa}
          onSampleResetDone={async () => {
            await reloadAllWorkspaceData();
            setLatestShortfall(0);
            setLatestAdvice(null);
          }}
          onNotifyToast={showToast}
          onClose={() => setSettingsModalOpen(false)}
          onUpdated={async (msg) => {
            await refreshSchedule();
            showToast(msg);
          }}
          onWorkspaceUpdated={async (payload) => {
            setActiveWorkspace(payload.workspace);
            setWorkspaces(payload.workspaces);
            await Promise.all([refreshSchedule(), refreshMilestones()]);
            router.refresh();
            showToast(
              `Đã cập nhật Workspace "${payload.workspace.name}" (${getPersonaConfig(payload.workspace.persona).name}).`
            );
          }}
          onWorkspaceDeleted={async (payload) => {
            setActiveWorkspace(payload.fallbackWorkspace);
            setWorkspaces(payload.workspaces);
            resetLocalWorkspaceUiState();
            await reloadAllWorkspaceData();
            router.refresh();
            showToast(
              `Đã xóa Workspace và chuyển về "${payload.fallbackWorkspace.name}".`
            );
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
            showToast(`Đã hoàn thành phiên "${sess.taskTitle}".`);
          }}
          onAutoRescued={async (msg) => {
            await Promise.all([refreshSchedule(), refreshMessages()]);
            showToast(msg);
          }}
        />

        <CommandPalette
          open={commandPaletteOpen}
          onClose={() => setCommandPaletteOpen(false)}
          persona={persona}
          activeWorkspace={activeWorkspace}
          workspaces={workspaces}
          maxWorkspaces={maxWorkspaces}
          chatSidebarOpen={desktopChatOpen}
          onToggleChatSidebar={() => setDesktopChatOpen((prev) => !prev)}
          onNavigateTab={(tab) => {
            if (tab === "chat") {
              setDesktopChatOpen(true);
              setMobileTab("chat");
              return;
            }
            if (tab === "subjects") setSelectedSubjectId(null);
            setRightView(tab);
            setMobileTab(tab);
          }}
          onOpenReschedule={() => setRescheduleModalOpen(true)}
          onOpenTimetableOcr={() => setTimetableModalOpen(true)}
          onOpenDemoToolkit={() => {
            setSettingsInitialTab("notifications");
            setSettingsModalOpen(true);
          }}
          onOpenSettings={(tab) => {
            setSettingsInitialTab(tab ?? "fixed");
            setSettingsModalOpen(true);
          }}
          onOpenCreateWorkspace={() => setCreateWorkspaceOpen(true)}
          onSwitchWorkspace={(id) => void handleSwitchWorkspace(id)}
          onAskAiPrompt={(prompt) => {
            setDesktopChatOpen(true);
            handleAskAiPrompt(prompt);
          }}
        />
      </div>
    </PersonaProvider>
  );
}
