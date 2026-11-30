"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Check,
  ChevronDown,
  Loader2,
  LogOut,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { PersonaIcon } from "@/components/persona/PersonaProvider";
import { getPersonaConfig } from "@/config/personas";
import type {
  CurrentUserSummaryDTO,
  WorkspaceSummaryDTO,
} from "@/types/studyflow";

interface WorkspaceSwitcherProps {
  user: CurrentUserSummaryDTO;
  activeWorkspace: WorkspaceSummaryDTO;
  workspaces: WorkspaceSummaryDTO[];
  maxWorkspaces: number;
  switching: boolean;
  onSwitchWorkspace: (workspaceId: string) => Promise<void>;
  onOpenCreateModal: () => void;
  onOpenWorkspaceSettings: () => void;
  onLogout: () => Promise<void>;
}

export function WorkspaceSwitcher({
  user,
  activeWorkspace,
  workspaces,
  maxWorkspaces,
  switching,
  onSwitchWorkspace,
  onOpenCreateModal,
  onOpenWorkspaceSettings,
  onLogout,
}: WorkspaceSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const activePersona = getPersonaConfig(activeWorkspace.persona);
  const canCreateMore = workspaces.length < maxWorkspaces;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        disabled={switching}
        className="inline-flex max-w-[200px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/90 px-2.5 py-1.5 text-left text-xs transition hover:border-slate-300 hover:bg-white disabled:opacity-60 sm:max-w-[240px] dark:border-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-800"
        title={`Workspace hiện tại: ${activeWorkspace.name} (${activePersona.name})`}
      >
        <span
          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${activePersona.badgeClass}`}
        >
          {switching ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <PersonaIcon name={activePersona.icon} className="h-3 w-3" />
          )}
        </span>
        <span className="truncate font-bold text-slate-800 dark:text-slate-100">
          {activeWorkspace.name}
        </span>
        <span
          className={`hidden shrink-0 rounded-full border px-1.5 py-0.2 text-[10px] font-bold md:inline-block ${activePersona.badgeClass}`}
        >
          {activePersona.shortName}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-2 w-72 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
          {/* Account Header */}
          <div className="border-b border-slate-100 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
              {user.fullName || "Tài khoản cá nhân"}
            </p>
            <p className="truncate text-[11px] text-slate-500">
              {user.email || "Đã xác thực Supabase Auth"}
            </p>
          </div>

          {/* Workspaces List */}
          <div className="max-h-64 overflow-y-auto p-1.5">
            <div className="flex items-center justify-between px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <span>Không gian làm việc</span>
              <span className="font-mono">
                {workspaces.length}/{maxWorkspaces}
              </span>
            </div>

            <div className="space-y-0.5">
              {workspaces.map((ws) => {
                const wsPersona = getPersonaConfig(ws.persona);
                const isActive = ws.id === activeWorkspace.id;
                return (
                  <button
                    key={ws.id}
                    type="button"
                    disabled={switching}
                    onClick={async () => {
                      setOpen(false);
                      if (!isActive) {
                        await onSwitchWorkspace(ws.id);
                      }
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition ${
                      isActive
                        ? "bg-blue-50/80 text-blue-900 dark:bg-blue-950/40 dark:text-blue-100"
                        : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${wsPersona.badgeClass}`}
                    >
                      <PersonaIcon name={wsPersona.icon} className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold">{ws.name}</p>
                      <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                        {wsPersona.name} · {ws.timezone}
                      </p>
                    </div>
                    {isActive && (
                      <Check className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Actions */}
          <div className="space-y-1 border-t border-slate-100 p-1.5 dark:border-slate-800">
            <button
              type="button"
              disabled={!canCreateMore}
              onClick={() => {
                setOpen(false);
                onOpenCreateModal();
              }}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-blue-300 dark:hover:bg-blue-950/40"
            >
              <Plus className="h-3.5 w-3.5" />
              {canCreateMore
                ? "Tạo Workspace mới"
                : `Đã đạt giới hạn (${maxWorkspaces}/${maxWorkspaces})`}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenWorkspaceSettings();
              }}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-slate-500" />
              Đổi vai trò & Cài đặt Workspace
            </button>
            {user.role === "admin" && (
              <Link
                href="/admin"
                onClick={() => setOpen(false)}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950/40"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                Admin Telemetry (/admin)
              </Link>
            )}
            <button
              type="button"
              disabled={loggingOut}
              onClick={async () => {
                setLoggingOut(true);
                try {
                  await onLogout();
                } finally {
                  setLoggingOut(false);
                }
              }}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-rose-600 transition hover:bg-rose-50 disabled:opacity-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
            >
              {loggingOut ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LogOut className="h-3.5 w-3.5" />
              )}
              Đăng xuất
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
