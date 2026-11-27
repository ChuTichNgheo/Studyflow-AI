import { google } from "@ai-sdk/google";
import type { LanguageModelV1 } from "ai";

export type AIModelTier = "deep" | "primary" | "fast" | "fallback";

export interface AIModelRoutingConfig {
  provider: "google";
  models: Record<AIModelTier, string>;
  hasApiKey: boolean;
}

const DEFAULT_MODELS: Record<AIModelTier, string> = {
  deep: "gemini-4-carbon",
  primary: "gemini-4-neon",
  fast: "gemini-4-hydrogen",
  fallback: "gemini-3.8-flash",
};

export function getAIModelId(tier: AIModelTier = "primary"): string {
  switch (tier) {
    case "deep":
      return process.env.AI_MODEL_DEEP?.trim() || DEFAULT_MODELS.deep;
    case "primary":
      return process.env.AI_MODEL_PRIMARY?.trim() || DEFAULT_MODELS.primary;
    case "fast":
      return process.env.AI_MODEL_FAST?.trim() || DEFAULT_MODELS.fast;
    case "fallback":
      return process.env.AI_MODEL_FALLBACK?.trim() || DEFAULT_MODELS.fallback;
  }
}

export function getAIModel(tier: AIModelTier = "primary"): LanguageModelV1 {
  const modelId = getAIModelId(tier);
  return google(modelId);
}

/**
 * Thực thi tác vụ AI kèm cơ chế fallback tự động theo thứ tự ưu tiên
 * (ví dụ deep -> primary -> fallback) để đảm bảo demo trước Hội đồng không bị gián đoạn.
 */
export async function withModelFallback<T>(
  tiers: AIModelTier[],
  runner: (model: LanguageModelV1, modelId: string, tier: AIModelTier) => Promise<T>
): Promise<{ result: T; usedTier: AIModelTier; usedModelId: string }> {
  const uniqueTiers = Array.from(new Set(tiers));
  let lastError: unknown;

  for (const tier of uniqueTiers) {
    const modelId = getAIModelId(tier);
    try {
      const result = await runner(getAIModel(tier), modelId, tier);
      return { result, usedTier: tier, usedModelId: modelId };
    } catch (error) {
      lastError = error;
      console.warn(
        `[StudyFlow AI] Model tier "${tier}" (${modelId}) failed, trying next fallback...`,
        error instanceof Error ? error.message : error
      );
    }
  }

  throw lastError;
}

export function getAIRoutingStatus(): AIModelRoutingConfig {
  return {
    provider: "google",
    models: {
      deep: getAIModelId("deep"),
      primary: getAIModelId("primary"),
      fast: getAIModelId("fast"),
      fallback: getAIModelId("fallback"),
    },
    hasApiKey: Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim()),
  };
}
