import { getMonthlyQuotaWindow, PLAN_LABELS } from "@/config/ai-plans";
import { getPgDb } from "@/db/pg";
import { getAIRoutingStatus } from "@/lib/ai/provider";
import { isByokEncryptionConfigured } from "@/lib/crypto/byok";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import {
  getWorkspaceMonthlyAiStats,
  listAiUsageLogsByWorkspace,
  toAiUsageLogDTO,
} from "@/server/repositories/ai-usage-logs.repository";
import { getWorkspaceQuotaSummary } from "@/server/repositories/quotas.repository";
import { listWorkspaceAiKeys } from "@/server/repositories/user-ai-keys.repository";

const ROUTE = "/api/settings/ai-quota";

export async function GET(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const pgDb = getPgDb();
    const monthlyWin = getMonthlyQuotaWindow(ctx.timezone);

    const [quotas, keys, monthlyStats, recentLogs] = await Promise.all([
      getWorkspaceQuotaSummary(
        pgDb,
        ctx.workspaceId,
        ctx.userId,
        ctx.plan,
        ctx.timezone
      ),
      listWorkspaceAiKeys(pgDb, ctx.workspaceId),
      getWorkspaceMonthlyAiStats(pgDb, ctx.workspaceId, monthlyWin.periodStartAt),
      listAiUsageLogsByWorkspace(pgDb, ctx.workspaceId, { limit: 10, offset: 0 }),
    ]);

    const activeGeminiKey =
      keys.find((k) => k.provider === "google_gemini" && k.isActive) ?? null;

    logEvent({
      level: "info",
      requestId,
      route: `GET ${ROUTE}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse(
      {
        plan: ctx.plan,
        planLabel: PLAN_LABELS[ctx.plan] ?? ctx.plan,
        quotas,
        activeKeySource: activeGeminiKey ? "byok" : "managed",
        activeByok: activeGeminiKey,
        byokEncryptionConfigured: isByokEncryptionConfigured(),
        routing: getAIRoutingStatus(),
        monthlyStats,
        recentLogs: recentLogs.map(toAiUsageLogDTO),
      },
      { requestId }
    );
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `GET ${ROUTE}`,
      startedAtMs,
    });
  }
}
