import { generateText } from "ai";
import {
  estimateAiCostUsd,
  getDailyQuotaWindow,
  getMonthlyQuotaWindow,
  getPlanQuotaLimit,
  type AiRateLimitBucket,
} from "@/config/ai-plans";
import type { PgDatabase, PgExecutor } from "@/db/pg";
import {
  getAIModel,
  isApiKeyConfigured,
  isInvalidApiKeyError,
  isTransientCapacityError,
  ManagedAiCircuitOpenError,
  type AIKeySource,
} from "@/lib/ai/provider";
import {
  buildByokAad,
  ByokCryptoError,
  decryptByokKey,
  isByokEncryptionConfigured,
} from "@/lib/crypto/byok";
import {
  aiUpstreamError,
  ApiError,
  quotaExceededError,
  validationError,
} from "@/lib/http/errors";
import type { WorkspaceContext } from "@/server/auth/workspace-context";
import {
  insertAiUsageLogInWorkspace,
  type AiActionType,
} from "@/server/repositories/ai-usage-logs.repository";
import {
  refundWorkspaceQuotaAtomic,
  reserveManagedQuotaBundleAtomic,
  type QuotaSnapshotDTO,
} from "@/server/repositories/quotas.repository";
import {
  getActiveWorkspaceAiKeySecret,
  touchWorkspaceAiKeyLastUsed,
} from "@/server/repositories/user-ai-keys.repository";
import { enforceAiRateLimit } from "./rate-limit.service";

export type GuardedAiContext = Pick<
  WorkspaceContext,
  "userId" | "workspaceId" | "plan" | "timezone" | "requestId"
>;

export interface GuardedAiRuntime {
  apiKey?: string;
  keySource: AIKeySource;
  requestId: string;
}

export interface TokenUsageMetrics {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface QuotaMetaPayload extends Record<string, unknown> {
  keySource: AIKeySource;
  plan: string;
  quotaBypassedByok: boolean;
  primary: QuotaSnapshotDTO | null;
  daily: QuotaSnapshotDTO | null;
}

export interface GuardedAiExecutionOptions<T> {
  actionType: AiActionType;
  quotaBucket: "ai_credits_monthly" | "ocr_monthly";
  quotaCost?: number;
  rateLimitBucket?: AiRateLimitBucket;
  skipQuota?: boolean;
  skipRateLimit?: boolean;
  existingRuntime?: GuardedAiRuntime;
  extractUsage?: (result: T) => TokenUsageMetrics | null | undefined;
  execute: (runtime: GuardedAiRuntime) => Promise<{
    result: T;
    usedModelId: string;
    fallbackUsed?: boolean;
  }>;
}

export interface GuardedAiExecutionResult<T> {
  result: T;
  usedModelId: string;
  fallbackUsed: boolean;
  keySource: AIKeySource;
  runtime: GuardedAiRuntime;
  usage: TokenUsageMetrics;
  estimatedUsd: string;
  quota: QuotaMetaPayload | null;
}

/**
 * Safely extracts token metrics from Vercel AI SDK (`generateText` / `generateObject`) results.
 */
export function extractAiSdkUsage(value: unknown): TokenUsageMetrics {
  if (typeof value === "object" && value !== null && "usage" in value) {
    const usage = (value as { usage?: Record<string, unknown> }).usage;
    if (usage && typeof usage === "object") {
      const promptTokens = Number(usage.promptTokens ?? 0);
      const completionTokens = Number(usage.completionTokens ?? 0);
      const totalTokens = Number(
        usage.totalTokens ?? promptTokens + completionTokens
      );
      return {
        promptTokens: Number.isFinite(promptTokens)
          ? Math.max(0, Math.trunc(promptTokens))
          : 0,
        completionTokens: Number.isFinite(completionTokens)
          ? Math.max(0, Math.trunc(completionTokens))
          : 0,
        totalTokens: Number.isFinite(totalTokens)
          ? Math.max(0, Math.trunc(totalTokens))
          : 0,
      };
    }
  }
  return { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
}

async function safeLogUsage(
  db: PgExecutor,
  ctx: Pick<GuardedAiContext, "workspaceId" | "userId" | "requestId">,
  entry: Parameters<typeof insertAiUsageLogInWorkspace>[3]
): Promise<void> {
  try {
    await insertAiUsageLogInWorkspace(db, ctx.workspaceId, ctx.userId, entry);
  } catch (err) {
    console.warn(
      "[StudyFlow AI] Failed to persist ai_usage_logs:",
      err instanceof Error ? err.message : "unknown error"
    );
  }
}

/**
 * Resolves the active API key for a workspace:
 * 1. Active BYOK `google_gemini` key (decrypted with workspace+provider AAD).
 * 2. Fallback to Managed server `GOOGLE_GENERATIVE_AI_API_KEY`.
 */
export async function resolveWorkspaceAiRuntime(
  db: PgExecutor,
  ctx: Pick<GuardedAiContext, "workspaceId" | "requestId">
): Promise<GuardedAiRuntime> {
  const activeKey = await getActiveWorkspaceAiKeySecret(
    db,
    ctx.workspaceId,
    "google_gemini"
  );

  if (activeKey) {
    if (!isByokEncryptionConfigured()) {
      throw aiUpstreamError(
        "Máy chủ chưa cấu hình BYOK_ENCRYPTION_KEY để giải mã khóa cá nhân của bạn."
      );
    }
    try {
      const plaintext = decryptByokKey(activeKey, {
        aad: buildByokAad(ctx.workspaceId, activeKey.provider),
      });
      return {
        apiKey: plaintext,
        keySource: "byok",
        requestId: ctx.requestId,
      };
    } catch (err) {
      if (err instanceof ByokCryptoError) {
        throw aiUpstreamError(
          "Không thể giải mã khóa BYOK hiện tại. Vui lòng lưu lại khóa mới trong Cài đặt → AI & BYOK."
        );
      }
      throw err;
    }
  }

  if (!isApiKeyConfigured()) {
    throw aiUpstreamError(
      "Chưa cấu hình GOOGLE_GENERATIVE_AI_API_KEY trên máy chủ. Bạn có thể gắn khóa BYOK Gemini trong Cài đặt → AI & BYOK."
    );
  }

  return {
    apiKey: undefined,
    keySource: "managed",
    requestId: ctx.requestId,
  };
}

/**
 * Centralized AI Cost Guard:
 * 1. Sliding-window rate limit per userId/action.
 * 2. Resolves BYOK vs Managed key source.
 * 3. For Managed calls (when `!skipQuota`), atomically reserves monthly + daily quota in Postgres.
 * 4. Executes AI call, records tokens/USD/latency to `ai_usage_logs`.
 * 5. Automatically refunds reserved quota if upstream fails before producing a result.
 */
export async function runGuardedAiExecution<T>(
  db: PgDatabase,
  ctx: GuardedAiContext,
  options: GuardedAiExecutionOptions<T>
): Promise<GuardedAiExecutionResult<T>> {
  const startedAtMs = Date.now();
  const quotaCost = options.skipQuota ? 0 : (options.quotaCost ?? 1);
  const rateLimitBucket: AiRateLimitBucket =
    options.rateLimitBucket ??
    (options.actionType === "ocr_timetable"
      ? "ocr_timetable"
      : options.actionType === "ocr_subject_item"
        ? "ocr_subject_item"
        : options.actionType === "brief_generation"
          ? "brief_generation"
          : options.actionType === "portfolio_summary"
            ? "portfolio_summary"
            : "chat");

  // 1. Rate Limit
  if (!options.skipRateLimit) {
    try {
      enforceAiRateLimit(ctx.userId, rateLimitBucket);
    } catch (err) {
      await safeLogUsage(db, ctx, {
        requestId: ctx.requestId,
        actionType: options.actionType,
        modelId: "rate-limiter",
        keySource: options.existingRuntime?.keySource ?? "managed",
        quotaCost: 0,
        status: "rate_limited",
        errorCode: "RATE_LIMITED",
        latencyMs: Date.now() - startedAtMs,
      });
      throw err;
    }
  }

  // 2. Key Source Resolution (BYOK vs Managed)
  const runtime =
    options.existingRuntime ?? (await resolveWorkspaceAiRuntime(db, ctx));

  // 3. Atomic Managed Quota Reservation (BYOK bypasses managed quota)
  let reservedPrimary: { period: string; quotaType: "ai_credits_monthly" | "ocr_monthly"; cost: number } | null = null;
  let reservedDaily: { period: string; quotaType: "ai_requests_daily"; cost: number } | null = null;
  let quotaMeta: QuotaMetaPayload | null = null;

  if (runtime.keySource === "byok") {
    quotaMeta = {
      keySource: "byok",
      plan: ctx.plan,
      quotaBypassedByok: true,
      primary: null,
      daily: null,
    };
  } else if (quotaCost > 0) {
    const monthlyWin = getMonthlyQuotaWindow(ctx.timezone, startedAtMs);
    const dailyWin = getDailyQuotaWindow(ctx.timezone, startedAtMs);

    const primarySpec = {
      period: monthlyWin.period,
      quotaType: options.quotaBucket,
      quotaLimit: getPlanQuotaLimit(ctx.plan, options.quotaBucket),
      resetAt: monthlyWin.resetAt,
      cost: quotaCost,
    };
    const dailySpec = {
      period: dailyWin.period,
      quotaType: "ai_requests_daily" as const,
      quotaLimit: getPlanQuotaLimit(ctx.plan, "ai_requests_daily"),
      resetAt: dailyWin.resetAt,
      cost: 1,
    };

    const reserveRes = await reserveManagedQuotaBundleAtomic(
      db,
      ctx.workspaceId,
      ctx.userId,
      {
        primary: primarySpec,
        daily: dailySpec,
      }
    );

    if (!reserveRes.allowed) {
      const deniedSnapshot =
        reserveRes.deniedBucket === "ai_requests_daily"
          ? reserveRes.daily ?? reserveRes.primary
          : reserveRes.primary;

      const denialMeta: QuotaMetaPayload = {
        keySource: "managed",
        plan: ctx.plan,
        quotaBypassedByok: false,
        primary: reserveRes.primary,
        daily: reserveRes.daily ?? null,
        deniedBucket: reserveRes.deniedBucket,
      };

      await safeLogUsage(db, ctx, {
        requestId: ctx.requestId,
        actionType: options.actionType,
        modelId: "quota-guard",
        keySource: "managed",
        quotaCost: 0,
        status: "quota_exceeded",
        errorCode: "QUOTA_EXCEEDED",
        latencyMs: Date.now() - startedAtMs,
      });

      const bucketLabel =
        reserveRes.deniedBucket === "ocr_monthly"
          ? "lượt OCR ảnh AI tháng này"
          : reserveRes.deniedBucket === "ai_requests_daily"
            ? "lượt gọi AI trong ngày hôm nay"
            : "tín dụng AI tháng này";

      throw quotaExceededError(
        `Bạn đã dùng hết ${deniedSnapshot.used}/${deniedSnapshot.limit} ${bucketLabel}. Nâng cấp gói hoặc gắn khóa BYOK Gemini trong Cài đặt → AI & BYOK để dùng không giới hạn.`,
        denialMeta
      );
    }

    reservedPrimary = {
      period: primarySpec.period,
      quotaType: primarySpec.quotaType,
      cost: primarySpec.cost,
    };
    reservedDaily = {
      period: dailySpec.period,
      quotaType: dailySpec.quotaType,
      cost: dailySpec.cost,
    };
    quotaMeta = {
      keySource: "managed",
      plan: ctx.plan,
      quotaBypassedByok: false,
      primary: reserveRes.primary,
      daily: reserveRes.daily ?? null,
    };
  }

  // 4. Execute AI Call + Telemetry + Refund on Failure
  const callStartedAtMs = Date.now();
  try {
    const execRes = await options.execute(runtime);
    const latencyMs = Math.max(0, Date.now() - callStartedAtMs);
    const usage =
      options.extractUsage?.(execRes.result) ??
      extractAiSdkUsage(execRes.result);
    const estimatedUsd = estimateAiCostUsd(
      execRes.usedModelId,
      usage.promptTokens,
      usage.completionTokens
    );

    await safeLogUsage(db, ctx, {
      requestId: ctx.requestId,
      actionType: options.actionType,
      modelId: execRes.usedModelId,
      keySource: runtime.keySource,
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      totalTokens: usage.totalTokens,
      quotaCost: runtime.keySource === "managed" ? quotaCost : 0,
      estimatedUsd,
      status: "success",
      latencyMs,
    });

    if (runtime.keySource === "byok") {
      touchWorkspaceAiKeyLastUsed(db, ctx.workspaceId, "google_gemini").catch(
        () => undefined
      );
    }

    return {
      result: execRes.result,
      usedModelId: execRes.usedModelId,
      fallbackUsed: Boolean(execRes.fallbackUsed),
      keySource: runtime.keySource,
      runtime,
      usage,
      estimatedUsd,
      quota: quotaMeta,
    };
  } catch (err) {
    const latencyMs = Math.max(0, Date.now() - callStartedAtMs);

    // Refund reserved managed quota on any upstream failure before returning output
    let refunded = false;
    if (reservedPrimary) {
      await refundWorkspaceQuotaAtomic(db, ctx.workspaceId, reservedPrimary).catch(
        () => undefined
      );
      refunded = true;
    }
    if (reservedDaily) {
      await refundWorkspaceQuotaAtomic(db, ctx.workspaceId, reservedDaily).catch(
        () => undefined
      );
    }

    const errorCode =
      err instanceof ApiError
        ? err.code
        : err instanceof ManagedAiCircuitOpenError
          ? "AI_CIRCUIT_OPEN"
          : runtime.keySource === "byok" && isInvalidApiKeyError(err)
            ? "BYOK_KEY_INVALID"
            : "AI_UPSTREAM_UNAVAILABLE";

    await safeLogUsage(db, ctx, {
      requestId: ctx.requestId,
      actionType: options.actionType,
      modelId: "upstream-error",
      keySource: runtime.keySource,
      quotaCost: 0,
      status: refunded ? "refunded" : "error",
      errorCode,
      latencyMs,
    });

    if (err instanceof ApiError) {
      throw err;
    }

    if (runtime.keySource === "byok" && isInvalidApiKeyError(err)) {
      throw aiUpstreamError(
        "Khóa BYOK Google Gemini của bạn không hợp lệ hoặc đã hết quyền truy cập. Vui lòng kiểm tra lại trong Cài đặt → AI & BYOK."
      );
    }

    if (err instanceof ManagedAiCircuitOpenError) {
      throw aiUpstreamError(
        `Hệ thống AI đang quá tải tạm thời. Vui lòng thử lại sau ${err.retryAfterSeconds} giây (các tính năng lịch học & dữ liệu vẫn hoạt động bình thường).`
      );
    }

    if (isTransientCapacityError(err)) {
      throw aiUpstreamError();
    }

    throw aiUpstreamError(
      "Không thể kết nối AI lúc này (hạn mức đã được hoàn lại). Vui lòng thử lại sau ít giây."
    );
  }
}

/**
 * Records auxiliary AI calls within an already-guarded request (e.g. Phase 2 of /api/chat
 * or nested tool calls) using the same `requestId` and `quotaCost: 0` (no double charge).
 */
export async function recordAuxiliaryAiUsage(
  db: PgExecutor,
  ctx: Pick<GuardedAiContext, "workspaceId" | "userId" | "requestId">,
  entry: {
    actionType: AiActionType;
    modelId: string;
    keySource: AIKeySource;
    usage?: TokenUsageMetrics;
    status: "success" | "error";
    errorCode?: string | null;
    latencyMs: number;
  }
): Promise<void> {
  const promptTokens = entry.usage?.promptTokens ?? 0;
  const completionTokens = entry.usage?.completionTokens ?? 0;
  const totalTokens = entry.usage?.totalTokens ?? promptTokens + completionTokens;
  const estimatedUsd = estimateAiCostUsd(
    entry.modelId,
    promptTokens,
    completionTokens
  );

  await safeLogUsage(db, ctx, {
    requestId: ctx.requestId,
    actionType: entry.actionType,
    modelId: entry.modelId,
    keySource: entry.keySource,
    promptTokens,
    completionTokens,
    totalTokens,
    quotaCost: 0,
    estimatedUsd,
    status: entry.status,
    errorCode: entry.errorCode ?? null,
    latencyMs: entry.latencyMs,
  });
}

/**
 * Lightweight live verification ping for a user-supplied Google Gemini BYOK key before saving.
 */
export async function verifyGeminiByokKey(apiKey: string): Promise<{
  verifiedAt: Date;
  modelId: string;
}> {
  const trimmed = apiKey.trim();
  if (trimmed.length < 16 || trimmed.length > 256) {
    throw validationError("API key Google Gemini không đúng độ dài hợp lệ.");
  }

  try {
    const model = getAIModel("fast", trimmed);
    await generateText({
      model,
      prompt: "Reply with OK.",
      maxTokens: 4,
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(8_000),
    });

    return {
      verifiedAt: new Date(),
      modelId: model.modelId,
    };
  } catch (err) {
    if (isInvalidApiKeyError(err)) {
      throw validationError(
        "API key Google Gemini không hợp lệ hoặc chưa bật Generative Language API."
      );
    }
    throw aiUpstreamError(
      "Không thể kiểm chứng khóa Gemini lúc này (Google AI tạm bận). Bạn có thể thử lại hoặc bỏ chọn Kiểm thử để lưu trước."
    );
  }
}
