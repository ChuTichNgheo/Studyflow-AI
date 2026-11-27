import {
  DAY_MS,
  MINUTE_MS,
  enumerateVNDates,
  fromVNDateMinutes,
  getVNDayOfWeek,
  parseHHMM,
  toVNDateParts,
} from "./timezone";
import type {
  ExistingSessionInput,
  FixedBlockInput,
  FreeSlot,
  SchedulerPreferences,
  StudyPeriod,
  TimeInterval,
} from "./types";

export const DEFAULT_MIN_SESSION_MINUTES = 30;

/**
 * Hợp nhất các khoảng thời gian giao nhau hoặc sát nhau thành danh sách rời nhau tăng dần.
 */
export function mergeIntervals(intervals: TimeInterval[]): TimeInterval[] {
  const valid = intervals
    .filter((i) => i.endAt > i.startAt)
    .sort((a, b) => a.startAt - b.startAt || a.endAt - b.endAt);

  if (valid.length === 0) return [];

  const merged: TimeInterval[] = [{ ...valid[0] }];
  for (let idx = 1; idx < valid.length; idx++) {
    const curr = valid[idx];
    const last = merged[merged.length - 1];
    if (curr.startAt <= last.endAt) {
      if (curr.endAt > last.endAt) {
        last.endAt = curr.endAt;
      }
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

export function intervalsOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number
): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Khai triển toàn bộ khoảng thời gian BẬN cứng (giờ ngủ + TKB cố định + bận đột xuất + phiên học hiện có)
 * trong cửa sổ [windowStartMs, windowEndMs] theo múi giờ Asia/Ho_Chi_Minh.
 */
export function expandBusyIntervals(
  windowStartMs: number,
  windowEndMs: number,
  preferences: SchedulerPreferences,
  fixedBlocks: FixedBlockInput[],
  existingSessions: ExistingSessionInput[],
  options?: { padExistingSessionsWithBreak?: boolean }
): TimeInterval[] {
  if (windowEndMs <= windowStartMs) return [];

  const raw: TimeInterval[] = [];
  const dates = enumerateVNDates(windowStartMs, windowEndMs);

  // 1. Giờ ngủ hằng ngày (xử lý cả ngủ qua nửa đêm 23:00->06:30 lẫn cùng ngày 00:30->07:00)
  const sleepStartMin = parseHHMM(preferences.sleepStart);
  const sleepEndMin = parseHHMM(preferences.sleepEnd);

  if (sleepStartMin !== sleepEndMin) {
    const sleepDurationMin =
      sleepStartMin > sleepEndMin
        ? 1440 - sleepStartMin + sleepEndMin
        : sleepEndMin - sleepStartMin;

    for (const dateStr of dates) {
      const startAt = fromVNDateMinutes(dateStr, sleepStartMin);
      const endAt = startAt + sleepDurationMin * MINUTE_MS;
      if (intervalsOverlap(startAt, endAt, windowStartMs, windowEndMs)) {
        raw.push({ startAt, endAt, label: "Giờ ngủ", source: "sleep" });
      }
    }
  }

  // 2. Lịch cố định (lặp hàng tuần) & lịch bận đột xuất 1 ngày (busy_once)
  for (const dateStr of dates) {
    const noonMs = fromVNDateMinutes(dateStr, 12 * 60);
    const dow = getVNDayOfWeek(noonMs);

    for (const block of fixedBlocks) {
      const matches = block.isRecurring
        ? block.dayOfWeek === dow
        : block.specificDate === dateStr;

      if (!matches) continue;

      const startMin = parseHHMM(block.startTime);
      let endMin = parseHHMM(block.endTime);
      if (endMin <= startMin) {
        endMin += 1440; // Bận vắt qua nửa đêm
      }

      const startAt = fromVNDateMinutes(dateStr, startMin);
      const endAt = fromVNDateMinutes(dateStr, endMin);
      if (intervalsOverlap(startAt, endAt, windowStartMs, windowEndMs)) {
        raw.push({
          startAt,
          endAt,
          label: block.title,
          source: "fixed",
        });
      }
    }
  }

  // 3. Các phiên học đang giữ lịch (scheduled hoặc completed)
  const breakPadMs =
    options?.padExistingSessionsWithBreak && preferences.breakMinutes > 0
      ? preferences.breakMinutes * MINUTE_MS
      : 0;

  for (const session of existingSessions) {
    if (session.status !== "scheduled" && session.status !== "completed") {
      continue;
    }
    const startAt = session.startAt - breakPadMs;
    const endAt = session.endAt + breakPadMs;
    if (intervalsOverlap(startAt, endAt, windowStartMs, windowEndMs)) {
      raw.push({
        startAt,
        endAt,
        label: session.taskTitle ?? "Phiên học hiện có",
        source: "existing_session",
      });
    }
  }

  return mergeIntervals(raw);
}

/**
 * Chia 1 khoảng trống theo mốc 00:00 giờ Việt Nam để kế toán tải học từng ngày chính xác.
 */
function splitByVNMidnight(startAt: number, endAt: number): FreeSlot[] {
  const result: FreeSlot[] = [];
  let cursor = startAt;

  while (cursor < endAt) {
    const parts = toVNDateParts(cursor);
    const nextMidnight = fromVNDateMinutes(parts.dateStr, 0) + DAY_MS;
    const segEnd = Math.min(endAt, nextMidnight);
    const durationMinutes = Math.floor((segEnd - cursor) / MINUTE_MS);

    if (durationMinutes > 0) {
      result.push({
        startAt: cursor,
        endAt: segEnd,
        durationMinutes,
        dateStr: parts.dateStr,
      });
    }
    cursor = segEnd;
  }

  return result;
}

/**
 * Tính phần bù [windowStartMs, windowEndMs] \ busyIntervals -> danh sách khung giờ trống sạch,
 * đã lọc các mẩu vụn nhỏ hơn minSessionMinutes.
 */
export function computeFreeSlots(
  windowStartMs: number,
  windowEndMs: number,
  busyIntervals: TimeInterval[],
  minSessionMinutes = DEFAULT_MIN_SESSION_MINUTES
): FreeSlot[] {
  if (windowEndMs <= windowStartMs) return [];

  const mergedBusy = mergeIntervals(busyIntervals);
  const rawFree: Array<{ startAt: number; endAt: number }> = [];
  let cursor = windowStartMs;

  for (const busy of mergedBusy) {
    if (busy.endAt <= cursor) continue;
    if (busy.startAt >= windowEndMs) break;

    if (busy.startAt > cursor) {
      rawFree.push({
        startAt: cursor,
        endAt: Math.min(busy.startAt, windowEndMs),
      });
    }
    cursor = Math.max(cursor, busy.endAt);
  }

  if (cursor < windowEndMs) {
    rawFree.push({ startAt: cursor, endAt: windowEndMs });
  }

  const dailySlots: FreeSlot[] = [];
  for (const seg of rawFree) {
    for (const daySlot of splitByVNMidnight(seg.startAt, seg.endAt)) {
      if (daySlot.durationMinutes >= minSessionMinutes) {
        dailySlots.push(daySlot);
      }
    }
  }

  return dailySlots;
}

export function getStudyPeriodForMs(ms: number): StudyPeriod {
  const { hour } = toVNDateParts(ms);
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  return "evening";
}

export function getPeriodPreferenceRank(
  period: StudyPeriod,
  preferredSlots: StudyPeriod[]
): number {
  const idx = preferredSlots.indexOf(period);
  return idx === -1 ? preferredSlots.length + 1 : idx;
}
