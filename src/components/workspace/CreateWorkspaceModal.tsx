"use client";

import { useState, type FormEvent } from "react";
import { Check, Loader2, Plus, X } from "lucide-react";
import { PersonaIcon } from "@/components/persona/PersonaProvider";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import {
  COMMON_TIMEZONES,
  getPersonaConfig,
  listAllPersonas,
  PERSONA_TAB_ORDER,
  slugifyWorkspaceName,
  type PersonaId,
} from "@/config/personas";
import { apiFetch } from "@/lib/http/api-client";
import type { WorkspaceSummaryDTO } from "@/types/studyflow";

interface CreateWorkspaceModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (payload: {
    workspace: WorkspaceSummaryDTO;
    workspaces: WorkspaceSummaryDTO[];
  }) => Promise<void>;
}

const ALL_PERSONAS = listAllPersonas();

export function CreateWorkspaceModal({
  open,
  onClose,
  onCreated,
}: CreateWorkspaceModalProps) {
  const [persona, setPersona] = useState<PersonaId>("pro");
  const [name, setName] = useState(
    getPersonaConfig("pro").defaultWorkspaceName
  );
  const [slugTouched, setSlugTouched] = useState(false);
  const [slug, setSlug] = useState(
    getPersonaConfig("pro").defaultWorkspaceSlug
  );
  const [timezone, setTimezone] = useState("Asia/Ho_Chi_Minh");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEscapeKey(open && !saving, onClose);

  if (!open) return null;

  const selectedPersonaConfig = getPersonaConfig(persona);

  const handleSelectPersona = (next: PersonaId) => {
    const prevDefault = getPersonaConfig(persona).defaultWorkspaceName;
    const nextConfig = getPersonaConfig(next);
    setPersona(next);
    if (!name.trim() || name.trim() === prevDefault) {
      setName(nextConfig.defaultWorkspaceName);
      if (!slugTouched) {
        setSlug(nextConfig.defaultWorkspaceSlug);
      }
    }
  };

  const handleNameChange = (val: string) => {
    setName(val);
    if (!slugTouched) {
      setSlug(
        slugifyWorkspaceName(val, selectedPersonaConfig.defaultWorkspaceSlug)
      );
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const data = await apiFetch<{
        workspace: WorkspaceSummaryDTO;
        workspaces: WorkspaceSummaryDTO[];
      }>("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          slug: slug.trim() || undefined,
          persona,
          timezone,
          switchToNew: true,
        }),
        fallbackErrorMessage: "Không thể tạo không gian làm việc mới.",
      });
      await onCreated(data);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể tạo Workspace mới."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              Tạo không gian làm việc mới
            </h2>
            <p className="text-xs text-slate-500">
              Mỗi Workspace cô lập dữ liệu độc lập và thích ứng giao diện theo vai trò bạn chọn.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* 4 Persona Cards */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
              1. Chọn vai trò thích ứng (Adaptive Persona)
            </label>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {ALL_PERSONAS.map((item) => {
                const selected = item.id === persona;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectPersona(item.id)}
                    className={`flex flex-col rounded-xl border p-3 text-left transition ${
                      selected
                        ? `ring-2 ${item.ringClass}`
                        : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`flex h-7 w-7 items-center justify-center rounded-lg border ${item.badgeClass}`}
                        >
                          <PersonaIcon name={item.icon} className="h-4 w-4" />
                        </span>
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {item.name}
                        </span>
                      </div>
                      {selected && (
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-white">
                          <Check className="h-3 w-3" />
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {item.tagline}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Preview 4 tabs of selected persona */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50">
            <p className="text-[11px] font-semibold text-slate-500">
              Bộ 4 tab sẽ tự động kích hoạt cho vai trò{" "}
              <strong className="text-slate-800 dark:text-slate-200">
                {selectedPersonaConfig.name}
              </strong>
              :
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {PERSONA_TAB_ORDER.map((tabKey) => {
                const tab = selectedPersonaConfig.tabs[tabKey];
                return (
                  <span
                    key={tabKey}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <PersonaIcon name={tab.icon} className="h-3 w-3" />
                    {tab.label}
                  </span>
                );
              })}
            </div>
          </div>

          {/* Name, Slug, Timezone */}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                2. Tên Workspace
              </span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="VD: Đồ án Tốt nghiệp / Freelance 2026"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                Định danh ngắn (slug)
              </span>
              <input
                type="text"
                required
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value.toLowerCase());
                }}
                placeholder="vd: cong-viec-2026"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
          </div>

          <label className="block space-y-1 text-xs">
            <span className="font-bold text-slate-700 dark:text-slate-200">
              3. Múi giờ mặc định (Timezone)
            </span>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz.value} value={tz.value}>
                  {tz.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={saving || name.trim().length < 2}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            Tạo & Chuyển sang Workspace
          </button>
        </div>
      </form>
    </div>
  );
}
