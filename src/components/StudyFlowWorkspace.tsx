"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Flame,
  ImagePlus,
  LayoutDashboard,
  MessageSquareText,
  PanelLeft,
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
import { OverviewWorkspace } from "@/components/overview/OverviewWorkspace";
import { PersonaIcon, PersonaProvider } from "@/components/persona/PersonaProvider";
import { useEscapeKey } from "@/hooks/useEscapeKey";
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
import { ProgressiveBlur } from "@/components/ui/ProgressiveBlur";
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
  FixedBlockDTO,
  GraduationMilestoneDTO,
  ScheduleSnapshotDTO,
  SessionDTO,
  SubjectDTO,
  SubjectItemDTO,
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

  const [rightView, setRightView] = useState<"overview" | PersonaTabKey>("overview");
  const [mobileTab, setMobileTab] = useState<"chat" | "overview" | PersonaTabKey>("chat");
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

  useEscapeKey(Boolean(lightboxPhoto), () => setLightboxPhoto(null));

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

  const activeWorkspaceIdRef = useRef<string>(initialActiveWorkspace.id);
  const lastSsrWorkspaceIdRef = useRef<string>(initialActiveWorkspace.id);

  // Sync SSR props only when Next router actually navigates/refreshes into a different SSR workspace
  useEffect(() => {
    if (initialActiveWorkspace.id === lastSsrWorkspaceIdRef.current) return;
    lastSsrWorkspaceIdRef.current = initialActiveWorkspace.id;
    activeWorkspaceIdRef.current = initialActiveWorkspace.id;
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

  const refreshSchedule = useCallback(async (targetWorkspaceId?: string) => {
    const wsId = targetWorkspaceId ?? activeWorkspaceIdRef.current;
    try {
      const data = await apiFetch<ScheduleSnapshotDTO>("/api/schedule", {
        cache: "no-store",
        headers: { "x-workspace-id": wsId },
      });
      if (activeWorkspaceIdRef.current === wsId) {
        setSchedule(data);
      }
    } catch {
      // Ignore silent refresh failures
    }
  }, []);

  const refreshMessages = useCallback(async (targetWorkspaceId?: string) => {
    const wsId = targetWorkspaceId ?? activeWorkspaceIdRef.current;
    try {
      const data = await apiFetch<{ messages: ChatMessageDTO[] }>("/api/chat", {
        cache: "no-store",
        headers: { "x-workspace-id": wsId },
      });
      if (activeWorkspaceIdRef.current === wsId) {
        setMessages(data.messages);
      }
    } catch {
      // Ignore silent refresh failures
    }
  }, []);

  const refreshSubjects = useCallback(async (targetWorkspaceId?: string) => {
    const wsId = targetWorkspaceId ?? activeWorkspaceIdRef.current;
    try {
      const data = await apiFetch<{ subjects: SubjectDTO[] }>("/api/subjects", {
        cache: "no-store",
        headers: { "x-workspace-id": wsId },
      });
      if (activeWorkspaceIdRef.current === wsId) {
        setSubjects(data.subjects);
      }
    } catch {
      // Ignore silent refresh failures
    }
  }, []);

  const refreshMilestones = useCallback(async (targetWorkspaceId?: string) => {
    const wsId = targetWorkspaceId ?? activeWorkspaceIdRef.current;
    try {
      const data = await apiFetch<{
        milestones: GraduationMilestoneDTO[];
      }>("/api/graduation", {
        cache: "no-store",
        headers: { "x-workspace-id": wsId },
      });
      if (activeWorkspaceIdRef.current === wsId) {
        setMilestones(data.milestones);
      }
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

  const reloadAllWorkspaceData = useCallback(
    async (targetWorkspaceId?: string) => {
      const wsId = targetWorkspaceId ?? activeWorkspaceIdRef.current;
      await Promise.all([
        refreshSchedule(wsId),
        refreshMessages(wsId),
        refreshSubjects(wsId),
        refreshMilestones(wsId),
      ]);
    },
    [
      refreshMessages,
      refreshMilestones,
      refreshSchedule,
      refreshSubjects,
    ]
  );

  const handleSwitchWorkspace = useCallback(
    async (targetWorkspaceId: string) => {
      if (targetWorkspaceId === activeWorkspace.id) return;
      const prevWorkspace = activeWorkspace;
      const prevSchedule = schedule;
      const prevMessages = messages;
      const prevSubjects = subjects;
      const prevMilestones = milestones;
      const nextWs = workspaces.find((w) => w.id === targetWorkspaceId);

      setSwitchingWorkspace(true);
      activeWorkspaceIdRef.current = targetWorkspaceId;
      if (nextWs) {
        setActiveWorkspace(nextWs);
      }
      // Immediately clear stale workspace content so data never leaks across personas
      resetLocalWorkspaceUiState();
      setMessages([]);
      setSubjects([]);
      setMilestones([]);

      try {
        await apiFetch("/api/workspaces/switch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ workspaceId: targetWorkspaceId }),
          fallbackErrorMessage: "Không thể chuyển đổi không gian làm việc.",
        });

        await reloadAllWorkspaceData(targetWorkspaceId);
        if (nextWs) {
          showToast(
            `Đã chuyển sang "${nextWs.name}" (${getPersonaConfig(nextWs.persona).name}).`
          );
        }
      } catch (err) {
        activeWorkspaceIdRef.current = prevWorkspace.id;
        setActiveWorkspace(prevWorkspace);
        setSchedule(prevSchedule);
        setMessages(prevMessages);
        setSubjects(prevSubjects);
        setMilestones(prevMilestones);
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
      activeWorkspace,
      messages,
      milestones,
      reloadAllWorkspaceData,
      resetLocalWorkspaceUiState,
      schedule,
      showToast,
      subjects,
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
      const wsId = activeWorkspaceIdRef.current;

      // Optimistic update for instant feel
      setSchedule((prev) => ({
        ...prev,
        sessions: prev.sessions.map((s) =>
          s.id === session.id ? { ...s, status: nextStatus } : s
        ),
      }));
      showToast(
        nextStatus === "completed"
          ? `Đã hoàn thành "${session.taskTitle}"!`
          : `Đã mở lại "${session.taskTitle}".`
      );

      try {
        await apiFetch(`/api/sessions/${session.id}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "x-workspace-id": wsId,
          },
          body: JSON.stringify({ status: nextStatus }),
        });
      } catch (err) {
        if (activeWorkspaceIdRef.current === wsId) {
          setSchedule((prev) => ({
            ...prev,
            sessions: prev.sessions.map((s) =>
              s.id === session.id ? { ...s, status: session.status } : s
            ),
          }));
        }
        showToast(
          err instanceof Error ? err.message : "Không thể cập nhật phiên."
        );
      }
    },
    [showToast]
  );

  const handleDeleteGoal = useCallback(
    async (goalId: string) => {
      const wsId = activeWorkspaceIdRef.current;
      const prevSchedule = schedule;

      // Optimistic removal
      setSchedule((prev) => ({
        ...prev,
        goals: prev.goals.filter((g) => g.id !== goalId),
        tasks: prev.tasks.filter((t) => t.goalId !== goalId),
        sessions: prev.sessions.filter((s) => s.goalId !== goalId),
      }));
      showToast("Đã xóa mục tiêu và các phiên liên quan.");

      try {
        await apiFetch(`/api/goals/${goalId}`, {
          method: "DELETE",
          headers: { "x-workspace-id": wsId },
        });
      } catch (err) {
        if (activeWorkspaceIdRef.current === wsId) {
          setSchedule(prevSchedule);
        }
        showToast(
          err instanceof Error ? err.message : "Không thể xóa mục tiêu."
        );
      }
    },
    [schedule, showToast]
  );

  const handleUpsertSubject = useCallback((newSubject: SubjectDTO) => {
    setSubjects((prev) => {
      const exists = prev.some((s) => s.id === newSubject.id);
      if (exists) {
        return prev.map((s) => (s.id === newSubject.id ? newSubject : s));
      }
      return [...prev, newSubject];
    });
  }, []);

  const handlePatchSubjectLocal = useCallback(
    (subjectId: string, patch: Partial<SubjectDTO>) => {
      setSubjects((prev) =>
        prev.map((s) => (s.id === subjectId ? { ...s, ...patch } : s))
      );
    },
    []
  );

  const handlePatchItemLocal = useCallback(
    (subjectId: string, itemId: string, patch: Partial<SubjectItemDTO>) => {
      setSubjects((prev) =>
        prev.map((s) => {
          if (s.id !== subjectId) return s;
          return {
            ...s,
            items: s.items.map((item) =>
              item.id === itemId ? { ...item, ...patch } : item
            ),
          };
        })
      );
    },
    []
  );

  const handleDeleteSubjectOptimistic = useCallback(
    async (subject: SubjectDTO) => {
      const wsId = activeWorkspaceIdRef.current;
      const prevSubjects = subjects;
      const prevSelectedId = selectedSubjectId;

      setSubjects((prev) => prev.filter((s) => s.id !== subject.id));
      if (selectedSubjectId === subject.id) {
        setSelectedSubjectId(null);
      }
      showToast(`Đã xóa "${subject.name}".`);

      try {
        await apiFetch(`/api/subjects/${subject.id}`, {
          method: "DELETE",
          headers: { "x-workspace-id": wsId },
        });
      } catch (err) {
        if (activeWorkspaceIdRef.current === wsId) {
          setSubjects(prevSubjects);
          setSelectedSubjectId(prevSelectedId);
        }
        throw err;
      }
    },
    [selectedSubjectId, showToast, subjects]
  );

  const handleAddItemOptimistic = useCallback(
    (subjectId: string, item: SubjectItemDTO, fallbackSubject?: SubjectDTO) => {
      setSubjects((prev) => {
        const hasSubject = prev.some((s) => s.id === subjectId);
        const list =
          hasSubject || !fallbackSubject ? prev : [...prev, fallbackSubject];
        return list.map((s) => {
          if (s.id !== subjectId) return s;
          const nextItems = [item, ...s.items.filter((i) => i.id !== item.id)];
          return {
            ...s,
            items: nextItems,
            counts: {
              total: nextItems.length,
              bonusPoints: nextItems.filter((i) => i.category === "bonus_point")
                .length,
              photos: nextItems.filter((i) => Boolean(i.imagePath)).length,
            },
          };
        });
      });
    },
    []
  );

  const handleDeleteItemOptimistic = useCallback(
    async (subjectId: string, itemId: string) => {
      const wsId = activeWorkspaceIdRef.current;
      const prevSubjects = subjects;

      setSubjects((prev) =>
        prev.map((s) => {
          if (s.id !== subjectId) return s;
          const nextItems = s.items.filter((i) => i.id !== itemId);
          return {
            ...s,
            items: nextItems,
            counts: {
              total: nextItems.length,
              bonusPoints: nextItems.filter((i) => i.category === "bonus_point")
                .length,
              photos: nextItems.filter((i) => Boolean(i.imagePath)).length,
            },
          };
        })
      );
      showToast("Đã xóa mục khỏi kho.");

      try {
        await apiFetch(`/api/subjects/items/${itemId}`, {
          method: "DELETE",
          headers: { "x-workspace-id": wsId },
        });
      } catch (err) {
        if (activeWorkspaceIdRef.current === wsId) {
          setSubjects(prevSubjects);
        }
        throw err;
      }
    },
    [showToast, subjects]
  );

  const handleFixedBlockAdded = useCallback(
    (block: FixedBlockDTO, msg: string) => {
      setSchedule((prev) => ({
        ...prev,
        fixedBlocks: [...prev.fixedBlocks, block],
      }));
      showToast(msg);
    },
    [showToast]
  );

  const handleDeleteFixedBlockOptimistic = useCallback(
    async (block: FixedBlockDTO) => {
      const wsId = activeWorkspaceIdRef.current;
      const prevBlocks = schedule.fixedBlocks;

      setSchedule((prev) => ({
        ...prev,
        fixedBlocks: prev.fixedBlocks.filter((b) => b.id !== block.id),
      }));
      showToast(`Đã xóa khung giờ "${block.title}".`);

      try {
        await apiFetch(`/api/fixed-blocks?id=${encodeURIComponent(block.id)}`, {
          method: "DELETE",
          headers: { "x-workspace-id": wsId },
          fallbackErrorMessage: "Không thể xóa khung giờ cố định.",
        });
      } catch (err) {
        if (activeWorkspaceIdRef.current === wsId) {
          setSchedule((prev) => ({ ...prev, fixedBlocks: prevBlocks }));
        }
        throw err;
      }
    },
    [schedule.fixedBlocks, showToast]
  );

  const handleDeleteSessionOptimistic = useCallback(
    async (session: SessionDTO) => {
      const wsId = activeWorkspaceIdRef.current;
      const prevSessions = schedule.sessions;

      setSchedule((prev) => ({
        ...prev,
        sessions: prev.sessions.filter((s) => s.id !== session.id),
      }));
      showToast("Đã xóa phiên học khỏi lịch.");

      try {
        await apiFetch(`/api/sessions/${session.id}`, {
          method: "DELETE",
          headers: { "x-workspace-id": wsId },
          fallbackErrorMessage: "Không thể xóa phiên học.",
        });
      } catch (err) {
        if (activeWorkspaceIdRef.current === wsId) {
          setSchedule((prev) => ({ ...prev, sessions: prevSessions }));
        }
        showToast(
          err instanceof Error ? err.message : "Không thể xóa phiên học."
        );
      }
    },
    [schedule.sessions, showToast]
  );

  const handleClearChatOptimistic = useCallback(async () => {
    const wsId = activeWorkspaceIdRef.current;
    const prevMessages = messages;

    setMessages([]);
    showToast("Đã xóa lịch sử trò chuyện.");

    try {
      await apiFetch("/api/chat", {
        method: "DELETE",
        headers: { "x-workspace-id": wsId },
      });
    } catch (err) {
      if (activeWorkspaceIdRef.current === wsId) {
        setMessages(prevMessages);
      }
      throw err;
    }
  }, [messages, showToast]);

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

            {!desktopChatOpen && (
              <button
                type="button"
                onClick={() => setDesktopChatOpen(true)}
                title="Mở lại khung AI Chat (Ctrl+J)"
                aria-label="Mở khung AI Chat"
                className="hidden items-center gap-1.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-text)] transition hover:opacity-90 lg:inline-flex"
              >
                <PanelLeft className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">Mở AI</span>
              </button>
            )}
          </div>

          {/* Desktop Right-Pane Mode Switcher with Framer Motion Sliding Pill */}
          <nav
            aria-label="Điều hướng module"
            className="hidden items-center rounded-xl border border-[var(--border)] bg-[var(--muted)] p-0.5 text-xs lg:inline-flex"
          >
            <button
              type="button"
              onClick={() => {
                setRightView("overview");
                if (mobileTab !== "chat") setMobileTab("overview");
              }}
              title="Tổng quan nhịp làm việc, tải lịch và chỉ số hôm nay"
              className={`relative inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                rightView === "overview"
                  ? "text-[var(--accent-text)]"
                  : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              }`}
            >
              {rightView === "overview" && (
                <motion.span
                  layoutId="desktop-active-tab-pill"
                  transition={{ type: "spring", stiffness: 520, damping: 36 }}
                  className="absolute inset-0 rounded-lg border border-[var(--border)] bg-[var(--card)] shadow-2xs"
                />
              )}
              <span className="relative z-10 inline-flex items-center gap-1.5">
                <LayoutDashboard className="h-3.5 w-3.5" />
                <span>Tổng quan</span>
              </span>
            </button>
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
                    if (mobileTab !== "chat") setMobileTab(tabKey);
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
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] px-2 py-1.5 text-xs font-semibold text-[var(--foreground)]/85 transition hover:bg-[var(--muted)] sm:px-2.5"
                title={persona.header.timetableTitle}
                aria-label={persona.header.timetableTitle}
              >
                <ImagePlus className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                <span className="hidden 2xl:inline">
                  {persona.header.timetableLabel}
                </span>
              </button>
            )}

            {user.role === "admin" && (
              <Link
                href="/admin"
                title="Mở bảng điều khiển Admin Telemetry (/admin)"
                className="hidden items-center gap-1.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-text)] transition hover:opacity-90 sm:inline-flex"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span className="hidden 2xl:inline">Admin</span>
              </Link>
            )}

            <button
              type="button"
              onClick={() => {
                setRightView("overview");
                setMobileTab("overview");
              }}
              title="Mở Tổng quan Soft Bento"
              aria-label="Mở Tổng quan"
              className={`inline-flex items-center justify-center rounded-xl border p-1.5 transition lg:hidden ${
                mobileTab === "overview"
                  ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                  : "border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)]"
              }`}
            >
              <LayoutDashboard className="h-4 w-4" />
            </button>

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
              workspaceId={activeWorkspace.id}
              loadingHistory={switchingWorkspace}
              messages={messages}
              onMessagesChange={setMessages}
              onScheduleSnapshotReceived={(snapshot) => {
                setSchedule(snapshot);
                setOverloadBannerDismissed(false);
                showToast(persona.chat.scheduleUpdatedToast);
              }}
              onSubjectsSnapshotReceived={(nextSubjects) => {
                setSubjects(nextSubjects);
                showToast(persona.chat.vaultUpdatedToast);
              }}
              onScheduleMutated={async () => {
                await refreshSchedule();
                setOverloadBannerDismissed(false);
                showToast(persona.chat.scheduleUpdatedToast);
              }}
              onSubjectsMutated={async () => {
                await refreshSubjects();
                showToast(persona.chat.vaultUpdatedToast);
              }}
              onClearChatOptimistic={handleClearChatOptimistic}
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
            {rightView === "overview" ? (
              <div className="min-h-0 flex-1">
                <OverviewWorkspace
                  user={user}
                  activeWorkspace={activeWorkspace}
                  schedule={schedule}
                  subjects={subjects}
                  milestones={milestones}
                  onNavigateTab={(tab) => {
                    if (tab === "subjects") setSelectedSubjectId(null);
                    setRightView(tab);
                    if (mobileTab !== "chat") setMobileTab(tab);
                  }}
                  onStartFocus={(sess) => setFocusSession(sess)}
                  onOpenReschedule={() => setRescheduleModalOpen(true)}
                  onAskAiPrompt={handleAskAiPrompt}
                />
              </div>
            ) : rightView === "roadmap" ? (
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
            ) : rightView === "activities" ? (
              <div className="min-h-0 flex-1">
                <ActivitiesWorkspace
                  drlSubject={drlSubject}
                  fixedBlocks={schedule.fixedBlocks}
                  pvcdMilestone={
                    milestones.find((m) => m.key === "community_service") ?? null
                  }
                  onOpenRoadmap={() => {
                    setRightView("roadmap");
                    if (mobileTab !== "chat") setMobileTab("roadmap");
                  }}
                  onRefreshSubjects={refreshSubjects}
                  onAddItemOptimistic={handleAddItemOptimistic}
                  onPatchItemLocal={handlePatchItemLocal}
                  onDeleteItemOptimistic={handleDeleteItemOptimistic}
                  onAskAiPrompt={handleAskAiPrompt}
                  onOpenLightbox={setLightboxPhoto}
                  onNotifyToast={showToast}
                />
              </div>
            ) : rightView === "subjects" ? (
              <div className="min-h-0 flex-1">
                <SubjectsWorkspace
                  subjects={academicSubjects}
                  selectedSubjectId={selectedSubjectId}
                  onSelectSubjectId={setSelectedSubjectId}
                  onRefreshSubjects={refreshSubjects}
                  onUpsertSubject={handleUpsertSubject}
                  onPatchSubjectLocal={handlePatchSubjectLocal}
                  onDeleteSubjectOptimistic={handleDeleteSubjectOptimistic}
                  onAddItemOptimistic={handleAddItemOptimistic}
                  onDeleteItemOptimistic={handleDeleteItemOptimistic}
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
                    workspaceId={activeWorkspace.id}
                    preferences={schedule.preferences}
                    fixedBlocks={schedule.fixedBlocks}
                    goals={schedule.goals}
                    sessions={schedule.sessions}
                    onSelectSession={setSelectedSession}
                    onQuickToggleSession={handleQuickToggleSession}
                    onDeleteGoal={handleDeleteGoal}
                    onFixedBlockAdded={handleFixedBlockAdded}
                    onDeleteFixedBlockOptimistic={handleDeleteFixedBlockOptimistic}
                  />
                </div>
              </>
            )}
          </section>
        </main>

        {/* Mobile PWA Bottom Navigation Bar with Progressive Blur edge */}
        <nav
          aria-label="Điều hướng di động"
          className="relative grid shrink-0 grid-cols-5 border-t border-[var(--border)] bg-[var(--card)]/90 px-1.5 pt-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden"
        >
          <ProgressiveBlur
            direction="bottom"
            maxBlurPx={6}
            tintColor="var(--background)"
            className="absolute inset-x-0 -top-5 h-5"
          />
          <button
            type="button"
            onClick={() => setMobileTab("chat")}
            aria-current={mobileTab === "chat" ? "page" : undefined}
            className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition-colors ${
              mobileTab === "chat"
                ? "bg-[var(--accent-soft)] text-[var(--accent-text)]"
                : "text-[var(--muted-foreground)]"
            }`}
          >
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
                aria-current={active ? "page" : undefined}
                onClick={() => {
                  if (tabKey === "subjects") setSelectedSubjectId(null);
                  setRightView(tabKey);
                  setMobileTab(tabKey);
                }}
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition-colors ${
                  active
                    ? `bg-[var(--muted)] ${tab.activeClass}`
                    : "text-[var(--muted-foreground)]"
                }`}
              >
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
            activeWorkspaceIdRef.current = payload.activeWorkspace.id;
            setUser(payload.user);
            setActiveWorkspace(payload.activeWorkspace);
            setWorkspaces(payload.workspaces);
            resetLocalWorkspaceUiState();
            await reloadAllWorkspaceData(payload.activeWorkspace.id);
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
            activeWorkspaceIdRef.current = payload.workspace.id;
            setActiveWorkspace(payload.workspace);
            setWorkspaces(payload.workspaces);
            resetLocalWorkspaceUiState();
            setMessages([]);
            setSubjects([]);
            setMilestones([]);
            await reloadAllWorkspaceData(payload.workspace.id);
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
          onFixedBlockAdded={handleFixedBlockAdded}
          onDeleteFixedBlockOptimistic={handleDeleteFixedBlockOptimistic}
          onWorkspaceUpdated={async (payload) => {
            setActiveWorkspace(payload.workspace);
            setWorkspaces(payload.workspaces);
            await Promise.all([
              refreshSchedule(payload.workspace.id),
              refreshMilestones(payload.workspace.id),
            ]);
            showToast(
              `Đã cập nhật Workspace "${payload.workspace.name}" (${getPersonaConfig(payload.workspace.persona).name}).`
            );
          }}
          onWorkspaceDeleted={async (payload) => {
            activeWorkspaceIdRef.current = payload.fallbackWorkspace.id;
            setActiveWorkspace(payload.fallbackWorkspace);
            setWorkspaces(payload.workspaces);
            resetLocalWorkspaceUiState();
            setMessages([]);
            setSubjects([]);
            setMilestones([]);
            await reloadAllWorkspaceData(payload.fallbackWorkspace.id);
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
          onDeleteSessionOptimistic={handleDeleteSessionOptimistic}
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
