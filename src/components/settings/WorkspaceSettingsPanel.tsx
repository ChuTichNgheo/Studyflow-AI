"use client";

import { useState, type FormEvent } from "react";
import { Check, Loader2, Save, Trash2 } from "lucide-react";
import { PersonaIcon } from "@/components/persona/PersonaProvider";
import {
  COMMON_TIMEZONES,
  listAllPersonas,
  type PersonaId,
} from "@/config/personas";
import { apiFetch } from "@/lib/http/api-client";
import type { WorkspaceSummaryDTO } from "@/types/studyflow";

interface WorkspaceSettingsPanelProps {
  activeWorkspace: WorkspaceSummaryDTO;
  workspacesCount: number;
  onWorkspaceUpdated: (payload: {
    workspace: WorkspaceSummaryDTO;
    workspaces: WorkspaceSummaryDTO[];
  }) => Promise<void>;
  onWorkspaceDeleted: (payload: {
    deletedWorkspaceId: string;
    fallbackWorkspace: WorkspaceSummaryDTO;
    workspaces: WorkspaceSummaryDTO[];
  }) => Promise<void>;
}

const ALL_PERSONAS = listAllPersonas();

export function WorkspaceSettingsPanel({
  activeWorkspace,
  workspacesCount,
  onWorkspaceUpdated,
  onWorkspaceDeleted,
}: WorkspaceSettingsPanelProps) {
  const [name, setName] = useState(activeWorkspace.name);
  const [persona, setPersona] = useState<PersonaId>(activeWorkspace.persona);
  const [timezone, setTimezone] = useState(activeWorkspace.timezone);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const canDelete = workspacesCount > 1;

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const data = await apiFetch<{
        workspace: WorkspaceSummaryDTO;
        workspaces: WorkspaceSummaryDTO[];
      }>(`/api/workspaces/${activeWorkspace.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          persona,
          timezone,
        }),
        fallbackErrorMessage: "Không thể cập nhật không gian làm việc.",
      });
      await onWorkspaceUpdated(data);
      setSuccess("Đã cập nhật tên, vai trò Persona và múi giờ Workspace.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể cập nhật Workspace."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!canDelete) return;
    setDeleting(true);
    setError(null);
    try {
      const data = await apiFetch<{
        deletedWorkspaceId: string;
        fallbackWorkspace: WorkspaceSummaryDTO;
        workspaces: WorkspaceSummaryDTO[];
      }>(`/api/workspaces/${activeWorkspace.id}`, {
        method: "DELETE",
        fallbackErrorMessage: "Không thể xóa không gian làm việc.",
      });
      await onWorkspaceDeleted(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể xóa Workspace."
      );
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
          {success}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-xs">
            <span className="font-bold text-slate-700 dark:text-slate-200">
              Tên Workspace
            </span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span className="font-bold text-slate-700 dark:text-slate-200">
              Múi giờ (Timezone)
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

        <div className="space-y-2">
          <span className="block text-xs font-bold text-slate-700 dark:text-slate-200">
            Vai trò thích ứng (Adaptive Persona)
          </span>
          <div className="grid gap-2 sm:grid-cols-2">
            {ALL_PERSONAS.map((item) => {
              const selected = item.id === persona;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPersona(item.id)}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                    selected
                      ? `ring-2 ${item.ringClass}`
                      : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/50"
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${item.badgeClass}`}
                  >
                    <PersonaIcon name={item.icon} className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {item.name}
                      </span>
                      {selected && (
                        <Check className="h-3.5 w-3.5 text-blue-600" />
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                      {item.tagline}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-500">
            Đổi vai trò sẽ tự động cập nhật bộ 4 tab, trợ lý AI và module phù hợp mà không làm mất lịch hay dữ liệu đã lưu.
          </p>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || name.trim().length < 2}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Lưu thay đổi Workspace
          </button>
        </div>
      </form>

      {/* Danger Zone */}
      <div className="rounded-xl border border-rose-200/80 bg-rose-50/40 p-4 dark:border-rose-900/60 dark:bg-rose-950/20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-rose-700 dark:text-rose-300">
              Xóa không gian làm việc này
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              {canDelete
                ? "Xóa vĩnh viễn toàn bộ lịch, môn/dự án và ảnh minh chứng trong Workspace này (không thể khôi phục)."
                : "Bạn cần giữ lại ít nhất 1 không gian làm việc trong tài khoản."}
            </p>
          </div>
          {canDelete && !confirmDelete && (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Xóa Workspace
            </button>
          )}
          {canDelete && confirmDelete && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-200/60"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Xác nhận xóa vĩnh viễn
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
