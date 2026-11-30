import { createGoogleGenerativeAI, google } from "@ai-sdk/google";
import type { LanguageModelV1 } from "ai";

export type AIModelTier = "deep" | "vision" | "primary" | "fast" | "fallback";
export type AIKeySource = "managed" | "byok";

export interface AIModelRoutingConfig {
  provider: "google";
  tierMode: "free-optimized";
  models: Record<AIModelTier, string>;
  hasApiKey: boolean;
  circuitState: "closed" | "open" | "half_open";
}

export class ManagedAiCircuitOpenError extends Error {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super(
      `Managed AI pool circuit breaker is open. Retry in ${retryAfterSeconds}s.`
    );
    this.name = "ManagedAiCircuitOpenError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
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

const MODEL_COOLDOWN_MS = 90_000;
const CIRCUIT_FAILURE_THRESHOLD = 3;
const CIRCUIT_OPEN_MS = 30_000;

interface ManagedCircuitState {
  consecutivePoolFailures: number;
  openUntilMs: number;
}

const globalState = globalThis as unknown as {
  __studyflowModelCooldown?: Map<string, number>;
  __studyflowManagedCircuit?: ManagedCircuitState;
};

const cooldownUntilByKey =
  globalState.__studyflowModelCooldown ?? new Map<string, number>();
globalState.__studyflowModelCooldown = cooldownUntilByKey;

const managedCircuit: ManagedCircuitState =
  globalState.__studyflowManagedCircuit ?? {
    consecutivePoolFailures: 0,
    openUntilMs: 0,
  };
globalState.__studyflowManagedCircuit = managedCircuit;

function sanitizeErrorMessage(raw: unknown): string {
  const msg = raw instanceof Error ? raw.message : String(raw);
  // Never leak Google API keys (AIza...) or bearer secrets into logs
  return msg
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, "[REDACTED_API_KEY]")
    .replace(/(x-goog-api-key|authorization)\s*[:=]\s*\S+/gi, "$1=[REDACTED]");
}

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

export function getAIModel(
  tier: AIModelTier = "primary",
  apiKey?: string
): LanguageModelV1 {
  const provider = apiKey ? createGoogleGenerativeAI({ apiKey }) : google;
  return provider(getAIModelId(tier));
}

export function isInvalidApiKeyError(error: unknown): boolean {
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    msg.includes("api_key_invalid") ||
    msg.includes("api key not valid") ||
    msg.includes("invalid api key") ||
    msg.includes("permission_denied") ||
    msg.includes("401") ||
    msg.includes("403")
  );
}

export function isTransientCapacityError(error: unknown): boolean {
  if (error instanceof ManagedAiCircuitOpenError) return true;
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    msg.includes("429") ||
    msg.includes("503") ||
    msg.includes("502") ||
    msg.includes("504") ||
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

export function getProviderCircuitState(nowMs: number = Date.now()): {
  state: "closed" | "open" | "half_open";
  consecutivePoolFailures: number;
  openUntilMs: number;
  retryAfterSeconds: number;
} {
  if (managedCircuit.openUntilMs > nowMs) {
    return {
      state: "open",
      consecutivePoolFailures: managedCircuit.consecutivePoolFailures,
      openUntilMs: managedCircuit.openUntilMs,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((managedCircuit.openUntilMs - nowMs) / 1000)
      ),
    };
  }
  if (managedCircuit.consecutivePoolFailures >= CIRCUIT_FAILURE_THRESHOLD) {
    return {
      state: "half_open",
      consecutivePoolFailures: managedCircuit.consecutivePoolFailures,
      openUntilMs: managedCircuit.openUntilMs,
      retryAfterSeconds: 0,
    };
  }
  return {
    state: "closed",
    consecutivePoolFailures: managedCircuit.consecutivePoolFailures,
    openUntilMs: 0,
    retryAfterSeconds: 0,
  };
}

export function resetProviderCircuitState(): void {
  managedCircuit.consecutivePoolFailures = 0;
  managedCircuit.openUntilMs = 0;
  cooldownUntilByKey.clear();
}

/**
 * Thực thi tác vụ AI kèm xoay vòng pool Gemini 3.x + AbortSignal.timeout + Circuit Breaker.
 * Hỗ trợ tiêm `apiKey` cục bộ cho BYOK (không làm bẩn `process.env` hay cache khóa).
 */
export async function withModelFallback<T>(
  tiers: AIModelTier[],
  runner: (
    model: LanguageModelV1,
    modelId: string,
    tier: AIModelTier,
    abortSignal: AbortSignal
  ) => Promise<T>,
  options?: {
    timeoutMs?: number;
    apiKey?: string;
    keySource?: AIKeySource;
    skipPoolFallback?: boolean;
  }
): Promise<{
  result: T;
  usedTier: AIModelTier;
  usedModelId: string;
  fallbackUsed: boolean;
}> {
  const keySource: AIKeySource =
    options?.keySource ?? (options?.apiKey ? "byok" : "managed");
  const now = Date.now();

  // Fail-fast circuit breaker applies ONLY to Managed pool (never blocks BYOK users)
  if (keySource === "managed") {
    const circuit = getProviderCircuitState(now);
    if (circuit.state === "open") {
      throw new ManagedAiCircuitOpenError(circuit.retryAfterSeconds);
    }
  }

  const timeoutMs = options?.timeoutMs ?? 18_000;
  const providerInstance = options?.apiKey
    ? createGoogleGenerativeAI({ apiKey: options.apiKey })
    : google;

  const allCandidates: Array<{ tier: AIModelTier; modelId: string }> = [];
  const seen = new Set<string>();

  for (const tier of tiers) {
    const modelId = getAIModelId(tier);
    if (!seen.has(modelId)) {
      seen.add(modelId);
      allCandidates.push({ tier, modelId });
    }
  }

  if (!options?.skipPoolFallback) {
    for (const poolId of FREE_POOL_FALLBACKS) {
      if (!seen.has(poolId)) {
        seen.add(poolId);
        allCandidates.push({ tier: "fallback", modelId: poolId });
      }
    }
  }

  const bucketPrefix = keySource === "byok" ? "byok:" : "managed:";
  const ordered = [
    ...allCandidates.filter(
      (c) => (cooldownUntilByKey.get(bucketPrefix + c.modelId) ?? 0) <= now
    ),
    ...allCandidates.filter(
      (c) => (cooldownUntilByKey.get(bucketPrefix + c.modelId) ?? 0) > now
    ),
  ];

  const primaryCandidateId = allCandidates[0]?.modelId;
  let lastError: unknown;

  for (const candidate of ordered) {
    try {
      const abortSignal = AbortSignal.timeout(timeoutMs);
      const result = await runner(
        providerInstance(candidate.modelId),
        candidate.modelId,
        candidate.tier,
        abortSignal
      );

      cooldownUntilByKey.delete(bucketPrefix + candidate.modelId);
      if (keySource === "managed") {
        managedCircuit.consecutivePoolFailures = 0;
        managedCircuit.openUntilMs = 0;
      }

      return {
        result,
        usedTier: candidate.tier,
        usedModelId: candidate.modelId,
        fallbackUsed:
          primaryCandidateId !== undefined &&
          candidate.modelId !== primaryCandidateId,
      };
    } catch (error) {
      lastError = error;

      // Invalid BYOK key should fail immediately without rotating through all 5 models
      if (keySource === "byok" && isInvalidApiKeyError(error)) {
        throw error;
      }

      if (isTransientCapacityError(error)) {
        cooldownUntilByKey.set(
          bucketPrefix + candidate.modelId,
          Date.now() + MODEL_COOLDOWN_MS
        );
      }

      console.warn(
        `[StudyFlow AI] Model "${candidate.modelId}" (${keySource}) failed -> rotating:`,
        sanitizeErrorMessage(error)
      );
    }
  }

  if (keySource === "managed" && isTransientCapacityError(lastError)) {
    managedCircuit.consecutivePoolFailures += 1;
    if (managedCircuit.consecutivePoolFailures >= CIRCUIT_FAILURE_THRESHOLD) {
      managedCircuit.openUntilMs = Date.now() + CIRCUIT_OPEN_MS;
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
    circuitState: getProviderCircuitState().state,
  };
}
