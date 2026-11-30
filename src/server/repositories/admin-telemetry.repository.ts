import { desc, eq, gte, ne, sql } from "drizzle-orm";
import type { PgExecutor } from "@/db/pg";
import {
  aiUsageLogs,
  chatMessages,
  notificationLogs,
  publicProfiles,
  pushSubscriptions,
  studySessions,
  users,
  workspaceQuotas,
  workspaces,
  type AI_ACTION_TYPES,
  type PUBLIC_VISIBILITIES,
  type USER_PLANS,
  type WORKSPACE_PERSONAS,
} from "@/db/pg/schema";

export interface AdminUserMetricsRow {
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  newUsersInWindow: number;
  onboardingCompletedCount: number;
  totalWorkspaces: number;
  dau1d: number;
  wau7d: number;
  mau30d: number;
  planDistribution: Record<(typeof USER_PLANS)[number], number>;
  personaDistribution: Record<(typeof WORKSPACE_PERSONAS)[number], number>;
}

export interface AdminAiModelBreakdownRow {
  modelId: string;
  calls: number;
  successCalls: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  totalTokens: number;
  estimatedUsd: number;
}

export interface AdminAiActionBreakdownRow {
  actionType: (typeof AI_ACTION_TYPES)[number];
  calls: number;
  estimatedUsd: number;
}

export interface AdminAiDailyTrendRow {
  date: string;
  calls: number;
  errorCalls: number;
  estimatedUsd: number;
}

export interface AdminAiMetricsRow {
  totalCalls: number;
  successCalls: number;
  errorCalls: number;
  rateLimitedCalls: number;
  quotaExceededCalls: number;
  refundedCalls: number;
  managedCalls: number;
  byokCalls: number;
  totalTokens: number;
  totalEstimatedUsd: number;
  managedEstimatedUsd: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  byModel: AdminAiModelBreakdownRow[];
  byAction: AdminAiActionBreakdownRow[];
  dailyTrend: AdminAiDailyTrendRow[];
}

export interface AdminTopPublicCvRow {
  slug: string;
  displayName: string;
  persona: (typeof WORKSPACE_PERSONAS)[number];
  visibility: (typeof PUBLIC_VISIBILITIES)[number];
  viewCount: number;
  pinEnabled: boolean;
  publishedAt: string | null;
}

export interface AdminPublicCvAndStorageRow {
  totalProfiles: number;
  publicCount: number;
  unlistedCount: number;
  privateCount: number;
  pinProtectedCount: number;
  totalCvViews: number;
  topPublicProfiles: AdminTopPublicCvRow[];
  totalStorageKb: number;
  workspacesWithMedia: number;
}

export interface AdminCronTypeHeartbeatRow {
  type: string;
  lastSentAt: string | null;
  countWindow: number;
  failedWindow: number;
}

export interface AdminCronHealthRow {
  last24hSent: number;
  last24hFailed: number;
  windowSent: number;
  windowFailed: number;
  byChannel: Record<"web_push" | "email" | "in_app", number>;
  heartbeats: AdminCronTypeHeartbeatRow[];
  activePushSubscriptions: number;
}

function toNumber(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Platform-wide aggregate user, workspace & retention counts.
 * Zero PII: never returns emails, display names, or raw user rows.
 */
export async function queryAdminUserMetrics(
  db: PgExecutor,
  sinceDate: Date,
  nowDate: Date = new Date()
): Promise<AdminUserMetricsRow> {
  const sinceIso = sinceDate.toISOString();
  const since1dIso = new Date(
    nowDate.getTime() - 1 * 24 * 60 * 60 * 1000
  ).toISOString();
  const since7dIso = new Date(
    nowDate.getTime() - 7 * 24 * 60 * 60 * 1000
  ).toISOString();
  const since30dIso = new Date(
    nowDate.getTime() - 30 * 24 * 60 * 60 * 1000
  ).toISOString();

  const [
    userSummaryRows,
    workspaceCountRows,
    planRows,
    personaRows,
    activityResult,
  ] = await Promise.all([
    db
      .select({
        totalUsers: sql<number>`count(*)::int`,
        activeUsers: sql<number>`count(*) FILTER (WHERE ${users.status} = 'active')::int`,
        suspendedUsers: sql<number>`count(*) FILTER (WHERE ${users.status} = 'suspended')::int`,
        newUsersInWindow: sql<number>`count(*) FILTER (WHERE ${users.createdAt} >= ${sinceIso}::timestamptz)::int`,
        onboardingCompletedCount: sql<number>`count(*) FILTER (WHERE ${users.onboardingCompletedAt} IS NOT NULL)::int`,
      })
      .from(users),
    db
      .select({
        totalWorkspaces: sql<number>`count(*)::int`,
      })
      .from(workspaces),
    db
      .select({
        plan: users.plan,
        count: sql<number>`count(*)::int`,
      })
      .from(users)
      .groupBy(users.plan),
    db
      .select({
        persona: workspaces.persona,
        count: sql<number>`count(*)::int`,
      })
      .from(workspaces)
      .groupBy(workspaces.persona),
    db.execute(sql`
      WITH recent_events AS (
        SELECT ${aiUsageLogs.userId} AS uid, ${aiUsageLogs.createdAt} AS ts
        FROM ${aiUsageLogs}
        WHERE ${aiUsageLogs.createdAt} >= ${since30dIso}::timestamptz
        UNION ALL
        SELECT ${studySessions.userId} AS uid, ${studySessions.updatedAt} AS ts
        FROM ${studySessions}
        WHERE ${studySessions.updatedAt} >= ${since30dIso}::timestamptz
        UNION ALL
        SELECT ${chatMessages.userId} AS uid, ${chatMessages.createdAt} AS ts
        FROM ${chatMessages}
        WHERE ${chatMessages.createdAt} >= ${since30dIso}::timestamptz
      )
      SELECT
        COUNT(DISTINCT uid) FILTER (WHERE ts >= ${since1dIso}::timestamptz)::int AS dau_1d,
        COUNT(DISTINCT uid) FILTER (WHERE ts >= ${since7dIso}::timestamptz)::int AS wau_7d,
        COUNT(DISTINCT uid)::int AS mau_30d
      FROM recent_events
    `),
  ]);

  const userSummary = userSummaryRows[0];
  const activityRows = activityResult as unknown as Array<{
    dau_1d?: number | string;
    wau_7d?: number | string;
    mau_30d?: number | string;
  }>;
  const activity = activityRows[0];

  const planDistribution: Record<(typeof USER_PLANS)[number], number> = {
    free: 0,
    student_pro: 0,
    pro: 0,
    enterprise: 0,
  };
  for (const row of planRows) {
    if (row.plan in planDistribution) {
      planDistribution[row.plan] = toNumber(row.count);
    }
  }

  const personaDistribution: Record<(typeof WORKSPACE_PERSONAS)[number], number> =
    {
      student: 0,
      educator: 0,
      pro: 0,
      team: 0,
    };
  for (const row of personaRows) {
    if (row.persona in personaDistribution) {
      personaDistribution[row.persona] = toNumber(row.count);
    }
  }

  return {
    totalUsers: toNumber(userSummary?.totalUsers),
    activeUsers: toNumber(userSummary?.activeUsers),
    suspendedUsers: toNumber(userSummary?.suspendedUsers),
    newUsersInWindow: toNumber(userSummary?.newUsersInWindow),
    onboardingCompletedCount: toNumber(userSummary?.onboardingCompletedCount),
    totalWorkspaces: toNumber(workspaceCountRows[0]?.totalWorkspaces),
    dau1d: toNumber(activity?.dau_1d),
    wau7d: toNumber(activity?.wau_7d),
    mau30d: toNumber(activity?.mau_30d),
    planDistribution,
    personaDistribution,
  };
}

/**
 * Platform-wide AI usage, latency (avg & p95), model/action breakdown, and daily trend.
 */
export async function queryAdminAiMetrics(
  db: PgExecutor,
  sinceDate: Date
): Promise<AdminAiMetricsRow> {
  const sinceIso = sinceDate.toISOString();
  const [summaryRows, modelRows, actionRows, dailyResult] = await Promise.all([
    db
      .select({
        totalCalls: sql<number>`count(*)::int`,
        successCalls: sql<number>`count(*) FILTER (WHERE ${aiUsageLogs.status} = 'success')::int`,
        errorCalls: sql<number>`count(*) FILTER (WHERE ${aiUsageLogs.status} = 'error')::int`,
        rateLimitedCalls: sql<number>`count(*) FILTER (WHERE ${aiUsageLogs.status} = 'rate_limited')::int`,
        quotaExceededCalls: sql<number>`count(*) FILTER (WHERE ${aiUsageLogs.status} = 'quota_exceeded')::int`,
        refundedCalls: sql<number>`count(*) FILTER (WHERE ${aiUsageLogs.status} = 'refunded')::int`,
        managedCalls: sql<number>`count(*) FILTER (WHERE ${aiUsageLogs.keySource} = 'managed')::int`,
        byokCalls: sql<number>`count(*) FILTER (WHERE ${aiUsageLogs.keySource} = 'byok')::int`,
        totalTokens: sql<number>`COALESCE(SUM(${aiUsageLogs.totalTokens}), 0)::bigint`,
        totalEstimatedUsd: sql<string>`COALESCE(SUM(${aiUsageLogs.estimatedUsd}), 0)::numeric(12,6)::text`,
        managedEstimatedUsd: sql<string>`COALESCE(SUM(${aiUsageLogs.estimatedUsd}) FILTER (WHERE ${aiUsageLogs.keySource} = 'managed'), 0)::numeric(12,6)::text`,
        avgLatencyMs: sql<number>`COALESCE(ROUND(AVG(${aiUsageLogs.latencyMs})), 0)::int`,
        p95LatencyMs: sql<number>`COALESCE(ROUND(percentile_cont(0.95) WITHIN GROUP (ORDER BY ${aiUsageLogs.latencyMs})), 0)::int`,
      })
      .from(aiUsageLogs)
      .where(gte(aiUsageLogs.createdAt, sinceDate)),
    db
      .select({
        modelId: aiUsageLogs.modelId,
        calls: sql<number>`count(*)::int`,
        successCalls: sql<number>`count(*) FILTER (WHERE ${aiUsageLogs.status} = 'success')::int`,
        avgLatencyMs: sql<number>`COALESCE(ROUND(AVG(${aiUsageLogs.latencyMs})), 0)::int`,
        p95LatencyMs: sql<number>`COALESCE(ROUND(percentile_cont(0.95) WITHIN GROUP (ORDER BY ${aiUsageLogs.latencyMs})), 0)::int`,
        totalTokens: sql<number>`COALESCE(SUM(${aiUsageLogs.totalTokens}), 0)::bigint`,
        estimatedUsd: sql<string>`COALESCE(SUM(${aiUsageLogs.estimatedUsd}), 0)::numeric(12,6)::text`,
      })
      .from(aiUsageLogs)
      .where(gte(aiUsageLogs.createdAt, sinceDate))
      .groupBy(aiUsageLogs.modelId)
      .orderBy(desc(sql`count(*)`))
      .limit(10),
    db
      .select({
        actionType: aiUsageLogs.actionType,
        calls: sql<number>`count(*)::int`,
        estimatedUsd: sql<string>`COALESCE(SUM(${aiUsageLogs.estimatedUsd}), 0)::numeric(12,6)::text`,
      })
      .from(aiUsageLogs)
      .where(gte(aiUsageLogs.createdAt, sinceDate))
      .groupBy(aiUsageLogs.actionType)
      .orderBy(desc(sql`count(*)`)),
    db.execute(sql`
      SELECT
        to_char(${aiUsageLogs.createdAt} AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS day_key,
        COUNT(*)::int AS calls,
        COUNT(*) FILTER (WHERE ${aiUsageLogs.status} = 'error')::int AS error_calls,
        COALESCE(SUM(${aiUsageLogs.estimatedUsd}), 0)::numeric(12,6)::text AS estimated_usd
      FROM ${aiUsageLogs}
      WHERE ${aiUsageLogs.createdAt} >= ${sinceIso}::timestamptz
      GROUP BY day_key
      ORDER BY day_key ASC
      LIMIT 30
    `),
  ]);

  const summary = summaryRows[0];
  const dailyRows = dailyResult as unknown as Array<{
    day_key: string;
    calls: number | string;
    error_calls: number | string;
    estimated_usd: string | number;
  }>;

  return {
    totalCalls: toNumber(summary?.totalCalls),
    successCalls: toNumber(summary?.successCalls),
    errorCalls: toNumber(summary?.errorCalls),
    rateLimitedCalls: toNumber(summary?.rateLimitedCalls),
    quotaExceededCalls: toNumber(summary?.quotaExceededCalls),
    refundedCalls: toNumber(summary?.refundedCalls),
    managedCalls: toNumber(summary?.managedCalls),
    byokCalls: toNumber(summary?.byokCalls),
    totalTokens: toNumber(summary?.totalTokens),
    totalEstimatedUsd: toNumber(summary?.totalEstimatedUsd),
    managedEstimatedUsd: toNumber(summary?.managedEstimatedUsd),
    avgLatencyMs: toNumber(summary?.avgLatencyMs),
    p95LatencyMs: toNumber(summary?.p95LatencyMs),
    byModel: modelRows.map((row) => ({
      modelId: row.modelId,
      calls: toNumber(row.calls),
      successCalls: toNumber(row.successCalls),
      avgLatencyMs: toNumber(row.avgLatencyMs),
      p95LatencyMs: toNumber(row.p95LatencyMs),
      totalTokens: toNumber(row.totalTokens),
      estimatedUsd: toNumber(row.estimatedUsd),
    })),
    byAction: actionRows.map((row) => ({
      actionType: row.actionType,
      calls: toNumber(row.calls),
      estimatedUsd: toNumber(row.estimatedUsd),
    })),
    dailyTrend: dailyRows.map((row) => ({
      date: row.day_key,
      calls: toNumber(row.calls),
      errorCalls: toNumber(row.error_calls),
      estimatedUsd: toNumber(row.estimated_usd),
    })),
  };
}

/**
 * Public CV (/p/[slug]) counts, total views, allowlisted top showcase profiles, and R2 storage totals.
 * Never returns email, userId, workspaceId, or pinHash.
 */
export async function queryAdminPublicCvAndStorageMetrics(
  db: PgExecutor
): Promise<AdminPublicCvAndStorageRow> {
  const [profileSummaryRows, topRows, storageRows] = await Promise.all([
    db
      .select({
        totalProfiles: sql<number>`count(*)::int`,
        publicCount: sql<number>`count(*) FILTER (WHERE ${publicProfiles.visibility} = 'public')::int`,
        unlistedCount: sql<number>`count(*) FILTER (WHERE ${publicProfiles.visibility} = 'unlisted')::int`,
        privateCount: sql<number>`count(*) FILTER (WHERE ${publicProfiles.visibility} = 'private')::int`,
        pinProtectedCount: sql<number>`count(*) FILTER (WHERE ${publicProfiles.pinEnabled} = true)::int`,
        totalCvViews: sql<number>`COALESCE(SUM(${publicProfiles.viewCount}), 0)::bigint`,
      })
      .from(publicProfiles),
    db
      .select({
        slug: publicProfiles.slug,
        displayName: publicProfiles.displayName,
        persona: workspaces.persona,
        visibility: publicProfiles.visibility,
        viewCount: publicProfiles.viewCount,
        pinEnabled: publicProfiles.pinEnabled,
        publishedAt: publicProfiles.publishedAt,
      })
      .from(publicProfiles)
      .innerJoin(workspaces, eq(publicProfiles.workspaceId, workspaces.id))
      .where(ne(publicProfiles.visibility, "private"))
      .orderBy(desc(publicProfiles.viewCount), desc(publicProfiles.updatedAt))
      .limit(5),
    db
      .select({
        totalStorageKb: sql<number>`COALESCE(SUM(${workspaceQuotas.used}), 0)::bigint`,
        workspacesWithMedia: sql<number>`count(*) FILTER (WHERE ${workspaceQuotas.used} > 0)::int`,
      })
      .from(workspaceQuotas)
      .where(eq(workspaceQuotas.quotaType, "storage_kb")),
  ]);

  const summary = profileSummaryRows[0];
  const storage = storageRows[0];

  return {
    totalProfiles: toNumber(summary?.totalProfiles),
    publicCount: toNumber(summary?.publicCount),
    unlistedCount: toNumber(summary?.unlistedCount),
    privateCount: toNumber(summary?.privateCount),
    pinProtectedCount: toNumber(summary?.pinProtectedCount),
    totalCvViews: toNumber(summary?.totalCvViews),
    topPublicProfiles: topRows.map((row) => ({
      slug: row.slug,
      displayName: row.displayName,
      persona: row.persona,
      visibility: row.visibility,
      viewCount: toNumber(row.viewCount),
      pinEnabled: row.pinEnabled,
      publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    })),
    totalStorageKb: toNumber(storage?.totalStorageKb),
    workspacesWithMedia: toNumber(storage?.workspacesWithMedia),
  };
}

/**
 * Cloud Cron & Notification delivery health across Web Push, Resend Email, and In-App channels.
 */
export async function queryAdminCronHealthMetrics(
  db: PgExecutor,
  sinceDate: Date,
  nowDate: Date = new Date()
): Promise<AdminCronHealthRow> {
  const since24hIso = new Date(
    nowDate.getTime() - 24 * 60 * 60 * 1000
  ).toISOString();

  const [summaryRows, channelRows, typeRows, pushSubRows] = await Promise.all([
    db
      .select({
        last24hSent: sql<number>`count(*) FILTER (WHERE ${notificationLogs.sentAt} >= ${since24hIso}::timestamptz AND ${notificationLogs.status} = 'sent')::int`,
        last24hFailed: sql<number>`count(*) FILTER (WHERE ${notificationLogs.sentAt} >= ${since24hIso}::timestamptz AND ${notificationLogs.status} = 'failed')::int`,
        windowSent: sql<number>`count(*) FILTER (WHERE ${notificationLogs.status} = 'sent')::int`,
        windowFailed: sql<number>`count(*) FILTER (WHERE ${notificationLogs.status} = 'failed')::int`,
      })
      .from(notificationLogs)
      .where(gte(notificationLogs.sentAt, sinceDate)),
    db
      .select({
        channel: notificationLogs.channel,
        count: sql<number>`count(*)::int`,
      })
      .from(notificationLogs)
      .where(gte(notificationLogs.sentAt, sinceDate))
      .groupBy(notificationLogs.channel),
    db
      .select({
        type: notificationLogs.type,
        lastSentAt: sql<Date | string | null>`MAX(${notificationLogs.sentAt})`,
        countWindow: sql<number>`count(*)::int`,
        failedWindow: sql<number>`count(*) FILTER (WHERE ${notificationLogs.status} = 'failed')::int`,
      })
      .from(notificationLogs)
      .where(gte(notificationLogs.sentAt, sinceDate))
      .groupBy(notificationLogs.type)
      .orderBy(desc(sql`count(*)`)),
    db
      .select({
        activePushSubscriptions: sql<number>`count(*) FILTER (WHERE ${pushSubscriptions.isActive} = true)::int`,
      })
      .from(pushSubscriptions),
  ]);

  const summary = summaryRows[0];
  const byChannel: Record<"web_push" | "email" | "in_app", number> = {
    web_push: 0,
    email: 0,
    in_app: 0,
  };
  for (const row of channelRows) {
    if (row.channel in byChannel) {
      byChannel[row.channel as keyof typeof byChannel] = toNumber(row.count);
    }
  }

  return {
    last24hSent: toNumber(summary?.last24hSent),
    last24hFailed: toNumber(summary?.last24hFailed),
    windowSent: toNumber(summary?.windowSent),
    windowFailed: toNumber(summary?.windowFailed),
    byChannel,
    heartbeats: typeRows.map((row) => ({
      type: row.type,
      lastSentAt:
        row.lastSentAt instanceof Date
          ? row.lastSentAt.toISOString()
          : typeof row.lastSentAt === "string"
            ? new Date(row.lastSentAt).toISOString()
            : null,
      countWindow: toNumber(row.countWindow),
      failedWindow: toNumber(row.failedWindow),
    })),
    activePushSubscriptions: toNumber(pushSubRows[0]?.activePushSubscriptions),
  };
}
