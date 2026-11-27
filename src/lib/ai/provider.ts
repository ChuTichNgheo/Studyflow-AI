import { google } from "@ai-sdk/google";
import type { LanguageModelV1 } from "ai";

export type AIModelTier = "deep" | "vision" | "primary" | "fast" | "fallback";

export interface AIModelRoutingConfig {
  provider: "google";
  tierMode: "free-optimized";
  models: Record<AIModelTier, string>;
  hasApiKey: boolean;
}

/**
 * Cấu hình tối ưu cho Google AI Studio Free Tier (đã kiểm chứng trực tiếp HTTP 200 trên dòng Gemini 3.x):
 * - primary (chat): gemini-3.5-flash-lite (15 RPM, 500 RPD) — ~2.5s, chịu tải cao
 * - fast (worker) : gemini-3.1-flash-lite (15 RPM, 500 RPD) — ~2.5s, quỹ 500 RPD riêng
 * - fallback      : gemini-3.6-flash (5 RPM, 20 RPD)
 * - vision / deep : gemini-3.8-flash (5 RPM, 20 RPD) — mạnh nhất bản Free
 */
const DEFAULT_MODELS: Record<AIModelTier, string> = {
  deep: "gemini-3.8-flash",
  vision: "gemini-3.8-flash",
  primary: "gemini-3.5-flash-lite",
  fast: "gemini-3.1-flash-lite",
  fallback: "gemini-3.6-flash",
};

// Chỉ giữ các model Gemini 3.x còn hoạt động cho tài khoản mới (không dùng 2.5 đã đóng 404)
const FREE_POOL_FALLBACKS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.7-flash",
  "gemini-3.8-flash",
];

// Cooldown 90 giây cho model vừa dính 429 hoặc 503 High Demand
const globalCooldown = globalThis as unknown as {
  __studyflowModelCooldown?: Map<string, number>;
};
const cooldownUntilByModel =
  globalCooldown.__studyflowModelCooldown ?? new Map<string, number>();
globalCooldown.__studyflowModelCooldown = cooldownUntilByModel;

export function isApiKeyConfigured(): boolean {
  const key = process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ?? "";
  return key.length > 10 && !key.startsWith("your_");
}

export function getAIModelId(tier: AIModelTier = "primary"): string {
  switch (tier) {
    case "deep":
      return process.env.AI_MODEL_DEEP?.trim() || DEFAULT_MODELS.deep;
    case "vision":
      return process.env.AI_MODEL_VISION?.trim() || DEFAULT_MODELS.vision;
    case "primary":
      return process.env.AI_MODEL_PRIMARY?.trim() || DEFAULT_MODELS.primary;
    case "fast":
      return process.env.AI_MODEL_FAST?.trim() || DEFAULT_MODELS.fast;
    case "fallback":
      return process.env.AI_MODEL_FALLBACK?.trim() || DEFAULT_MODELS.fallback;
  }
}

export function getAIModel(tier: AIModelTier = "primary"): LanguageModelV1 {
  return google(getAIModelId(tier));
}

function isTransientCapacityError(error: unknown): boolean {
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    msg.includes("429") ||
    msg.includes("503") ||
    msg.includes("high demand") ||
    msg.includes("overloaded") ||
    msg.includes("unavailable") ||
    msg.includes("rate limit") ||
    msg.includes("quota") ||
    msg.includes("resource_exhausted") ||
    msg.includes("timeout") ||
    msg.includes("aborted")
  );
}

/**
 * Thực thi tác vụ AI kèm xoay vòng pool Free Tier tức thì + AbortSignal.timeout cho từng model
 * để đảm bảo không bao giờ treo quá lâu.
 */
export async function withModelFallback<T>(
  tiers: AIModelTier[],
  runner: (
    model: LanguageModelV1,
    modelId: string,
    tier: AIModelTier,
    abortSignal: AbortSignal
  ) => Promise<T>,
  options?: { timeoutMs?: number }
): Promise<{ result: T; usedTier: AIModelTier; usedModelId: string }> {
  const timeoutMs = options?.timeoutMs ?? 18_000;
  const allCandidates: Array<{ tier: AIModelTier; modelId: string }> = [];
  const seen = new Set<string>();

  for (const tier of tiers) {
    const modelId = getAIModelId(tier);
    if (!seen.has(modelId)) {
      seen.add(modelId);
      allCandidates.push({ tier, modelId });
    }
  }

  for (const poolId of FREE_POOL_FALLBACKS) {
    if (!seen.has(poolId)) {
      seen.add(poolId);
      allCandidates.push({ tier: "fallback", modelId: poolId });
    }
  }

  const now = Date.now();
  const ordered = [
    ...allCandidates.filter((c) => (cooldownUntilByModel.get(c.modelId) ?? 0) <= now),
    ...allCandidates.filter((c) => (cooldownUntilByModel.get(c.modelId) ?? 0) > now),
  ];

  let lastError: unknown;

  for (const candidate of ordered) {
    try {
      const abortSignal = AbortSignal.timeout(timeoutMs);
      const result = await runner(
        google(candidate.modelId),
        candidate.modelId,
        candidate.tier,
        abortSignal
      );
      cooldownUntilByModel.delete(candidate.modelId);
      return {
        result,
        usedTier: candidate.tier,
        usedModelId: candidate.modelId,
      };
    } catch (error) {
      lastError = error;
      if (isTransientCapacityError(error)) {
        cooldownUntilByModel.set(candidate.modelId, Date.now() + 90_000);
      }
      console.warn(
        `[StudyFlow AI] Model "${candidate.modelId}" failed -> rotating instantly:`,
        error instanceof Error ? error.message : error
      );
    }
  }

  throw lastError;
}

export function getAIRoutingStatus(): AIModelRoutingConfig {
  return {
    provider: "google",
    tierMode: "free-optimized",
    models: {
      deep: getAIModelId("deep"),
      vision: getAIModelId("vision"),
      primary: getAIModelId("primary"),
      fast: getAIModelId("fast"),
      fallback: getAIModelId("fallback"),
    },
    hasApiKey: isApiKeyConfigured(),
  };
}
