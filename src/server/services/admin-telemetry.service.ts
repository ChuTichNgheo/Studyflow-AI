import type { PgDatabase } from "@/db/pg";
import { getAIRoutingStatus, getProviderCircuitState } from "@/lib/ai/provider";
import { isResendConfigured } from "@/lib/email/resend";
import { getActiveStorageBackend } from "@/lib/storage/r2";
import {
  queryAdminAiMetrics,
  queryAdminCronHealthMetrics,
  queryAdminPublicCvAndStorageMetrics,
  queryAdminUserMetrics,
  type AdminAiMetricsRow,
  type AdminCronHealthRow,
  type AdminPublicCvAndStorageRow,
  type AdminUserMetricsRow,
} from "@/server/repositories/admin-telemetry.repository";
import { checkPostgresConnectivity } from "@/server/repositories/health.repository";

export const TARGET_COST_PER_ACTIVE_USER_USD = 0.15;

export interface AdminSystemHealthDTO {
  postgresReachable: boolean;
  postgresLatencyMs: number;
  storageBackend: "r2" | "local-dev";
  resendConfigured: boolean;
  geminiApiKeyConfigured: boolean;
  aiCircuitState: "closed" | "open" | "half_open";
  aiConsecutivePoolFailures: number;
  cronHealthStatus: "healthy" | "degraded" | "idle";
}

export interface AdminTelemetrySnapshotDTO {
  generatedAt: string;
  windowDays: number;
  system: AdminSystemHealthDTO;
  users: AdminUserMetricsRow & {
    onboardingRatePercent: number;
  };
  ai: AdminAiMetricsRow & {
    successRatePercent: number;
    byokSharePercent: number;
    costPerActiveUserUsd: number;
    targetCostPerActiveUserUsd: number;
    withinCostTarget: boolean;
  };
  publicCv: AdminPublicCvAndStorageRow & {
    totalStorageMb: number;
  };
  cron: AdminCronHealthRow & {
    successRate24hPercent: number;
  };
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function deriveCronHealthStatus(
  cron: AdminCronHealthRow
): "healthy" | "degraded" | "idle" {
  const total24h = cron.last24hSent + cron.last24hFailed;
  if (total24h === 0) return "idle";
  const failRatio = cron.last24hFailed / total24h;
  return failRatio > 0.2 ? "degraded" : "healthy";
}

export async function getAdminTelemetrySnapshot(
  db: PgDatabase,
  options?: { windowDays?: number; nowDate?: Date }
): Promise<AdminTelemetrySnapshotDTO> {
  const windowDays = Math.min(90, Math.max(1, Math.trunc(options?.windowDays ?? 30)));
  const nowDate = options?.nowDate ?? new Date();
  const sinceDate = new Date(
    nowDate.getTime() - windowDays * 24 * 60 * 60 * 1000
  );

  const [dbHealth, userMetrics, aiMetrics, publicCvMetrics, cronMetrics] =
    await Promise.all([
      checkPostgresConnectivity(db),
      queryAdminUserMetrics(db, sinceDate, nowDate),
      queryAdminAiMetrics(db, sinceDate),
      queryAdminPublicCvAndStorageMetrics(db),
      queryAdminCronHealthMetrics(db, sinceDate, nowDate),
    ]);

  const aiRouting = getAIRoutingStatus();
  const circuit = getProviderCircuitState(nowDate.getTime());

  const onboardingRatePercent =
    userMetrics.totalUsers > 0
      ? roundTo(
          (userMetrics.onboardingCompletedCount / userMetrics.totalUsers) * 100,
          1
        )
      : 0;

  const successRatePercent =
    aiMetrics.totalCalls > 0
      ? roundTo((aiMetrics.successCalls / aiMetrics.totalCalls) * 100, 1)
      : 100;

  const byokSharePercent =
    aiMetrics.totalCalls > 0
      ? roundTo((aiMetrics.byokCalls / aiMetrics.totalCalls) * 100, 1)
      : 0;

  const activeBase = Math.max(1, userMetrics.mau30d);
  const costPerActiveUserUsd = roundTo(
    aiMetrics.managedEstimatedUsd / activeBase,
    4
  );

  const total24h = cronMetrics.last24hSent + cronMetrics.last24hFailed;
  const successRate24hPercent =
    total24h > 0
      ? roundTo((cronMetrics.last24hSent / total24h) * 100, 1)
      : 100;

  return {
    generatedAt: nowDate.toISOString(),
    windowDays,
    system: {
      postgresReachable: dbHealth.reachable,
      postgresLatencyMs: dbHealth.latencyMs,
      storageBackend: getActiveStorageBackend(),
      resendConfigured: isResendConfigured(),
      geminiApiKeyConfigured: aiRouting.hasApiKey,
      aiCircuitState: circuit.state,
      aiConsecutivePoolFailures: circuit.consecutivePoolFailures,
      cronHealthStatus: deriveCronHealthStatus(cronMetrics),
    },
    users: {
      ...userMetrics,
      onboardingRatePercent,
    },
    ai: {
      ...aiMetrics,
      successRatePercent,
      byokSharePercent,
      costPerActiveUserUsd,
      targetCostPerActiveUserUsd: TARGET_COST_PER_ACTIVE_USER_USD,
      withinCostTarget: costPerActiveUserUsd <= TARGET_COST_PER_ACTIVE_USER_USD,
    },
    publicCv: {
      ...publicCvMetrics,
      totalStorageMb: roundTo(publicCvMetrics.totalStorageKb / 1024, 2),
    },
    cron: {
      ...cronMetrics,
      successRate24hPercent,
    },
  };
}
