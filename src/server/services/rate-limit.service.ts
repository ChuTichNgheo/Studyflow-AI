import { AI_RATE_LIMITS, type AiRateLimitBucket, type RateLimitRule } from "@/config/ai-plans";
import { rateLimitedError } from "@/lib/http/errors";

export interface RateLimitCheckResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

const MAX_STORE_KEYS = 2_000;

const globalRateLimiter = globalThis as unknown as {
  __studyflowRateLimitBuckets?: Map<string, number[]>;
};

const buckets =
  globalRateLimiter.__studyflowRateLimitBuckets ?? new Map<string, number[]>();
globalRateLimiter.__studyflowRateLimitBuckets = buckets;

function pruneStoreIfNeeded(nowMs: number, maxWindowMs: number): void {
  if (buckets.size < MAX_STORE_KEYS) return;
  for (const [key, timestamps] of buckets.entries()) {
    const fresh = timestamps.filter((t) => nowMs - t < maxWindowMs);
    if (fresh.length === 0) {
      buckets.delete(key);
    } else {
      buckets.set(key, fresh);
    }
  }
}

/**
 * Sliding-window rate limiter keyed by `<bucket>:<subjectId>`.
 * Designed with a minimal synchronous contract so it can swap to Redis/Upstash in Phase 9+.
 */
export function checkRateLimit(
  key: string,
  rule: RateLimitRule,
  nowMs: number = Date.now()
): RateLimitCheckResult {
  pruneStoreIfNeeded(nowMs, rule.windowMs);

  const windowStart = nowMs - rule.windowMs;
  const existing = buckets.get(key) ?? [];
  const active = existing.filter((ts) => ts > windowStart);

  if (active.length >= rule.limit) {
    buckets.set(key, active);
    const oldest = active[0] ?? nowMs;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + rule.windowMs - nowMs) / 1000)
    );
    return {
      allowed: false,
      limit: rule.limit,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  active.push(nowMs);
  buckets.set(key, active);

  return {
    allowed: true,
    limit: rule.limit,
    remaining: Math.max(0, rule.limit - active.length),
    retryAfterSeconds: 0,
  };
}

export function enforceAiRateLimit(
  subjectId: string,
  bucket: AiRateLimitBucket,
  nowMs: number = Date.now()
): RateLimitCheckResult {
  const rule = AI_RATE_LIMITS[bucket];
  const res = checkRateLimit(`${bucket}:${subjectId}`, rule, nowMs);
  if (!res.allowed) {
    throw rateLimitedError(
      `Bạn đang gửi yêu cầu AI quá nhanh. Vui lòng thử lại sau ${res.retryAfterSeconds} giây.`,
      res.retryAfterSeconds
    );
  }
  return res;
}

export const PUBLIC_CV_PIN_RATE_LIMIT: RateLimitRule = {
  limit: 5, // SECURITY_TENANCY.md §5: max 5 failed attempts / 15 min / IP
  windowMs: 15 * 60 * 1000,
};

export const PUBLIC_CV_PIN_GLOBAL_IP_LIMIT: RateLimitRule = {
  limit: 20, // Anti cross-slug PIN spraying from one IP
  windowMs: 15 * 60 * 1000,
};

export function extractClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const firstHop = forwarded.split(",")[0]?.trim();
    if (firstHop) return firstHop.slice(0, 64);
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp.slice(0, 64);
  return "unknown";
}

function peekRateLimit(
  key: string,
  rule: RateLimitRule,
  nowMs: number
): RateLimitCheckResult {
  pruneStoreIfNeeded(nowMs, rule.windowMs);
  const windowStart = nowMs - rule.windowMs;
  const active = (buckets.get(key) ?? []).filter((ts) => ts > windowStart);

  if (active.length >= rule.limit) {
    buckets.set(key, active);
    const oldest = active[0] ?? nowMs;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + rule.windowMs - nowMs) / 1000)
    );
    return {
      allowed: false,
      limit: rule.limit,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  return {
    allowed: true,
    limit: rule.limit,
    remaining: Math.max(0, rule.limit - active.length),
    retryAfterSeconds: 0,
  };
}

function buildPinRateLimitKeys(slug: string, clientIp: string): {
  slugIpKey: string;
  globalIpKey: string;
} {
  const safeSlug = slug.trim().toLowerCase();
  const safeIp = clientIp.trim().toLowerCase() || "unknown";
  return {
    slugIpKey: `public_cv_pin:${safeSlug}:${safeIp}`,
    globalIpKey: `public_cv_pin_ip:${safeIp}`,
  };
}

/**
 * Checks whether the visitor IP is currently locked out from trying a Public CV PIN.
 * Does NOT consume an attempt — only failed PIN attempts consume the budget.
 */
export function assertPublicPinAttemptAllowed(
  slug: string,
  clientIp: string,
  nowMs: number = Date.now()
): void {
  const { slugIpKey, globalIpKey } = buildPinRateLimitKeys(slug, clientIp);

  const perSlug = peekRateLimit(slugIpKey, PUBLIC_CV_PIN_RATE_LIMIT, nowMs);
  if (!perSlug.allowed) {
    throw rateLimitedError(
      `Bạn đã nhập sai mã PIN quá 5 lần. Vui lòng thử lại sau ${Math.ceil(
        perSlug.retryAfterSeconds / 60
      )} phút.`,
      perSlug.retryAfterSeconds
    );
  }

  const globalIp = peekRateLimit(
    globalIpKey,
    PUBLIC_CV_PIN_GLOBAL_IP_LIMIT,
    nowMs
  );
  if (!globalIp.allowed) {
    throw rateLimitedError(
      `IP của bạn tạm thời bị giới hạn do nhập sai mã PIN quá nhiều lần. Vui lòng thử lại sau ${Math.ceil(
        globalIp.retryAfterSeconds / 60
      )} phút.`,
      globalIp.retryAfterSeconds
    );
  }
}

/**
 * Records a failed PIN verification attempt and returns remaining budget / lockout status.
 */
export function recordFailedPublicPinAttempt(
  slug: string,
  clientIp: string,
  nowMs: number = Date.now()
): {
  locked: boolean;
  remainingAttempts: number;
  retryAfterSeconds: number;
} {
  const { slugIpKey, globalIpKey } = buildPinRateLimitKeys(slug, clientIp);
  const perSlug = checkRateLimit(slugIpKey, PUBLIC_CV_PIN_RATE_LIMIT, nowMs);
  checkRateLimit(globalIpKey, PUBLIC_CV_PIN_GLOBAL_IP_LIMIT, nowMs);

  const locked = !perSlug.allowed || perSlug.remaining === 0;
  let retryAfterSeconds = perSlug.retryAfterSeconds;
  if (locked && retryAfterSeconds === 0) {
    const active = buckets.get(slugIpKey) ?? [];
    const oldest = active[0] ?? nowMs;
    retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + PUBLIC_CV_PIN_RATE_LIMIT.windowMs - nowMs) / 1000)
    );
  }

  return {
    locked,
    remainingAttempts: perSlug.remaining,
    retryAfterSeconds,
  };
}

export function clearPublicPinAttempts(slug: string, clientIp: string): void {
  const { slugIpKey } = buildPinRateLimitKeys(slug, clientIp);
  buckets.delete(slugIpKey);
}

export function resetRateLimitStore(): void {
  buckets.clear();
}
