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
