"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  BellRing,
  Check,
  Flame,
  ImagePlus,
  LayoutDashboard,
  MessageSquareText,
  Monitor,
  Moon,
  Plus,
  Search,
  Settings,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { PersonaIcon } from "@/components/persona/PersonaProvider";
import { useTheme } from "@/components/theme/ThemeProvider";
import {
  getPersonaConfig,
  PERSONA_TAB_ORDER,
  type PersonaDefinition,
  type PersonaTabKey,
} from "@/config/personas";
import type { SettingsModalTab } from "@/components/settings/SettingsScheduleModal";
import type { WorkspaceSummaryDTO } from "@/types/studyflow";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  persona: PersonaDefinition;
  activeWorkspace: WorkspaceSummaryDTO;
  workspaces: WorkspaceSummaryDTO[];
  maxWorkspaces: number;
  onNavigateTab: (tab: PersonaTabKey | "overview" | "chat") => void;
  onToggleChatSidebar?: () => void;
  chatSidebarOpen?: boolean;
  onOpenReschedule: () => void;
  onOpenTimetableOcr: () => void;
  onOpenDemoToolkit: () => void;
  onOpenSettings: (tab?: SettingsModalTab) => void;
  onOpenCreateWorkspace: () => void;
  onSwitchWorkspace: (workspaceId: string) => void;
  onAskAiPrompt: (prompt: string) => void;
}

interface PaletteItem {
  id: string;
  group: "Điều hướng" | "Hành động nhanh" | "Không gian làm việc" | "Giao diện";
  label: string;
  subtitle?: string;
  keywords: string;
  icon: React.ReactNode;
  badge?: string;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  onClose,
  persona,
  activeWorkspace,
  workspaces,
  maxWorkspaces,
  onNavigateTab,
  onToggleChatSidebar,
  chatSidebarOpen = true,
  onOpenReschedule,
  onOpenTimetableOcr,
  onOpenDemoToolkit,
  onOpenSettings,
  onOpenCreateWorkspace,
  onSwitchWorkspace,
  onAskAiPrompt,
}: CommandPaletteProps) {
  const { theme, setTheme } = useTheme();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
      const id = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(id);
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const list: PaletteItem[] = [
      {
        id: "nav-overview",
        group: "Điều hướng",
        label: "Tổng quan (Overview Dashboard)",
        subtitle: "Xem nhanh tải tuần, chỉ số tiến độ và tâm điểm Focus",
        keywords: "tong quan overview dashboard bento kpi hom nay",
        icon: <LayoutDashboard className="h-4 w-4" />,
        onSelect: () => onNavigateTab("overview"),
      },
      {
        id: "nav-chat",
        group: "Điều hướng",
        label: persona.chat.assistantRoleTitle,
        subtitle: "Mở khung hội thoại AI & ghi âm / dán ảnh",
        keywords: "ai chat tro ly hoi thoai",
        icon: <MessageSquareText className="h-4 w-4" />,
        onSelect: () => onNavigateTab("chat"),
      },
      ...(onToggleChatSidebar
        ? [
            {
              id: "act-toggle-chat",
              group: "Điều hướng" as const,
              label: chatSidebarOpen
                ? "Thu gọn khung AI Chat (mở rộng toàn màn hình)"
                : "Mở lại khung AI Chat bên trái",
              subtitle: "Phím tắt Ctrl+J / ⌘J trên máy tính",
              keywords: "thu gon mo rong full screen chat sidebar ctrl j",
              icon: <MessageSquareText className="h-4 w-4" />,
              badge: "⌘J",
              onSelect: onToggleChatSidebar,
            },
          ]
        : []),
      ...PERSONA_TAB_ORDER.map((tabKey) => {
        const tab = persona.tabs[tabKey];
        return {
          id: `nav-${tabKey}`,
          group: "Điều hướng" as const,
          label: tab.label,
          subtitle: tab.subtitle,
          keywords: `${tab.label} ${tab.mobileLabel} ${tab.subtitle} ${tabKey}`,
          icon: <PersonaIcon name={tab.icon} className="h-4 w-4" />,
          onSelect: () => onNavigateTab(tabKey),
        };
      }),
      {
        id: "act-reschedule",
        group: "Hành động nhanh",
        label: persona.header.rescheduleLabel,
        subtitle: persona.header.rescheduleTitle,
        keywords: "dieu phoi cuu lich vo ke hoach doi lich reschedule",
        icon: <Flame className="h-4 w-4 text-orange-500" />,
        badge: "Ưu tiên",
        onSelect: onOpenReschedule,
      },
      ...(persona.modules.showTimetableOcr
        ? [
            {
              id: "act-ocr",
              group: "Hành động nhanh" as const,
              label: persona.header.timetableLabel,
              subtitle: persona.header.timetableTitle,
              keywords: "quet anh tkb thoi khoa bieu ocr vision",
              icon: <ImagePlus className="h-4 w-4 text-[var(--accent-text)]" />,
              onSelect: onOpenTimetableOcr,
            },
          ]
        : []),
      {
        id: "act-demo",
        group: "Hành động nhanh",
        label: "Thông báo PWA & Xuất lịch .ics",
        subtitle: "Thiết lập Web Push, cài ứng dụng lên thiết bị và xuất file lịch",
        keywords: "push pwa ics thong bao dong bo lich",
        icon: <BellRing className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />,
        onSelect: onOpenDemoToolkit,
      },
      {
        id: "act-settings-fixed",
        group: "Hành động nhanh",
        label: "Cài đặt Lịch cố định & Giờ ngủ",
        subtitle: "Tùy chỉnh giờ học, giờ nghỉ và nhịp làm việc",
        keywords: "cai dat settings gio ngu lich co dinh",
        icon: <Settings className="h-4 w-4" />,
        onSelect: () => onOpenSettings("fixed"),
      },
      {
        id: "act-settings-ai",
        group: "Hành động nhanh",
        label: "Cài đặt AI Quota & BYOK",
        subtitle: "Theo dõi hạn mức Gemini và khóa API cá nhân mã hóa",
        keywords: "ai quota byok api key gemini",
        icon: <Sparkles className="h-4 w-4 text-[var(--accent-text)]" />,
        onSelect: () => onOpenSettings("ai"),
      },
      ...workspaces.map((ws) => {
        const wsPersona = getPersonaConfig(ws.persona);
        const isCurrent = ws.id === activeWorkspace.id;
        return {
          id: `ws-${ws.id}`,
          group: "Không gian làm việc" as const,
          label: ws.name,
          subtitle: `${wsPersona.name} · ${ws.timezone}`,
          keywords: `workspace khong gian ${ws.name} ${wsPersona.name} ${ws.persona}`,
          icon: <PersonaIcon name={wsPersona.icon} className="h-4 w-4" />,
          badge: isCurrent ? "Đang mở" : undefined,
          onSelect: () => {
            if (!isCurrent) onSwitchWorkspace(ws.id);
          },
        };
      }),
      ...(workspaces.length < maxWorkspaces
        ? [
            {
              id: "ws-create",
              group: "Không gian làm việc" as const,
              label: "Tạo Không gian làm việc mới",
              subtitle: `Đang dùng ${workspaces.length}/${maxWorkspaces} không gian`,
              keywords: "tao moi create workspace persona",
              icon: <Plus className="h-4 w-4" />,
              onSelect: onOpenCreateWorkspace,
            },
          ]
        : []),
      {
        id: "theme-light",
        group: "Giao diện",
        label: "Giao diện Sáng (Warm Paper)",
        subtitle: "Nền trắng ngà dịu mắt cho học tập ban ngày",
        keywords: "theme light sang giao dien",
        icon: <Sun className="h-4 w-4" />,
        badge: theme === "light" ? "Đang bật" : undefined,
        onSelect: () => setTheme("light"),
      },
      {
        id: "theme-dark",
        group: "Giao diện",
        label: "Giao diện Tối (Deep Zinc)",
        subtitle: "Tối sâu độ tương phản chuẩn cho buổi tối",
        keywords: "theme dark toi giao dien",
        icon: <Moon className="h-4 w-4" />,
        badge: theme === "dark" ? "Đang bật" : undefined,
        onSelect: () => setTheme("dark"),
      },
      {
        id: "theme-system",
        group: "Giao diện",
        label: "Giao diện Theo hệ thống",
        subtitle: "Tự động đồng bộ sáng/tối theo thiết bị",
        keywords: "theme system tu dong he thong",
        icon: <Monitor className="h-4 w-4" />,
        badge: theme === "system" ? "Đang bật" : undefined,
        onSelect: () => setTheme("system"),
      },
    ];
    return list;
  }, [
    activeWorkspace.id,
    chatSidebarOpen,
    maxWorkspaces,
    onNavigateTab,
    onOpenCreateWorkspace,
    onOpenDemoToolkit,
    onOpenReschedule,
    onOpenSettings,
    onOpenTimetableOcr,
    onSwitchWorkspace,
    onToggleChatSidebar,
    persona,
    setTheme,
    theme,
    workspaces,
  ]);

  const trimmedQuery = query.trim();

  const filtered = useMemo(() => {
    if (!trimmedQuery) return items;
    const q = trimmedQuery.toLowerCase();
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.subtitle?.toLowerCase().includes(q) ?? false) ||
        item.keywords.toLowerCase().includes(q)
    );
  }, [items, trimmedQuery]);

  const flatResults = useMemo(() => {
    if (!trimmedQuery) return filtered;
    const askAiOption: PaletteItem = {
      id: "ask-ai-direct",
      group: "Hành động nhanh",
      label: `Hỏi AI: “${trimmedQuery}”`,
      subtitle: "Gửi thẳng lệnh này vào khung chat AI",
      keywords: "",
      icon: <Sparkles className="h-4 w-4 text-[var(--accent-text)]" />,
      badge: "Enter",
      onSelect: () => {
        onNavigateTab("chat");
        onAskAiPrompt(trimmedQuery);
      },
    };
    return [...filtered, askAiOption];
  }, [filtered, onAskAiPrompt, onNavigateTab, trimmedQuery]);

  useEffect(() => {
    setActiveIndex(0);
  }, [trimmedQuery]);

  const runItem = (item: PaletteItem) => {
    onClose();
    item.onSelect();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) =>
        flatResults.length > 0 ? (prev + 1) % flatResults.length : 0
      );
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        flatResults.length > 0
          ? (prev - 1 + flatResults.length) % flatResults.length
          : 0
      );
      return;
    }
    if (e.key === "Enter" && flatResults[activeIndex]) {
      e.preventDefault();
      runItem(flatResults[activeIndex]);
    }
  };

  // Group filtered items preserving group order
  const groups = useMemo(() => {
    const map = new Map<string, PaletteItem[]>();
    for (const item of flatResults) {
      const arr = map.get(item.group) ?? [];
      arr.push(item);
      map.set(item.group, arr);
    }
    return Array.from(map.entries());
  }, [flatResults]);

  let runningFlatIndex = -1;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-start justify-center bg-zinc-950/55 px-3 pt-[10vh] backdrop-blur-xs sm:pt-[14vh]"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Bảng lệnh nhanh"
            className="w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--popover)] text-[var(--foreground)] shadow-2xl shadow-black/20"
          >
            {/* Search Input */}
            <div className="flex items-center gap-2.5 border-b border-[var(--border)] px-4 py-3">
              <Search className="h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Tìm trang, chuyển Workspace, đổi giao diện hoặc gõ lệnh hỏi AI..."
                className="flex-1 bg-transparent text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="rounded-lg p-1 text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : (
                <kbd className="hidden rounded-md border border-[var(--border)] bg-[var(--muted)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--muted-foreground)] sm:inline-block">
                  ESC
                </kbd>
              )}
            </div>

            {/* Results */}
            <div className="max-h-[60vh] overflow-y-auto p-2">
              {groups.map(([groupName, groupItems]) => (
                <div key={groupName} className="mb-2 last:mb-0">
                  <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
                    {groupName}
                  </div>
                  <div className="space-y-0.5">
                    {groupItems.map((item) => {
                      runningFlatIndex += 1;
                      const idx = runningFlatIndex;
                      const isActive = idx === activeIndex;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => runItem(item)}
                          className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                            isActive
                              ? "bg-[var(--muted)] text-[var(--foreground)]"
                              : "text-[var(--foreground)]/85 hover:bg-[var(--muted)]/60"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] ${
                                isActive
                                  ? "bg-[var(--card)] text-[var(--foreground)]"
                                  : "bg-[var(--background)] text-[var(--muted-foreground)]"
                              }`}
                            >
                              {item.icon}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold">
                                {item.label}
                              </p>
                              {item.subtitle && (
                                <p className="truncate text-[11px] text-[var(--muted-foreground)]">
                                  {item.subtitle}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {item.badge && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--card)] px-2 py-0.5 text-[10px] font-semibold text-[var(--muted-foreground)]">
                                {(item.badge === "Đang mở" ||
                                  item.badge === "Đang bật") && (
                                  <Check className="h-2.5 w-2.5 text-emerald-500" />
                                )}
                                {item.badge}
                              </span>
                            )}
                            {isActive && (
                              <ArrowRight className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Footer hints */}
            <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--background)]/70 px-4 py-2 text-[11px] text-[var(--muted-foreground)]">
              <span className="hidden items-center gap-3 sm:inline-flex">
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded border border-[var(--border)] bg-[var(--card)] px-1 font-mono text-[10px]">
                    ↑↓
                  </kbd>
                  chọn
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded border border-[var(--border)] bg-[var(--card)] px-1 font-mono text-[10px]">
                    ↵
                  </kbd>
                  thực hiện
                </span>
              </span>
              <span className="font-mono text-[10px]">
                {persona.shortName} · {activeWorkspace.name}
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
