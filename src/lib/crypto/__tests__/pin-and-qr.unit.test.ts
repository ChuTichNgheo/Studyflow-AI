import { beforeEach, describe, expect, it } from "vitest";
import {
  getPublicCvUnlockCookieName,
  hashPinScrypt,
  signPublicCvUnlockToken,
  verifyPinScrypt,
  verifyPublicCvUnlockToken,
} from "@/lib/crypto/pin";
import { buildPublicCvUrl, generateQrSvg } from "@/lib/cv/qr";
import { ApiError } from "@/lib/http/errors";
import {
  sanitizePublicLinks,
  validateAndNormalizePublicSlug,
} from "@/server/services/public-portfolio.service";
import {
  assertPublicPinAttemptAllowed,
  clearPublicPinAttempts,
  recordFailedPublicPinAttempt,
  resetRateLimitStore,
} from "@/server/services/rate-limit.service";

describe("Phase 8 Unit: scrypt PIN, Unlock Cookie, Rate-Limit, Slug & QR SVG", () => {
  beforeEach(() => {
    resetRateLimitStore();
  });

  it("hashes and verifies PIN using scrypt + timingSafeEqual with unique salts", async () => {
    const hash1 = await hashPinScrypt("202688");
    const hash2 = await hashPinScrypt("202688");

    expect(hash1).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(hash1).not.toBe(hash2);

    expect(await verifyPinScrypt("202688", hash1)).toBe(true);
    expect(await verifyPinScrypt("202688", hash2)).toBe(true);
    expect(await verifyPinScrypt("999999", hash1)).toBe(false);
    expect(await verifyPinScrypt("", hash1)).toBe(false);
    expect(await verifyPinScrypt("202688", "invalid$hash")).toBe(false);

    // Tampered hash byte fails closed
    const tampered = `${hash1.slice(0, -1)}${hash1.endsWith("a") ? "b" : "a"}`;
    expect(await verifyPinScrypt("202688", tampered)).toBe(false);
  });

  it("rejects weak/invalid raw PIN formats", async () => {
    await expect(hashPinScrypt("12")).rejects.toBeInstanceOf(ApiError);
    await expect(hashPinScrypt("1234567890123")).rejects.toBeInstanceOf(ApiError);
    await expect(hashPinScrypt("12-34")).rejects.toBeInstanceOf(ApiError);
  });

  it("signs and verifies stateless unlock cookie tokens and invalidates on PIN rotation or expiry", async () => {
    const secret = "test-public-cv-cookie-secret-32-chars-minimum";
    const pinHash1 = await hashPinScrypt("1234");
    const pinHash2 = await hashPinScrypt("5678");
    const nowMs = 1_770_000_000_000;

    const token = signPublicCvUnlockToken({
      slug: "nguyen-van-a",
      pinHash: pinHash1,
      ttlSeconds: 3600,
      nowMs,
      secretOverride: secret,
    });

    expect(getPublicCvUnlockCookieName("nguyen-van-a")).toBe(
      "sf_cv_unlock_nguyen-van-a"
    );

    expect(
      verifyPublicCvUnlockToken(token, {
        slug: "nguyen-van-a",
        pinHash: pinHash1,
        nowMs: nowMs + 10_000,
        secretOverride: secret,
      })
    ).toBe(true);

    // Wrong slug
    expect(
      verifyPublicCvUnlockToken(token, {
        slug: "other-slug",
        pinHash: pinHash1,
        nowMs: nowMs + 10_000,
        secretOverride: secret,
      })
    ).toBe(false);

    // Rotated PIN invalidates existing cookie immediately
    expect(
      verifyPublicCvUnlockToken(token, {
        slug: "nguyen-van-a",
        pinHash: pinHash2,
        nowMs: nowMs + 10_000,
        secretOverride: secret,
      })
    ).toBe(false);

    // Expired token
    expect(
      verifyPublicCvUnlockToken(token, {
        slug: "nguyen-van-a",
        pinHash: pinHash1,
        nowMs: nowMs + 3_700_000,
        secretOverride: secret,
      })
    ).toBe(false);

    // Tampered signature
    expect(
      verifyPublicCvUnlockToken(`${token}x`, {
        slug: "nguyen-van-a",
        pinHash: pinHash1,
        nowMs: nowMs + 10_000,
        secretOverride: secret,
      })
    ).toBe(false);
  });

  it("enforces PIN brute-force rate limit: 5 failed attempts / 15 min / IP", () => {
    const slug = "demo-cv-slug";
    const ipA = "203.0.113.10";
    const ipB = "203.0.113.20";
    const t0 = 1_770_000_000_000;

    for (let i = 1; i <= 4; i++) {
      expect(() => assertPublicPinAttemptAllowed(slug, ipA, t0 + i * 1000)).not.toThrow();
      const res = recordFailedPublicPinAttempt(slug, ipA, t0 + i * 1000);
      expect(res.locked).toBe(false);
      expect(res.remainingAttempts).toBe(5 - i);
    }

    // 5th failed attempt locks out IP A
    const fifth = recordFailedPublicPinAttempt(slug, ipA, t0 + 5000);
    expect(fifth.locked).toBe(true);
    expect(fifth.remainingAttempts).toBe(0);
    expect(fifth.retryAfterSeconds).toBeGreaterThan(800);

    // Next attempt from IP A throws 429 RATE_LIMITED with Retry-After header
    try {
      assertPublicPinAttemptAllowed(slug, ipA, t0 + 6000);
      expect.fail("Expected RATE_LIMITED error");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      const apiErr = err as ApiError;
      expect(apiErr.code).toBe("RATE_LIMITED");
      expect(apiErr.status).toBe(429);
      expect(Number(apiErr.headers?.["Retry-After"])).toBeGreaterThan(0);
    }

    // Different IP B is still allowed
    expect(() => assertPublicPinAttemptAllowed(slug, ipB, t0 + 6000)).not.toThrow();

    // After 15 minutes window passes, IP A is unlocked
    expect(() =>
      assertPublicPinAttemptAllowed(slug, ipA, t0 + 15 * 60 * 1000 + 10_000)
    ).not.toThrow();

    // Clear resets counter
    recordFailedPublicPinAttempt(slug, ipB, t0 + 7000);
    clearPublicPinAttempts(slug, ipB);
    expect(() => assertPublicPinAttemptAllowed(slug, ipB, t0 + 8000)).not.toThrow();
  });

  it("validates public slugs, blocks reserved keywords and XSS links, and generates vector QR SVG", async () => {
    expect(validateAndNormalizePublicSlug("  Minh-Khoi-2026 ")).toBe(
      "minh-khoi-2026"
    );
    expect(() => validateAndNormalizePublicSlug("admin")).toThrow(ApiError);
    expect(() => validateAndNormalizePublicSlug("api")).toThrow(ApiError);
    expect(() => validateAndNormalizePublicSlug("ab")).toThrow(ApiError);
    expect(() => validateAndNormalizePublicSlug("bad--slug")).toThrow(ApiError);

    expect(
      sanitizePublicLinks([
        { label: "GitHub", url: "https://github.com/studyflow" },
      ])
    ).toEqual([{ label: "GitHub", url: "https://github.com/studyflow" }]);

    expect(() =>
      sanitizePublicLinks([{ label: "XSS", url: "javascript:alert(1)" }])
    ).toThrow(ApiError);

    const url = buildPublicCvUrl("minh-khoi-2026", "https://studyflow.app");
    expect(url).toBe("https://studyflow.app/p/minh-khoi-2026");

    const svg = await generateQrSvg(url);
    expect(svg).toContain("<svg");
    expect(svg).toContain("</svg>");
    expect(svg).toContain("sf-qr-svg");
  });
});
