/**
 * Asia/Ho_Chi_Minh (UTC+7, không DST) timezone utilities.
 * Tính toán thuần millisecond với offset +07:00 cố định để tuyệt đối không phụ thuộc
 * múi giờ máy chủ/OS khi chạy trên Windows, Linux hay cloud.
 */

export const VN_TIMEZONE = "Asia/Ho_Chi_Minh";
export const VN_OFFSET_HOURS = 7;
export const VN_OFFSET_MS = VN_OFFSET_HOURS * 60 * 60 * 1000;
export const MINUTE_MS = 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

export interface VNDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  dayOfWeek: number; // 0 (CN) .. 6 (T7)
  dateStr: string; // YYYY-MM-DD
  timeStr: string; // HH:mm
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function parseHHMM(hhmm: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) {
    throw new Error(`Invalid HH:mm time format: "${hhmm}"`);
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (
    Number.isNaN(hours) ||
    Number.isNaN(minutes) ||
    hours < 0 ||
    hours > 24 ||
    minutes < 0 ||
    minutes > 59 ||
    (hours === 24 && minutes > 0)
  ) {
    throw new Error(`Time out of range: "${hhmm}"`);
  }
  return hours * 60 + minutes;
}

export function formatMinutesHHMM(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

export function toVNDateParts(ms: number | Date | string): VNDateParts {
  const numericMs =
    typeof ms === "number"
      ? ms
      : ms instanceof Date
      ? ms.getTime()
      : Number.isFinite(Number(ms))
      ? Number(ms)
      : Date.parse(String(ms));
  const safeMs = Number.isFinite(numericMs) ? numericMs : Date.now();
  const shifted = new Date(safeMs + VN_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const dayOfWeek = shifted.getUTCDay();
  return {
    year,
    month,
    day,
    hour,
    minute,
    dayOfWeek,
    dateStr: `${year}-${pad2(month)}-${pad2(day)}`,
    timeStr: `${pad2(hour)}:${pad2(minute)}`,
  };
}

export function getVNDateString(ms: number | Date | string): string {
  return toVNDateParts(ms).dateStr;
}

export function getVNDayOfWeek(ms: number): number {
  return toVNDateParts(ms).dayOfWeek;
}

export function fromVNDateMinutes(
  dateStr: string,
  minutesFromMidnight: number
): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date format: "${dateStr}"`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const midnightUtcMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0) - VN_OFFSET_MS;
  return midnightUtcMs + minutesFromMidnight * MINUTE_MS;
}

export function fromVNDateTime(dateStr: string, hhmm: string): number {
  return fromVNDateMinutes(dateStr, parseHHMM(hhmm));
}

export function addDaysVN(dateStr: string, deltaDays: number): string {
  const noonMs = fromVNDateMinutes(dateStr, 12 * 60) + deltaDays * DAY_MS;
  return getVNDateString(noonMs);
}

/**
 * Liệt kê toàn bộ chuỗi ngày YYYY-MM-DD (theo giờ VN) phủ kín [startMs, endMs],
 * mở rộng thêm 1 ngày trước & sau để không bao giờ sót khoảng ngủ vắt qua nửa đêm.
 */
export function enumerateVNDates(startMs: number, endMs: number): string[] {
  const firstDate = addDaysVN(getVNDateString(startMs), -1);
  const lastDate = addDaysVN(getVNDateString(endMs), 1);
  const dates: string[] = [];
  let cursor = firstDate;
  let guard = 0;
  while (cursor <= lastDate && guard < 400) {
    dates.push(cursor);
    cursor = addDaysVN(cursor, 1);
    guard++;
  }
  return dates;
}

export function roundUpToInterval(ms: number, intervalMinutes = 5): number {
  const step = intervalMinutes * MINUTE_MS;
  return Math.ceil(ms / step) * step;
}

export function formatVNRange(startAt: number, endAt: number): string {
  const s = toVNDateParts(startAt);
  const e = toVNDateParts(endAt);
  if (s.dateStr === e.dateStr) {
    return `${s.dateStr} ${s.timeStr}–${e.timeStr}`;
  }
  return `${s.dateStr} ${s.timeStr} → ${e.dateStr} ${e.timeStr}`;
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

/**
 * Validate IANA timezone string and fall back safely to Asia/Ho_Chi_Minh (ADR-003).
 */
export function resolveSafeTimeZone(timeZone?: string | null): string {
  const candidate = timeZone?.trim();
  if (!candidate || candidate === VN_TIMEZONE) {
    return VN_TIMEZONE;
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: candidate });
    return candidate;
  } catch {
    return VN_TIMEZONE;
  }
}

/**
 * Convert an absolute UTC timestamp to wall-clock date parts in any workspace IANA timezone.
 * Fast-paths Asia/Ho_Chi_Minh with fixed UTC+7 arithmetic.
 */
export function getZonedDateParts(
  ms: number | Date | string,
  timeZone?: string | null
): VNDateParts {
  const safeTz = resolveSafeTimeZone(timeZone);
  if (safeTz === VN_TIMEZONE) {
    return toVNDateParts(ms);
  }

  const numericMs =
    typeof ms === "number"
      ? ms
      : ms instanceof Date
      ? ms.getTime()
      : Number.isFinite(Number(ms))
      ? Number(ms)
      : Date.parse(String(ms));
  const safeMs = Number.isFinite(numericMs) ? numericMs : Date.now();

  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: safeTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  const parts = formatter.formatToParts(new Date(safeMs));
  const lookup = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? "";

  const year = Number(lookup("year"));
  const month = Number(lookup("month"));
  const day = Number(lookup("day"));
  const rawHour = Number(lookup("hour"));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(lookup("minute"));
  const dayOfWeek = WEEKDAY_MAP[lookup("weekday")] ?? 0;

  return {
    year,
    month,
    day,
    hour,
    minute,
    dayOfWeek,
    dateStr: `${year}-${pad2(month)}-${pad2(day)}`,
    timeStr: `${pad2(hour)}:${pad2(minute)}`,
  };
}

/**
 * Convert a workspace-local wall clock (`YYYY-MM-DD`, `HH:mm`) into UTC epoch milliseconds.
 */
export function zonedWallClockToUtcMs(
  dateStr: string,
  hhmm: string,
  timeZone?: string | null
): number {
  const safeTz = resolveSafeTimeZone(timeZone);
  if (safeTz === VN_TIMEZONE) {
    return fromVNDateTime(dateStr, hhmm);
  }

  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!dateMatch) {
    throw new Error(`Invalid YYYY-MM-DD date format: "${dateStr}"`);
  }
  const totalMinutes = parseHHMM(hhmm);
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Math.floor(totalMinutes / 60);
  const minute = totalMinutes % 60;

  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let candidateMs = targetAsUtc;

  // Two iterations converge accurately across DST transitions.
  for (let i = 0; i < 2; i++) {
    const actual = getZonedDateParts(candidateMs, safeTz);
    const actualAsUtc = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute,
      0,
      0
    );
    const diff = targetAsUtc - actualAsUtc;
    if (diff === 0) break;
    candidateMs += diff;
  }

  return candidateMs;
}

export function formatZonedRange(
  startAt: number,
  endAt: number,
  timeZone?: string | null
): string {
  const s = getZonedDateParts(startAt, timeZone);
  const e = getZonedDateParts(endAt, timeZone);
  if (s.dateStr === e.dateStr) {
    return `${s.dateStr} ${s.timeStr}–${e.timeStr}`;
  }
  return `${s.dateStr} ${s.timeStr} → ${e.dateStr} ${e.timeStr}`;
}

export interface LocalTimeWindowMatch {
  matched: boolean;
  /**
   * Calendar date (YYYY-MM-DD in workspace timezone) on which the window started.
   * Preserves the right date even when a window crosses midnight (e.g. 23:50 + 30m at 00:05).
   */
  scheduleDateStr: string;
  localDateStr: string;
  localTimeStr: string;
  minutesSinceTarget: number;
}

/**
 * Determine whether `nowMs` falls within `[targetHHMM, targetHHMM + windowMinutes)`
 * in the workspace's IANA timezone.
 */
export function matchLocalTimeWindow(
  nowMs: number,
  targetHHMM: string,
  windowMinutes = 30,
  timeZone?: string | null
): LocalTimeWindowMatch {
  const safeTz = resolveSafeTimeZone(timeZone);
  const parts = getZonedDateParts(nowMs, safeTz);

  let targetMinutes: number;
  try {
    targetMinutes = parseHHMM(targetHHMM);
  } catch {
    return {
      matched: false,
      scheduleDateStr: parts.dateStr,
      localDateStr: parts.dateStr,
      localTimeStr: parts.timeStr,
      minutesSinceTarget: -1,
    };
  }

  const clampedWindow = Math.min(Math.max(1, Math.floor(windowMinutes)), 720);
  const nowMinutes = parts.hour * 60 + parts.minute;
  const delta = (nowMinutes - targetMinutes + 1440) % 1440;
  const matched = delta >= 0 && delta < clampedWindow;

  const scheduleDateStr = matched
    ? getZonedDateParts(nowMs - delta * MINUTE_MS, safeTz).dateStr
    : parts.dateStr;

  return {
    matched,
    scheduleDateStr,
    localDateStr: parts.dateStr,
    localTimeStr: parts.timeStr,
    minutesSinceTarget: delta,
  };
}

export function isWithinLocalTimeWindow(
  nowMs: number,
  targetHHMM: string,
  windowMinutes = 30,
  timeZone?: string | null
): boolean {
  return matchLocalTimeWindow(nowMs, targetHHMM, windowMinutes, timeZone).matched;
}
