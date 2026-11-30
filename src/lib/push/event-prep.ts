/**
 * Proactive Campus Event Prep (Phase 7B):
 * Quét các sự kiện trường / hoạt động ngoại khóa 1 lần (`isRecurring === false`)
 * sắp bắt đầu trước 30 phút để Worker bắn Web Push nhắc mang thẻ SV, quét QR
 * và chụp ảnh check-in làm minh chứng Điểm Rèn Luyện (ĐRL).
 */

import {
  MINUTE_MS,
  VN_TIMEZONE,
  getZonedDateParts,
  zonedWallClockToUtcMs,
} from "@/lib/scheduler/timezone";
import { isDrlSubjectName } from "@/lib/subjects/drl";

export interface EventPrepFixedBlockInput {
  id: string;
  title: string;
  category: string;
  isRecurring: boolean;
  specificDate: string | null;
  startTime: string;
  endTime: string;
}

export interface UpcomingCampusEventMatch {
  block: EventPrepFixedBlockInput;
  dateStr: string;
  minutesUntilStart: number;
  startAtMs: number;
}

export interface EventPrepContext {
  eventTitle: string;
  startTime: string;
  endTime: string;
  minutesUntilStart: number;
  isDrlEvent: boolean;
  checklist: string[];
  drlSubjectId: string | null;
}

export function isCampusOrDrlEventTitle(title: string): boolean {
  const n = title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");

  const keywords = [
    "hoi thao",
    "workshop",
    "clb",
    "cau lac bo",
    "drl",
    "ren luyen",
    "tinh nguyen",
    "hien mau",
    "toa dam",
    "talkshow",
    "su kien",
    "hoi truong",
    "doan",
    "ngay hoi",
    "seminar",
    "hackathon",
    "chao don",
  ];
  return keywords.some((kw) => n.includes(kw));
}

/**
 * Tìm các sự kiện 1 lần (specificDate === hôm nay) sắp bắt đầu trong cửa sổ [target - tolerance, target + tolerance] phút.
 */
export function findUpcomingCampusEventsInWindow(
  nowMs: number,
  fixedBlocks: EventPrepFixedBlockInput[],
  targetMinutesBefore = 30,
  toleranceMinutes = 3,
  timeZone: string = VN_TIMEZONE
): UpcomingCampusEventMatch[] {
  const todayLocal = getZonedDateParts(nowMs, timeZone).dateStr;
  const minMins = Math.max(1, targetMinutesBefore - toleranceMinutes);
  const maxMins = targetMinutesBefore + toleranceMinutes;

  const matches: UpcomingCampusEventMatch[] = [];
  for (const block of fixedBlocks) {
    if (block.isRecurring || !block.specificDate) continue;
    if (block.specificDate !== todayLocal) continue;

    let startAtMs: number;
    try {
      startAtMs = zonedWallClockToUtcMs(
        block.specificDate,
        block.startTime,
        timeZone
      );
    } catch {
      continue;
    }

    const diffMins = Math.round((startAtMs - nowMs) / MINUTE_MS);
    if (diffMins >= minMins && diffMins <= maxMins) {
      matches.push({
        block,
        dateStr: todayLocal,
        minutesUntilStart: diffMins,
        startAtMs,
      });
    }
  }

  return matches;
}

export function buildEventPrepContext(params: {
  eventTitle: string;
  startTime: string;
  endTime: string;
  minutesUntilStart: number;
  subjects: Array<{ id: string; name: string }>;
}): EventPrepContext {
  const isDrlEvent = isCampusOrDrlEventTitle(params.eventTitle);
  const drlSubject =
    params.subjects.find((s) => isDrlSubjectName(s.name)) ?? null;

  const checklist = isDrlEvent
    ? [
        "Mang thẻ sinh viên / điện thoại sẵn sàng quét QR điểm danh ĐRL",
        "Chụp 1 ảnh check-in tại sự kiện rồi gửi vào StudyFlow AI để lưu minh chứng cộng điểm",
      ]
    : [
        "Kiểm tra địa điểm & chuẩn bị di chuyển sớm để không trễ giờ",
      ];

  return {
    eventTitle: params.eventTitle,
    startTime: params.startTime,
    endTime: params.endTime,
    minutesUntilStart: params.minutesUntilStart,
    isDrlEvent,
    checklist,
    drlSubjectId: drlSubject?.id ?? null,
  };
}
