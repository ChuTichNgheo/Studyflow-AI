"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  Bell,
  CheckCircle2,
  Cpu,
  Database,
  DollarSign,
  ExternalLink,
  Eye,
  HardDrive,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  Users,
  AlertTriangle,
} from "lucide-react";
import { BRAND_CONFIG } from "@/config/brand";
import { apiFetch } from "@/lib/http/api-client";
import type { AdminTelemetrySnapshotDTO } from "@/server/services/admin-telemetry.service";

interface AdminTelemetryDashboardProps {
  initialData: AdminTelemetrySnapshotDTO;
}

const WINDOW_OPTIONS = [
  { label: "7 ngày", value: 7 },
  { label: "30 ngày", value: 30 },
  { label: "90 ngày", value: 90 },
] as const;

const PERSONA_LABELS: Record<string, string> = {
  student: "Sinh viên",
  educator: "Giảng viên",
  pro: "Người đi làm",
  team: "Nhóm / Team",
};

const PLAN_LABELS: Record<string, string> = {
  free: "Free",
  student_pro: "Student Pro",
  pro: "Pro",
  enterprise: "Enterprise",
};

const CRON_TYPE_LABELS: Record<string, string> = {
  session_reminder: "Nhắc phiên học (reminders)",
  morning_brief: "Bản tin sáng (daily-brief)",
  evening_checkin: "Tổng kết tối (evening-checkin)",
  class_prep: "Nhắc chuẩn bị lên lớp",
  event_prep: "Nhắc chuẩn bị sự kiện",
  overload_alert: "Cảnh báo quá tải",
  demo_test: "Test Web Push",
};

function formatUsd(value: number): string {
  if (value === 0) return "$0.00";
  if (value < 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(2)}`;
}

function formatDateTimeVN(iso: string | null): string {
  if (!iso) return "Chưa phát";
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function AdminTelemetryDashboard({
  initialData,
}: AdminTelemetryDashboardProps) {
  const [data, setData] = useState<AdminTelemetrySnapshotDTO>(initialData);
  const [windowDays, setWindowDays] = useState<number>(initialData.windowDays);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadSnapshot = useCallback(async (targetWindowDays: number) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const next = await apiFetch<AdminTelemetrySnapshotDTO>(
        `/api/admin/telemetry?windowDays=${targetWindowDays}`,
        { cache: "no-store" }
      );
      setData(next);
      setWindowDays(targetWindowDays);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Không thể tải dữ liệu Telemetry quản trị."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const maxDailyCalls = Math.max(
    1,
    ...data.ai.dailyTrend.map((point) => point.calls)
  );
  const totalPersonaCount = Math.max(
    1,
    Object.values(data.users.personaDistribution).reduce((a, b) => a + b, 0)
  );
  const totalPlanCount = Math.max(
    1,
    Object.values(data.users.planDistribution).reduce((a, b) => a + b, 0)
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Workspace
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <h1 className="text-sm font-bold sm:text-base">
                  {BRAND_CONFIG.appName} — Admin Telemetry Console
                </h1>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Cập nhật lúc {formatDateTimeVN(data.generatedAt)} · Zero-PII
                Aggregate View
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-xs dark:border-slate-700 dark:bg-slate-800">
              {WINDOW_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={loading}
                  onClick={() => loadSnapshot(opt.value)}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    windowDays === opt.value
                      ? "bg-white text-blue-600 shadow-2xs dark:bg-slate-900 dark:text-blue-400"
                      : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={() => loadSnapshot(windowDays)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              Làm mới
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {errorMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* System Health Strip */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <HealthPill
            icon={<Database className="h-4 w-4" />}
            label="Supabase Postgres"
            value={
              data.system.postgresReachable
                ? `OK · ${data.system.postgresLatencyMs}ms`
                : "Mất kết nối"
            }
            healthy={data.system.postgresReachable}
          />
          <HealthPill
            icon={<Cpu className="h-4 w-4" />}
            label="Gemini 3.x Circuit"
            value={
              data.system.aiCircuitState === "closed"
                ? "Closed (Ổn định)"
                : `${data.system.aiCircuitState} (${data.system.aiConsecutivePoolFailures} lỗi)`
            }
            healthy={
              data.system.aiCircuitState === "closed" &&
              data.system.geminiApiKeyConfigured
            }
          />
          <HealthPill
            icon={<HardDrive className="h-4 w-4" />}
            label="Media Storage"
            value={
              data.system.storageBackend === "r2"
                ? `Cloudflare R2 · ${data.publicCv.totalStorageMb} MB`
                : `Local Fallback · ${data.publicCv.totalStorageMb} MB`
            }
            healthy={data.system.storageBackend === "r2"}
          />
          <HealthPill
            icon={<Mail className="h-4 w-4" />}
            label="Resend Email"
            value={data.system.resendConfigured ? "Đã cấu hình" : "Chưa bật"}
            healthy={data.system.resendConfigured}
          />
          <HealthPill
            icon={<Bell className="h-4 w-4" />}
            label="Cloud Cron 24h"
            value={
              data.system.cronHealthStatus === "healthy"
                ? `Healthy (${data.cron.successRate24hPercent}%)`
                : data.system.cronHealthStatus === "idle"
                  ? "Idle (Chưa có lượt)"
                  : `Degraded (${data.cron.successRate24hPercent}%)`
            }
            healthy={data.system.cronHealthStatus !== "degraded"}
          />
        </section>

        {/* Top 4 KPI Cards */}
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            icon={<Users className="h-5 w-5 text-blue-600 dark:text-blue-400" />}
            title="MAU / WAU / DAU"
            value={`${data.users.mau30d} / ${data.users.wau7d} / ${data.users.dau1d}`}
            subtitle={`${data.users.totalUsers} tài khoản · ${data.users.totalWorkspaces} workspace · +${data.users.newUsersInWindow} mới (${windowDays}d)`}
            badge={`Onboarding ${data.users.onboardingRatePercent}%`}
            badgeTone="blue"
          />
          <KpiCard
            icon={
              <DollarSign className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            }
            title="AI Cost / Active User"
            value={formatUsd(data.ai.costPerActiveUserUsd)}
            subtitle={`Managed: ${formatUsd(data.ai.managedEstimatedUsd)} · Tổng: ${formatUsd(data.ai.totalEstimatedUsd)} · BYOK ${data.ai.byokSharePercent}%`}
            badge={
              data.ai.withinCostTarget
                ? `Đạt mục tiêu ≤ ${formatUsd(data.ai.targetCostPerActiveUserUsd)}`
                : `Vượt ngưỡng ${formatUsd(data.ai.targetCostPerActiveUserUsd)}`
            }
            badgeTone={data.ai.withinCostTarget ? "emerald" : "rose"}
          />
          <KpiCard
            icon={<Eye className="h-5 w-5 text-violet-600 dark:text-violet-400" />}
            title="Public CV Views (/p/[slug])"
            value={data.publicCv.totalCvViews.toLocaleString("vi-VN")}
            subtitle={`${data.publicCv.publicCount} public · ${data.publicCv.unlistedCount} unlisted · ${data.publicCv.pinProtectedCount} khóa PIN`}
            badge={`${data.publicCv.totalProfiles} hồ sơ`}
            badgeTone="violet"
          />
          <KpiCard
            icon={
              <Activity className="h-5 w-5 text-amber-600 dark:text-amber-400" />
            }
            title={`AI Calls (${windowDays}d) & p95`}
            value={data.ai.totalCalls.toLocaleString("vi-VN")}
            subtitle={`Thành công ${data.ai.successRatePercent}% · p95 ${data.ai.p95LatencyMs}ms · TB ${data.ai.avgLatencyMs}ms`}
            badge={`${data.ai.errorCalls} lỗi · ${data.ai.quotaExceededCalls} hết quota`}
            badgeTone={data.ai.errorCalls === 0 ? "emerald" : "amber"}
          />
        </section>

        {/* AI Daily Volume + Model Breakdown */}
        <section className="grid gap-6 lg:grid-cols-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold">
                  Lưu lượng & Chi phí AI theo ngày
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tổng {data.ai.totalTokens.toLocaleString("vi-VN")} tokens ·{" "}
                  {data.ai.managedCalls} managed / {data.ai.byokCalls} BYOK
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {data.ai.dailyTrend.length} ngày có hoạt động
              </span>
            </div>

            {data.ai.dailyTrend.length === 0 ? (
              <div className="mt-6 flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-500 dark:border-slate-800">
                Chưa có log AI trong khoảng {windowDays} ngày qua.
              </div>
            ) : (
              <div className="mt-5 flex h-48 items-end gap-2.5 overflow-x-auto pb-1">
                {data.ai.dailyTrend.map((point) => {
                  const pct = Math.max(
                    10,
                    Math.round((point.calls / maxDailyCalls) * 100)
                  );
                  return (
                    <div
                      key={point.date}
                      className="group flex min-w-[38px] max-w-[60px] flex-1 flex-col items-center gap-1"
                      title={`${point.date}: ${point.calls} calls (${point.errorCalls} lỗi) · ${formatUsd(point.estimatedUsd)}`}
                    >
                      <span className="font-mono text-[10px] font-bold tabular-nums text-slate-600 dark:text-slate-300">
                        {point.calls}
                      </span>
                      <div className="flex h-32 w-full items-end rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                        <div
                          className={`w-full rounded-md transition-all ${
                            point.errorCalls > 0
                              ? "bg-gradient-to-t from-amber-500 to-blue-500"
                              : "bg-blue-600 dark:bg-blue-500"
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        {point.date.slice(5)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Action Breakdown */}
            <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
              <h3 className="text-xs font-bold text-slate-600 uppercase dark:text-slate-400">
                Phân bổ theo tác vụ AI
              </h3>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {data.ai.byAction.length === 0 ? (
                  <span className="text-xs text-slate-400">Chưa có dữ liệu.</span>
                ) : (
                  data.ai.byAction.map((item) => (
                    <span
                      key={item.actionType}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800/70"
                    >
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                        {item.actionType}
                      </span>
                      <span className="text-slate-500">· {item.calls}</span>
                      <span className="text-emerald-600 dark:text-emerald-400">
                        ({formatUsd(item.estimatedUsd)})
                      </span>
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-bold">Hiệu năng theo Model Gemini 3.x</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Theo dõi tỷ lệ thành công, p95 latency & chi phí ước tính
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] text-slate-500 dark:border-slate-800">
                    <th className="pb-2 font-semibold">Model</th>
                    <th className="pb-2 text-right font-semibold">Calls</th>
                    <th className="pb-2 text-right font-semibold">p95</th>
                    <th className="pb-2 text-right font-semibold">USD</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.ai.byModel.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="py-6 text-center text-slate-400"
                      >
                        Chưa có cuộc gọi AI nào.
                      </td>
                    </tr>
                  ) : (
                    data.ai.byModel.map((row) => {
                      const okRate =
                        row.calls > 0
                          ? Math.round((row.successCalls / row.calls) * 100)
                          : 100;
                      return (
                        <tr key={row.modelId}>
                          <td className="py-2.5 pr-2">
                            <p className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                              {row.modelId}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              OK {okRate}% ·{" "}
                              {row.totalTokens.toLocaleString("vi-VN")} tok
                            </p>
                          </td>
                          <td className="py-2.5 text-right font-semibold">
                            {row.calls}
                          </td>
                          <td className="py-2.5 text-right text-slate-600 dark:text-slate-300">
                            {row.p95LatencyMs}ms
                          </td>
                          <td className="py-2.5 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                            {formatUsd(row.estimatedUsd)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Persona/Plan Distribution + Top Public CVs + Cron Health */}
        <section className="grid gap-6 lg:grid-cols-3">
          {/* Persona & Plan */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-bold">Phân bổ Persona & Gói cước</h2>
            <div className="mt-4 space-y-3">
              <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                Adaptive Persona (Workspace)
              </p>
              {Object.entries(data.users.personaDistribution).map(
                ([key, count]) => {
                  const pct = Math.round((count / totalPersonaCount) * 100);
                  return (
                    <div key={key} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium">
                          {PERSONA_LABELS[key] ?? key}
                        </span>
                        <span className="font-semibold text-slate-500">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-blue-600 dark:bg-blue-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                }
              )}
            </div>

            <div className="mt-5 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                Gói dịch vụ (User Plan)
              </p>
              {Object.entries(data.users.planDistribution).map(
                ([key, count]) => {
                  const pct = Math.round((count / totalPlanCount) * 100);
                  return (
                    <div key={key} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium">
                          {PLAN_LABELS[key] ?? key}
                        </span>
                        <span className="font-semibold text-slate-500">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                }
              )}
            </div>
          </div>

          {/* Top Public CVs */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">Top Public CV (/p/[slug])</h2>
              <span className="text-xs text-slate-500">
                R2: {data.publicCv.totalStorageMb} MB (
                {data.publicCv.workspacesWithMedia} WS)
              </span>
            </div>
            <div className="mt-4 space-y-2.5">
              {data.publicCv.topPublicProfiles.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400 dark:border-slate-800">
                  Chưa có hồ sơ Public/Unlisted nào được xuất bản.
                </p>
              ) : (
                data.publicCv.topPublicProfiles.map((profile) => (
                  <div
                    key={profile.slug}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-800/50"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-xs font-bold">
                          {profile.displayName}
                        </p>
                        {profile.pinEnabled && (
                          <Lock className="h-3 w-3 shrink-0 text-amber-500" />
                        )}
                      </div>
                      <p className="truncate text-[11px] text-slate-500">
                        /p/{profile.slug} ·{" "}
                        {PERSONA_LABELS[profile.persona] ?? profile.persona} ·{" "}
                        {profile.visibility}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="rounded-lg bg-violet-100 px-2 py-0.5 text-xs font-bold text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                        {profile.viewCount} views
                      </span>
                      <Link
                        href={`/p/${profile.slug}`}
                        target="_blank"
                        className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                        title={`Mở /p/${profile.slug}`}
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Cron & Notification Health */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">Sức khỏe Cron & Thông báo</h2>
              <span className="text-xs text-slate-500">
                {data.cron.activePushSubscriptions} Push active
              </span>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/60">
                <p className="text-[11px] text-slate-500">Web Push</p>
                <p className="mt-0.5 text-sm font-bold">
                  {data.cron.byChannel.web_push}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/60">
                <p className="text-[11px] text-slate-500">Resend Email</p>
                <p className="mt-0.5 text-sm font-bold">
                  {data.cron.byChannel.email}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/60">
                <p className="text-[11px] text-slate-500">In-App</p>
                <p className="mt-0.5 text-sm font-bold">
                  {data.cron.byChannel.in_app}
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              {data.cron.heartbeats.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400 dark:border-slate-800">
                  Chưa có lượt phát thông báo trong {windowDays} ngày qua.
                </p>
              ) : (
                data.cron.heartbeats.map((hb) => (
                  <div
                    key={hb.type}
                    className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 text-xs dark:border-slate-800"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold">
                        {CRON_TYPE_LABELS[hb.type] ?? hb.type}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Gần nhất: {formatDateTimeVN(hb.lastSentAt)}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-bold text-emerald-600 dark:text-emerald-400">
                        {hb.countWindow - hb.failedWindow} OK
                      </p>
                      {hb.failedWindow > 0 && (
                        <p className="text-[11px] font-semibold text-rose-500">
                          {hb.failedWindow} lỗi
                        </p>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

function HealthPill({
  icon,
  label,
  value,
  healthy,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  healthy: boolean;
}) {
  return (
    <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <div
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
          healthy
            ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400"
            : "bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400"
        }`}
      >
        {icon}
      </div>
      <div className="min-w-0">
        <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
          {label}
        </p>
        <p className="flex items-center gap-1 truncate text-xs font-bold">
          {healthy && (
            <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-500" />
          )}
          <span className="truncate">{value}</span>
        </p>
      </div>
    </div>
  );
}

function KpiCard({
  icon,
  title,
  value,
  subtitle,
  badge,
  badgeTone,
}: {
  icon: React.ReactNode;
  title: string;
  value: string;
  subtitle: string;
  badge: string;
  badgeTone: "blue" | "emerald" | "violet" | "amber" | "rose";
}) {
  const toneClasses: Record<typeof badgeTone, string> = {
    blue: "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300",
    emerald:
      "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
    violet:
      "bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300",
    amber:
      "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
    rose: "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300",
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          {title}
        </span>
        {icon}
      </div>
      <p className="mt-2 text-2xl font-extrabold tracking-tight">{value}</p>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        {subtitle}
      </p>
      <div className="mt-3">
        <span
          className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${toneClasses[badgeTone]}`}
        >
          {badge}
        </span>
      </div>
    </div>
  );
}
