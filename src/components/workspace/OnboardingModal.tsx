"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, Check, Loader2, Sparkles } from "lucide-react";
import { PersonaIcon } from "@/components/persona/PersonaProvider";
import { BRAND_CONFIG } from "@/config/brand";
import {
  COMMON_TIMEZONES,
  getPersonaConfig,
  listAllPersonas,
  PERSONA_TAB_ORDER,
  type PersonaId,
} from "@/config/personas";
import { apiFetch } from "@/lib/http/api-client";
import type {
  CurrentUserSummaryDTO,
  WorkspaceSummaryDTO,
} from "@/types/studyflow";

interface OnboardingModalProps {
  open: boolean;
  user: CurrentUserSummaryDTO;
  activeWorkspace: WorkspaceSummaryDTO;
  onCompleted: (payload: {
    user: CurrentUserSummaryDTO;
    activeWorkspace: WorkspaceSummaryDTO;
    workspaces: WorkspaceSummaryDTO[];
  }) => Promise<void>;
}

const ALL_PERSONAS = listAllPersonas();

export function OnboardingModal({
  open,
  user,
  activeWorkspace,
  onCompleted,
}: OnboardingModalProps) {
  const [persona, setPersona] = useState<PersonaId>(activeWorkspace.persona);
  const [displayName, setDisplayName] = useState(user.fullName || "");
  const [workspaceName, setWorkspaceName] = useState(activeWorkspace.name);
  const [timezone, setTimezone] = useState(
    activeWorkspace.timezone || "Asia/Ho_Chi_Minh"
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const selectedConfig = getPersonaConfig(persona);

  const handleChoosePersona = (next: PersonaId) => {
    const prevDefault = getPersonaConfig(persona).defaultWorkspaceName;
    const nextConfig = getPersonaConfig(next);
    setPersona(next);
    if (!workspaceName.trim() || workspaceName.trim() === prevDefault) {
      setWorkspaceName(nextConfig.defaultWorkspaceName);
    }
  };

  const submitOnboarding = async (skip: boolean) => {
    setSubmitting(true);
    setError(null);
    try {
      const data = await apiFetch<{
        user: CurrentUserSummaryDTO;
        activeWorkspace: WorkspaceSummaryDTO;
        workspaces: WorkspaceSummaryDTO[];
      }>("/api/onboarding/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          skip
            ? { persona: activeWorkspace.persona, skip: true }
            : {
                persona,
                workspaceName:
                  workspaceName.trim() || selectedConfig.defaultWorkspaceName,
                displayName: displayName.trim() || undefined,
                timezone,
                skip: false,
              }
        ),
        fallbackErrorMessage: "Không thể hoàn tất thiết lập ban đầu.",
      });
      await onCompleted(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể hoàn tất thiết lập ban đầu."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await submitOnboarding(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Hero Header */}
        <div className="border-b border-slate-200 bg-gradient-to-r from-blue-600/10 via-indigo-600/5 to-emerald-500/10 px-6 py-5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                Chào mừng bạn đến với {BRAND_CONFIG.appName}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Chọn vai trò phù hợp nhất — hệ thống sẽ tự thích ứng 4 tab, trợ lý AI và bộ mốc mục tiêu cho riêng bạn. Bạn luôn có thể tạo thêm Workspace cho các vai trò khác bất cứ lúc nào.
              </p>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            {ALL_PERSONAS.map((item) => {
              const selected = item.id === persona;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleChoosePersona(item.id)}
                  className={`flex flex-col rounded-2xl border p-4 text-left transition ${
                    selected
                      ? `ring-2 ${item.ringClass}`
                      : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`flex h-9 w-9 items-center justify-center rounded-xl border ${item.badgeClass}`}
                      >
                        <PersonaIcon name={item.icon} className="h-4.5 w-4.5" />
                      </span>
                      <div>
                        <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {item.name}
                        </p>
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          {item.badgeText}
                        </p>
                      </div>
                    </div>
                    {selected && (
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-white shadow-xs">
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {item.description}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1">
                    {PERSONA_TAB_ORDER.map((tabKey) => (
                      <span
                        key={tabKey}
                        className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                      >
                        {item.tabs[tabKey].label}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-950/50">
            <label className="block space-y-1 text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                Tên hiển thị của bạn
              </span>
              <input
                type="text"
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="VD: Minh Anh"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                Tên không gian đầu tiên
              </span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={workspaceName}
                onChange={(e) => setWorkspaceName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                Múi giờ
              </span>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
              >
                {COMMON_TIMEZONES.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/50 px-6 py-4 dark:border-slate-800 dark:bg-slate-950/40">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void submitOnboarding(true)}
            className="rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-800 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            Bỏ qua (Dùng mặc định)
          </button>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:opacity-95 disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                Bắt đầu với vai trò {selectedConfig.shortName}
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
