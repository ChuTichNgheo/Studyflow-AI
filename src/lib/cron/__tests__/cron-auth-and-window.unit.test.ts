import { describe, expect, it } from "vitest";
import { requireCronAuth, verifyBearerCronSecret } from "@/lib/cron/auth";
import { ApiError } from "@/lib/http/errors";
import {
  formatZonedRange,
  getZonedDateParts,
  isWithinLocalTimeWindow,
  matchLocalTimeWindow,
  resolveSafeTimeZone,
  zonedWallClockToUtcMs,
} from "@/lib/scheduler/timezone";

describe("Phase 9 Unit: Cron Auth (CRON_SECRET + timingSafeEqual)", () => {
  const SECRET = "super-secret-cron-token-2026-v2";

  it("fails closed when CRON_SECRET is missing, blank, or too short", () => {
    expect(verifyBearerCronSecret(`Bearer ${SECRET}`, undefined)).toBe(false);
    expect(verifyBearerCronSecret(`Bearer ${SECRET}`, "")).toBe(false);
    expect(verifyBearerCronSecret(`Bearer ${SECRET}`, "   ")).toBe(false);
    expect(verifyBearerCronSecret("Bearer short", "short")).toBe(false);
  });

  it("rejects missing header, wrong auth scheme, wrong token, and mismatched length without throwing", () => {
    expect(verifyBearerCronSecret(null, SECRET)).toBe(false);
    expect(verifyBearerCronSecret("", SECRET)).toBe(false);
    expect(verifyBearerCronSecret(`Basic ${SECRET}`, SECRET)).toBe(false);
    expect(verifyBearerCronSecret("Bearer ", SECRET)).toBe(false);
    expect(verifyBearerCronSecret("Bearer wrong", SECRET)).toBe(false);
    expect(
      verifyBearerCronSecret(`Bearer ${SECRET}-extra-chars`, SECRET)
    ).toBe(false);
  });

  it("accepts exact Bearer CRON_SECRET match", () => {
    expect(verifyBearerCronSecret(`Bearer ${SECRET}`, SECRET)).toBe(true);
  });

  it("requireCronAuth throws 401 UNAUTHORIZED ApiError on invalid requests", () => {
    const unauthorizedReq = new Request("http://localhost:3000/api/cron/reminders", {
      headers: { Authorization: "Bearer invalid-token" },
    });

    try {
      requireCronAuth(unauthorizedReq, SECRET);
      expect.unreachable("Should have thrown ApiError");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).code).toBe("UNAUTHORIZED");
      expect((err as ApiError).status).toBe(401);
    }

    const authorizedReq = new Request("http://localhost:3000/api/cron/reminders", {
      headers: { Authorization: `Bearer ${SECRET}` },
    });
    expect(() => requireCronAuth(authorizedReq, SECRET)).not.toThrow();
  });
});

describe("Phase 9 Unit: Multi-Timezone Window Matching (ADR-003)", () => {
  it("falls back safely to Asia/Ho_Chi_Minh for invalid or blank timezones", () => {
    expect(resolveSafeTimeZone(undefined)).toBe("Asia/Ho_Chi_Minh");
    expect(resolveSafeTimeZone("")).toBe("Asia/Ho_Chi_Minh");
    expect(resolveSafeTimeZone("Mars/Olympus_Mons")).toBe("Asia/Ho_Chi_Minh");
    expect(resolveSafeTimeZone("Asia/Tokyo")).toBe("Asia/Tokyo");
    expect(resolveSafeTimeZone("America/New_York")).toBe("America/New_York");
  });

  it("matches morning brief window accurately in Asia/Ho_Chi_Minh", () => {
    // 2026-12-01 07:30 VN == 2026-12-01 00:30 UTC
    const at0729 = Date.UTC(2026, 11, 1, 0, 29, 0);
    const at0730 = Date.UTC(2026, 11, 1, 0, 30, 0);
    const at0745 = Date.UTC(2026, 11, 1, 0, 45, 0);
    const at0759 = Date.UTC(2026, 11, 1, 0, 59, 0);
    const at0800 = Date.UTC(2026, 11, 1, 1, 0, 0);

    expect(isWithinLocalTimeWindow(at0729, "07:30", 30, "Asia/Ho_Chi_Minh")).toBe(false);
    expect(isWithinLocalTimeWindow(at0730, "07:30", 30, "Asia/Ho_Chi_Minh")).toBe(true);
    expect(isWithinLocalTimeWindow(at0745, "07:30", 30, "Asia/Ho_Chi_Minh")).toBe(true);
    expect(isWithinLocalTimeWindow(at0759, "07:30", 30, "Asia/Ho_Chi_Minh")).toBe(true);
    expect(isWithinLocalTimeWindow(at0800, "07:30", 30, "Asia/Ho_Chi_Minh")).toBe(false);
  });

  it("preserves the starting scheduleDateStr when a window crosses midnight", () => {
    // Target 23:50 VN on 2026-12-01 with 30m window -> checked at 00:05 VN on 2026-12-02 (17:05 UTC Dec 1)
    const at0005NextDayVN = Date.UTC(2026, 11, 1, 17, 5, 0);
    const match = matchLocalTimeWindow(at0005NextDayVN, "23:50", 30, "Asia/Ho_Chi_Minh");

    expect(match.matched).toBe(true);
    expect(match.localDateStr).toBe("2026-12-02");
    expect(match.scheduleDateStr).toBe("2026-12-01");
    expect(match.minutesSinceTarget).toBe(15);
  });

  it("converts wall-clock times accurately across non-VN IANA timezones", () => {
    // 2026-12-01 07:30 Asia/Tokyo (UTC+9) == 2026-11-30 22:30 UTC
    const tokyoMorningUtc = zonedWallClockToUtcMs("2026-12-01", "07:30", "Asia/Tokyo");
    expect(tokyoMorningUtc).toBe(Date.UTC(2026, 10, 30, 22, 30, 0));

    const parts = getZonedDateParts(tokyoMorningUtc, "Asia/Tokyo");
    expect(parts.dateStr).toBe("2026-12-01");
    expect(parts.timeStr).toBe("07:30");

    expect(isWithinLocalTimeWindow(tokyoMorningUtc, "07:30", 30, "Asia/Tokyo")).toBe(true);
    // Same UTC instant is 05:30 in VN, so VN workspace must NOT fire for 07:30 brief
    expect(isWithinLocalTimeWindow(tokyoMorningUtc, "07:30", 30, "Asia/Ho_Chi_Minh")).toBe(false);

    const range = formatZonedRange(
      tokyoMorningUtc,
      tokyoMorningUtc + 60 * 60 * 1000,
      "Asia/Tokyo"
    );
    expect(range).toBe("2026-12-01 07:30–08:30");
  });
});
