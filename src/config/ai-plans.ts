import type { QUOTA_TYPES, USER_PLANS } from "@/db/pg/schema";

export type UserPlan = (typeof USER_PLANS)[number];
export type QuotaType = (typeof QUOTA_TYPES)[number];

export type PlanQuotaLimits = Record<QuotaType, number>;

/**
 * Hạn mức Managed AI & lưu trữ theo gói cước (V2_EXPANSION_PLAN.md §1, ADR-005).
 * Người dùng bật khóa BYOK riêng không bị trừ các bucket Managed AI này.
 */
export const PLAN_QUOTA_LIMITS: Record<UserPlan, PlanQuotaLimits> = {
  free: {
    ai_credits_monthly: 25,
    ocr_monthly: 3,
    ai_requests_daily: 15,
    storage_kb: 20_480, // 20 MB
  },
  student_pro: {
    ai_credits_monthly: 300,
    ocr_monthly: 40,
    ai_requests_daily: 80,
    storage_kb: 204_800, // 200 MB
  },
  pro: {
    ai_credits_monthly: 1_000,
    ocr_monthly: 150,
    ai_requests_daily: 200,
    storage_kb: 1_048_576, // 1 GB
  },
  enterprise: {
    ai_credits_monthly: 10_000,
    ocr_monthly: 2_000,
    ai_requests_daily: 1_000,
    storage_kb: 10_485_760, // 10 GB
  },
};

export const PLAN_LABELS: Record<UserPlan, string> = {
  free: "Miễn phí (Free)",
  student_pro: "Student Pro",
  pro: "Pro",
  enterprise: "Campus / Enterprise",
};

/**
 * Giới hạn số Workspace tối đa theo gói cước (Free cho phép 4 để trải nghiệm đủ 4 Persona).
 */
export const PLAN_WORKSPACE_LIMITS: Record<UserPlan, number> = {
  free: 4,
  student_pro: 6,
  pro: 20,
  enterprise: 100,
};

export function getPlanWorkspaceLimit(plan: UserPlan): number {
  return PLAN_WORKSPACE_LIMITS[plan] ?? PLAN_WORKSPACE_LIMITS.free;
}

export type AiRateLimitBucket =
  | "chat"
  | "ocr_timetable"
  | "ocr_subject_item"
  | "brief_generation"
  | "portfolio_summary"
  | "overload_advice"
  | "byok_manage";

export interface RateLimitRule {
  limit: number;
  windowMs: number;
}

export const AI_RATE_LIMITS: Record<AiRateLimitBucket, RateLimitRule> = {
  chat: { limit: 12, windowMs: 60_000 },
  ocr_timetable: { limit: 5, windowMs: 60_000 },
  ocr_subject_item: { limit: 8, windowMs: 60_000 },
  brief_generation: { limit: 5, windowMs: 60_000 },
  portfolio_summary: { limit: 5, windowMs: 60_000 },
  overload_advice: { limit: 10, windowMs: 60_000 },
  byok_manage: { limit: 10, windowMs: 60_000 },
};

export const STORAGE_QUOTA_PERIOD = "lifetime" as const;
export const STORAGE_QUOTA_RESET_AT = new Date("2099-12-31T23:59:59.000Z");

export function bytesToStorageKb(bytes: number | null | undefined): number {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return 0;
  return Math.max(1, Math.ceil(bytes / 1024));
}

export function getPlanQuotaLimit(plan: UserPlan, quotaType: QuotaType): number {
  const limits = PLAN_QUOTA_LIMITS[plan] ?? PLAN_QUOTA_LIMITS.free;
  return limits[quotaType];
}

/**
 * Ước tính chi phí USD theo bảng giá tham chiếu Gemini 3.x (trả chuỗi numeric(12,6)).
 * - flash-lite: $0.075 / 1M input, $0.30 / 1M output
 * - flash     : $0.15  / 1M input, $0.60 / 1M output
 */
export function estimateAiCostUsd(
  modelId: string,
  promptTokens: number,
  completionTokens: number
): string {
  const safePrompt = Math.max(0, Number.isFinite(promptTokens) ? promptTokens : 0);
  const safeCompletion = Math.max(
    0,
    Number.isFinite(completionTokens) ? completionTokens : 0
  );

  const normalized = modelId.toLowerCase();
  const isLite = normalized.includes("lite");
  const inputRatePerMillion = isLite ? 0.075 : 0.15;
  const outputRatePerMillion = isLite ? 0.3 : 0.6;

  const usd =
    (safePrompt * inputRatePerMillion + safeCompletion * outputRatePerMillion) /
    1_000_000;

  return usd.toFixed(6);
}

const DEFAULT_TIMEZONE = "Asia/Ho_Chi_Minh";

function normalizeTimezone(timezone?: string | null): string {
  const candidate = timezone?.trim() || DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

interface ZonedDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number;
  minute: number;
  second: number;
}

function getZonedDateParts(date: Date, timeZone: string): ZonedDateParts {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const map: Record<string, number> = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== "literal") {
      map[part.type] = Number.parseInt(part.value, 10);
    }
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
    second: map.second,
  };
}

/**
 * Chuyển một mốc wall-clock 00:00:00 tại `timeZone` thành UTC `Date` chính xác
 * (không phụ thuộc timezone của server Node/Vercel — ADR-003).
 */
function zonedMidnightToUtcDate(
  year: number,
  month: number,
  day: number,
  timeZone: string
): Date {
  const guessMs = Date.UTC(year, month - 1, day, 0, 0, 0);
  const parts = getZonedDateParts(new Date(guessMs), timeZone);
  const representedMs = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second
  );
  const offsetMs = representedMs - guessMs;
  return new Date(guessMs - offsetMs);
}

export interface QuotaPeriodWindow {
  period: string;
  resetAt: Date;
  periodStartAt: Date;
}

/**
 * Trả về kỳ quota theo tháng (`YYYY-MM`) và mốc reset (00:00 ngày 1 tháng sau) theo `workspace.timezone`.
 */
export function getMonthlyQuotaWindow(
  timezone?: string | null,
  nowMs: number = Date.now()
): QuotaPeriodWindow {
  const tz = normalizeTimezone(timezone);
  const parts = getZonedDateParts(new Date(nowMs), tz);
  const period = `${parts.year}-${String(parts.month).padStart(2, "0")}`;

  const nextYear = parts.month === 12 ? parts.year + 1 : parts.year;
  const nextMonth = parts.month === 12 ? 1 : parts.month + 1;

  return {
    period,
    periodStartAt: zonedMidnightToUtcDate(parts.year, parts.month, 1, tz),
    resetAt: zonedMidnightToUtcDate(nextYear, nextMonth, 1, tz),
  };
}

/**
 * Trả về kỳ quota theo ngày (`YYYY-MM-DD`) và mốc reset (00:00 ngày hôm sau) theo `workspace.timezone`.
 */
export function getDailyQuotaWindow(
  timezone?: string | null,
  nowMs: number = Date.now()
): QuotaPeriodWindow {
  const tz = normalizeTimezone(timezone);
  const parts = getZonedDateParts(new Date(nowMs), tz);
  const period = `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(
    parts.day
  ).padStart(2, "0")}`;

  const nextDayRef = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1));

  return {
    period,
    periodStartAt: zonedMidnightToUtcDate(parts.year, parts.month, parts.day, tz),
    resetAt: zonedMidnightToUtcDate(
      nextDayRef.getUTCFullYear(),
      nextDayRef.getUTCMonth() + 1,
      nextDayRef.getUTCDate(),
      tz
    ),
  };
}
