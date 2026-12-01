"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { apiFetch } from "@/lib/http/api-client";

interface QuotaSnapshot {
  quotaType: string;
  period: string;
  used: number;
  limit: number;
  remaining: number;
  resetAt: string;
}

interface SafeAiKey {
  id: string;
  provider: "google_gemini" | "openai" | "anthropic";
  label: string | null;
  maskedLast4: string;
  isActive: boolean;
  keyVersion: number;
  lastVerifiedAt: string | null;
  lastUsedAt: string | null;
  updatedAt: string;
}

interface AiQuotaOverview {
  plan: string;
  planLabel: string;
  activeKeySource: "managed" | "byok";
  activeByok: SafeAiKey | null;
  byokEncryptionConfigured: boolean;
  quotas: {
    aiCreditsMonthly: QuotaSnapshot;
    ocrMonthly: QuotaSnapshot;
    aiRequestsDaily: QuotaSnapshot;
    storageKb?: QuotaSnapshot;
  };
  monthlyStats: {
    totalCalls: number;
    successCalls: number;
    managedCalls: number;
    byokCalls: number;
    totalTokens: number;
    estimatedUsd: string;
  };
}

function QuotaProgressBar({
  label,
  snapshot,
  accent,
}: {
  label: string;
  snapshot: QuotaSnapshot;
  accent: string;
}) {
  const pct =
    snapshot.limit > 0
      ? Math.min(100, Math.round((snapshot.used / snapshot.limit) * 100))
      : 100;
  const resetDateText = new Date(snapshot.resetAt).toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs">
        <span className="font-semibold text-slate-700 dark:text-slate-200">
          {label}
        </span>
        <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
          {snapshot.used} / {snapshot.limit} (còn {snapshot.remaining})
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        <div
          className={`h-full rounded-full transition-all ${accent}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="text-[10px] text-slate-400">
        Kỳ {snapshot.period} · Làm mới lúc {resetDateText}
      </p>
    </div>
  );
}

function formatStorageKb(kb: number): string {
  if (kb >= 1024) {
    return `${(kb / 1024).toFixed(1)} MB`;
  }
  return `${kb} KB`;
}

function StorageQuotaProgressBar({ snapshot }: { snapshot: QuotaSnapshot }) {
  const pct =
    snapshot.limit > 0
      ? Math.min(100, Math.round((snapshot.used / snapshot.limit) * 100))
      : 100;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs">
        <span className="font-semibold text-slate-700 dark:text-slate-200">
          Dung lượng lưu trữ (Cloudflare R2)
        </span>
        <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
          {formatStorageKb(snapshot.used)} / {formatStorageKb(snapshot.limit)}{" "}
          (còn {formatStorageKb(snapshot.remaining)})
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        <div
          className="h-full rounded-full bg-sky-600 transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="text-[10px] text-slate-400">
        Tích lũy toàn thời gian · tự nén WebP ≤ 400KB và tự giải phóng khi xóa minh chứng
      </p>
    </div>
  );
}

export function AiByokSettingsPanel() {
  const [overview, setOverview] = useState<AiQuotaOverview | null>(null);
  const [keys, setKeys] = useState<SafeAiKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [apiKeyInput, setApiKeyInput] = useState("");
  const [labelInput, setLabelInput] = useState("");
  const [verifyBeforeSave, setVerifyBeforeSave] = useState(true);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [quotaData, keysData] = await Promise.all([
        apiFetch<AiQuotaOverview>("/api/settings/ai-quota", {
          fallbackErrorMessage: "Không thể tải thông tin hạn mức AI.",
        }),
        apiFetch<{ encryptionConfigured: boolean; keys: SafeAiKey[] }>(
          "/api/settings/ai-keys",
          {
            fallbackErrorMessage: "Không thể tải danh sách khóa BYOK.",
          }
        ),
      ]);
      setOverview(quotaData);
      setKeys(keysData.keys);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi tải cấu hình AI.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const geminiKey = keys.find((k) => k.provider === "google_gemini") ?? null;

  const handleSaveKey = async (e: FormEvent) => {
    e.preventDefault();
    if (!apiKeyInput.trim()) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ key: SafeAiKey }>("/api/settings/ai-keys", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "google_gemini",
          apiKey: apiKeyInput.trim(),
          label: labelInput.trim() || null,
          verify: verifyBeforeSave,
        }),
        fallbackErrorMessage: "Không thể lưu khóa BYOK.",
      });
      setApiKeyInput("");
      setLabelInput("");
      setNotice(
        `Đã mã hóa AES-256-GCM và kích hoạt khóa Google Gemini (${res.key.maskedLast4}).`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi lưu khóa BYOK.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (nextActive: boolean) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch("/api/settings/ai-keys", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "google_gemini",
          isActive: nextActive,
        }),
      });
      setNotice(
        nextActive
          ? "Đã bật lại khóa BYOK Google Gemini."
          : "Đã tạm tắt khóa BYOK — chuyển về Managed AI."
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi cập nhật BYOK.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteKey = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch("/api/settings/ai-keys?provider=google_gemini", {
        method: "DELETE",
      });
      setNotice("Đã xóa khóa BYOK khỏi workspace.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi xóa khóa BYOK.");
    } finally {
      setSaving(false);
    }
  };

  if (loading && !overview) {
    return (
      <div className="flex items-center justify-center py-10 text-xs text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Đang tải hạn mức AI & cấu hình BYOK...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* Quota Summary Card */}
      {overview && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <div>
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Gói hiện tại: {overview.planLabel}
                </p>
                <p className="text-[11px] text-slate-500">
                  Nguồn AI đang dùng:{" "}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {overview.activeKeySource === "byok"
                      ? `BYOK cá nhân (${overview.activeByok?.maskedLast4 ?? ""}) — Không trừ quota Managed`
                      : "Managed AI (Server quản lý)"}
                  </strong>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              <RefreshCw
                className={`h-3 w-3 ${loading ? "animate-spin" : ""}`}
              />
              Làm mới
            </button>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <QuotaProgressBar
              label="Tín dụng AI hàng tháng"
              snapshot={overview.quotas.aiCreditsMonthly}
              accent="bg-blue-600"
            />
            <QuotaProgressBar
              label="Quét OCR ảnh (TKB / Bảng / Poster)"
              snapshot={overview.quotas.ocrMonthly}
              accent="bg-violet-600"
            />
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <QuotaProgressBar
              label="Giới hạn an toàn theo ngày"
              snapshot={overview.quotas.aiRequestsDaily}
              accent="bg-emerald-600"
            />
            {overview.quotas.storageKb && (
              <StorageQuotaProgressBar snapshot={overview.quotas.storageKb} />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-[11px] text-slate-500 dark:border-slate-700">
            <span>
              Tháng này: <strong>{overview.monthlyStats.successCalls}</strong>{" "}
              lượt thành công ({overview.monthlyStats.managedCalls} Managed ·{" "}
              {overview.monthlyStats.byokCalls} BYOK)
            </span>
            <span>
              {overview.monthlyStats.totalTokens.toLocaleString("vi-VN")} tokens
              · ~${overview.monthlyStats.estimatedUsd}
            </span>
          </div>
        </div>
      )}

      {/* Encrypted BYOK Section */}
      <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Khóa cá nhân BYOK — Google Gemini (Tùy chọn)
              </p>
              <p className="text-[11px] text-slate-500">
                Mã hóa AES-256-GCM gắn chặt theo workspace. Chỉ lưu 4 ký tự cuối
                để nhận diện, không bao giờ gửi lại khóa gốc về trình duyệt.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            <ShieldCheck className="h-3 w-3" />
            AES-256-GCM
          </span>
        </div>

        {geminiKey && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-800/60">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
                  Gemini {geminiKey.maskedLast4}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    geminiKey.isActive
                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                      : "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300"
                  }`}
                >
                  {geminiKey.isActive ? "Đang hoạt động" : "Đang tạm tắt"}
                </span>
                {geminiKey.lastVerifiedAt && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-3 w-3" />
                    Đã xác thực
                  </span>
                )}
              </div>
              {geminiKey.label && (
                <p className="text-[11px] text-slate-500">{geminiKey.label}</p>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleToggleActive(!geminiKey.isActive)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
              >
                {geminiKey.isActive ? "Tạm tắt" : "Bật lại"}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmDeleteOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
              >
                {saving ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Trash2 className="h-3 w-3" />
                )}
                Xóa
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSaveKey} className="space-y-2.5">
          <div className="grid gap-2 sm:grid-cols-3">
            <input
              type="password"
              autoComplete="off"
              required
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="Dán Google Gemini API key (AIza...)"
              className="sm:col-span-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              type="text"
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              placeholder="Nhãn (VD: Key cá nhân)"
              maxLength={60}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={verifyBeforeSave}
                onChange={(e) => setVerifyBeforeSave(e.target.checked)}
                className="rounded border-slate-300"
              />
              Kiểm chứng kết nối Google AI trước khi lưu
            </label>

            <button
              type="submit"
              disabled={saving || !overview?.byokEncryptionConfigured}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <KeyRound className="h-3.5 w-3.5" />
              )}
              {geminiKey ? "Cập nhật khóa BYOK" : "Lưu khóa BYOK"}
            </button>
          </div>
        </form>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Xóa khóa Google Gemini cá nhân?"
        description="Khóa BYOK sẽ bị xóa khỏi hệ thống và tài khoản sẽ chuyển về hạn mức AI mặc định."
        confirmLabel="Xóa khóa"
        loading={saving}
        onConfirm={async () => {
          setConfirmDeleteOpen(false);
          await handleDeleteKey();
        }}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
