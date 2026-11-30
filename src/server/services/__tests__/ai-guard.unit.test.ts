import { afterEach, describe, expect, it } from "vitest";
import {
  estimateAiCostUsd,
  getDailyQuotaWindow,
  getMonthlyQuotaWindow,
  getPlanQuotaLimit,
} from "@/config/ai-plans";
import {
  getProviderCircuitState,
  ManagedAiCircuitOpenError,
  resetProviderCircuitState,
  withModelFallback,
} from "@/lib/ai/provider";
import { ApiError } from "@/lib/http/errors";
import {
  checkRateLimit,
  enforceAiRateLimit,
  resetRateLimitStore,
} from "../rate-limit.service";

describe("AI Plans, Cost Estimation, Rate Limiter & Circuit Breaker (Unit)", () => {
  afterEach(() => {
    resetRateLimitStore();
    resetProviderCircuitState();
  });

  it("exposes expected freemium & paid plan limits", () => {
    expect(getPlanQuotaLimit("free", "ai_credits_monthly")).toBe(25);
    expect(getPlanQuotaLimit("free", "ocr_monthly")).toBe(3);
    expect(getPlanQuotaLimit("student_pro", "ai_credits_monthly")).toBe(300);
    expect(getPlanQuotaLimit("pro", "ocr_monthly")).toBe(150);
    expect(getPlanQuotaLimit("enterprise", "ai_credits_monthly")).toBe(10_000);
  });

  it("estimates USD cost accurately for flash-lite vs flash models", () => {
    expect(estimateAiCostUsd("gemini-3.5-flash-lite", 1_000_000, 0)).toBe(
      "0.075000"
    );
    expect(estimateAiCostUsd("gemini-3.5-flash-lite", 0, 1_000_000)).toBe(
      "0.300000"
    );
    expect(estimateAiCostUsd("gemini-3.8-flash", 1_000_000, 1_000_000)).toBe(
      "0.750000"
    );
    expect(estimateAiCostUsd("gemini-3.5-flash-lite", -5, Number.NaN)).toBe(
      "0.000000"
    );
  });

  it("computes workspace timezone-aware monthly & daily quota windows across year rollover", () => {
    // 2026-12-31T18:30:00Z is 2027-01-01 01:30:00 in Asia/Ho_Chi_Minh (+07:00)
    const utcInstant = Date.parse("2026-12-31T18:30:00.000Z");

    const vnMonthly = getMonthlyQuotaWindow("Asia/Ho_Chi_Minh", utcInstant);
    expect(vnMonthly.period).toBe("2027-01");
    // Reset is 2027-02-01 00:00:00+07:00 = 2027-01-31T17:00:00.000Z
    expect(vnMonthly.resetAt.toISOString()).toBe("2027-01-31T17:00:00.000Z");

    const utcMonthly = getMonthlyQuotaWindow("UTC", utcInstant);
    expect(utcMonthly.period).toBe("2026-12");
    expect(utcMonthly.resetAt.toISOString()).toBe("2027-01-01T00:00:00.000Z");

    const vnDaily = getDailyQuotaWindow("Asia/Ho_Chi_Minh", utcInstant);
    expect(vnDaily.period).toBe("2027-01-01");
    expect(vnDaily.resetAt.toISOString()).toBe("2027-01-01T17:00:00.000Z");
  });

  it("enforces sliding-window rate limits with Retry-After header", () => {
    const t0 = 1_700_000_000_000;
    const r1 = checkRateLimit("chat:u1", { limit: 2, windowMs: 10_000 }, t0);
    const r2 = checkRateLimit(
      "chat:u1",
      { limit: 2, windowMs: 10_000 },
      t0 + 1_000
    );
    const r3 = checkRateLimit(
      "chat:u1",
      { limit: 2, windowMs: 10_000 },
      t0 + 2_000
    );

    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(r3.allowed).toBe(false);
    expect(r3.retryAfterSeconds).toBeGreaterThanOrEqual(1);

    // After window passes, requests succeed again
    const r4 = checkRateLimit(
      "chat:u1",
      { limit: 2, windowMs: 10_000 },
      t0 + 10_500
    );
    expect(r4.allowed).toBe(true);

    // enforceAiRateLimit throws ApiError 429
    for (let i = 0; i < 5; i++) {
      enforceAiRateLimit("u-ocr", "ocr_timetable", t0 + i * 10);
    }
    try {
      enforceAiRateLimit("u-ocr", "ocr_timetable", t0 + 100);
      expect.fail("Should have thrown 429 RATE_LIMITED");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).code).toBe("RATE_LIMITED");
      expect((err as ApiError).status).toBe(429);
      expect((err as ApiError).headers?.["Retry-After"]).toBeTruthy();
    }
  });

  it("opens Managed AI circuit breaker after 3 consecutive pool outages while allowing BYOK through", async () => {
    resetProviderCircuitState();

    // 3 consecutive full-pool transient 503 failures trip Managed circuit breaker
    for (let attempt = 0; attempt < 3; attempt++) {
      await expect(
        withModelFallback(
          ["primary"],
          async () => {
            throw new Error("503 Service Unavailable (high demand)");
          },
          { keySource: "managed", skipPoolFallback: true }
        )
      ).rejects.toThrow(/503/);
    }

    expect(getProviderCircuitState().state).toBe("open");

    // 4th Managed call fails fast without invoking runner
    let runnerInvoked = false;
    await expect(
      withModelFallback(
        ["primary"],
        async () => {
          runnerInvoked = true;
          return "ok";
        },
        { keySource: "managed", skipPoolFallback: true }
      )
    ).rejects.toBeInstanceOf(ManagedAiCircuitOpenError);
    expect(runnerInvoked).toBe(false);

    // BYOK call bypasses Managed circuit breaker cleanly
    const byokRes = await withModelFallback(
      ["primary"],
      async () => "byok-success",
      {
        keySource: "byok",
        apiKey: "AIzaSyFakeKeyForBypassTest_123456",
        skipPoolFallback: true,
      }
    );
    expect(byokRes.result).toBe("byok-success");
  });
});
