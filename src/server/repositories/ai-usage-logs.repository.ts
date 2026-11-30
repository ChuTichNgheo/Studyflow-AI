import { and, desc, eq, gte, sql } from "drizzle-orm";
import type { PgExecutor } from "@/db/pg";
import {
  aiUsageLogs,
  type AI_ACTION_TYPES,
  type AI_KEY_SOURCES,
  type AI_USAGE_STATUSES,
  type AiUsageLog,
} from "@/db/pg/schema";

export type AiActionType = (typeof AI_ACTION_TYPES)[number];
export type AiKeySource = (typeof AI_KEY_SOURCES)[number];
export type AiUsageStatus = (typeof AI_USAGE_STATUSES)[number];

export interface CreateAiUsageLogInput {
  requestId: string;
  actionType: AiActionType;
  modelId: string;
  keySource: AiKeySource;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  quotaCost?: number;
  estimatedUsd?: string;
  status: AiUsageStatus;
  errorCode?: string | null;
  latencyMs?: number;
}

export interface AiUsageLogDTO {
  id: string;
  requestId: string;
  actionType: AiActionType;
  modelId: string;
  keySource: AiKeySource;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  quotaCost: number;
  estimatedUsd: string;
  status: AiUsageStatus;
  errorCode: string | null;
  latencyMs: number;
  createdAt: string;
}

export interface WorkspaceMonthlyAiStatsDTO {
  totalCalls: number;
  successCalls: number;
  managedCalls: number;
  byokCalls: number;
  totalTokens: number;
  estimatedUsd: string;
}

export function toAiUsageLogDTO(row: AiUsageLog): AiUsageLogDTO {
  return {
    id: row.id,
    requestId: row.requestId,
    actionType: row.actionType,
    modelId: row.modelId,
    keySource: row.keySource,
    promptTokens: row.promptTokens,
    completionTokens: row.completionTokens,
    totalTokens: row.totalTokens,
    quotaCost: row.quotaCost,
    estimatedUsd: row.estimatedUsd,
    status: row.status,
    errorCode: row.errorCode,
    latencyMs: row.latencyMs,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function insertAiUsageLogInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  userId: string,
  input: CreateAiUsageLogInput
): Promise<AiUsageLog> {
  const promptTokens = Math.max(0, Math.trunc(input.promptTokens ?? 0));
  const completionTokens = Math.max(0, Math.trunc(input.completionTokens ?? 0));
  const totalTokens = Math.max(
    promptTokens + completionTokens,
    Math.trunc(input.totalTokens ?? promptTokens + completionTokens)
  );
  const quotaCost = Math.max(0, Math.trunc(input.quotaCost ?? 0));
  const latencyMs = Math.max(0, Math.trunc(input.latencyMs ?? 0));

  const [inserted] = await db
    .insert(aiUsageLogs)
    .values({
      requestId: input.requestId,
      userId,
      workspaceId,
      actionType: input.actionType,
      modelId: input.modelId,
      keySource: input.keySource,
      promptTokens,
      completionTokens,
      totalTokens,
      quotaCost,
      estimatedUsd: input.estimatedUsd ?? "0.000000",
      status: input.status,
      errorCode: input.errorCode ?? null,
      latencyMs,
    })
    .returning();

  return inserted;
}

export async function listAiUsageLogsByWorkspace(
  db: PgExecutor,
  workspaceId: string,
  options?: { limit?: number; offset?: number }
): Promise<AiUsageLog[]> {
  const limit = Math.min(100, Math.max(1, options?.limit ?? 20));
  const offset = Math.max(0, options?.offset ?? 0);

  return db
    .select()
    .from(aiUsageLogs)
    .where(eq(aiUsageLogs.workspaceId, workspaceId))
    .orderBy(desc(aiUsageLogs.createdAt))
    .limit(limit)
    .offset(offset);
}

export async function getWorkspaceMonthlyAiStats(
  db: PgExecutor,
  workspaceId: string,
  sinceDate: Date
): Promise<WorkspaceMonthlyAiStatsDTO> {
  const [row] = await db
    .select({
      totalCalls: sql<number>`count(*)::int`,
      successCalls: sql<number>`count(*) FILTER (WHERE ${aiUsageLogs.status} = 'success')::int`,
      managedCalls: sql<number>`count(*) FILTER (WHERE ${aiUsageLogs.keySource} = 'managed' AND ${aiUsageLogs.status} = 'success')::int`,
      byokCalls: sql<number>`count(*) FILTER (WHERE ${aiUsageLogs.keySource} = 'byok' AND ${aiUsageLogs.status} = 'success')::int`,
      totalTokens: sql<number>`COALESCE(SUM(${aiUsageLogs.totalTokens}), 0)::int`,
      estimatedUsd: sql<string>`COALESCE(SUM(${aiUsageLogs.estimatedUsd}), 0)::numeric(12,6)::text`,
    })
    .from(aiUsageLogs)
    .where(
      and(
        eq(aiUsageLogs.workspaceId, workspaceId),
        gte(aiUsageLogs.createdAt, sinceDate)
      )
    );

  return {
    totalCalls: row?.totalCalls ?? 0,
    successCalls: row?.successCalls ?? 0,
    managedCalls: row?.managedCalls ?? 0,
    byokCalls: row?.byokCalls ?? 0,
    totalTokens: row?.totalTokens ?? 0,
    estimatedUsd: row?.estimatedUsd ?? "0.000000",
  };
}
