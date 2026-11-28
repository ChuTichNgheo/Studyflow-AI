import { computeReschedulePlan } from "./reschedule";
import { formatVNRange } from "./timezone";
import type {
  ExistingSessionInput,
  FixedBlockInput,
  OverloadReport,
  RescheduleTaskContext,
  SchedulerPreferences,
} from "./types";

export interface WhatIfEventCandidate {
  title: string;
  dateStr: string; // YYYY-MM-DD (Asia/Ho_Chi_Minh)
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  location?: string | null;
}

export interface WhatIfSimulationInput {
  nowMs: number;
  event: WhatIfEventCandidate;
  preferences: SchedulerPreferences;
  fixedBlocks: FixedBlockInput[];
  allSessions: ExistingSessionInput[];
  tasks: RescheduleTaskContext[];
}

export interface WhatIfSimulationResult {
  event: WhatIfEventCandidate;
  canAttendSafely: boolean;
  conflictingSessionsCount: number;
  rescheduledSessionsCount: number;
  invariantValid: boolean;
  shortfallMinutes: number;
  overload: OverloadReport;
  movedPreview: Array<{
    taskTitle: string;
    previousRanges: string[];
    newRanges: string[];
  }>;
  verdictHeadline: string;
}

/**
 * MÔ PHỎNG WHAT-IF (DRY-RUN) — 100% TẤT ĐỊNH, KHÔNG GHI DB:
 * Giả lập chèn thêm 1 sự kiện bên ngoài (Hội thảo, CLB, Workshop, Hoạt động trường...)
 * vào lịch hiện tại rồi chạy Deterministic Rescheduler để trả lời chính xác bằng toán học:
 * "Mình đi sự kiện này có bị trễ deadline đồ án/thi không?"
 */
export function simulateExternalEventImpact(
  input: WhatIfSimulationInput
): WhatIfSimulationResult {
  const hypotheticalBlock: FixedBlockInput = {
    id: `what-if-${input.event.dateStr}-${input.event.startTime}`,
    title: input.event.title,
    category: "busy_once",
    isRecurring: false,
    dayOfWeek: null,
    specificDate: input.event.dateStr,
    startTime: input.event.startTime,
    endTime: input.event.endTime,
  };

  const simulated = computeReschedulePlan({
    nowMs: input.nowMs,
    mode: "affected_only",
    preferences: input.preferences,
    fixedBlocks: [...input.fixedBlocks, hypotheticalBlock],
    allSessions: input.allSessions,
    tasks: input.tasks,
  });

  const canAttendSafely =
    simulated.invariantCheck.valid && !simulated.overload.isOverloaded;

  const conflictingSessionsCount = simulated.cancelledSessionIds.length;
  const rescheduledSessionsCount = simulated.newSessions.length;
  const shortfallMinutes = simulated.overload.shortfallMinutes;

  let verdictHeadline: string;
  if (canAttendSafely && conflictingSessionsCount === 0) {
    verdictHeadline =
      "Đi thoải mái! Sự kiện không đụng bất kỳ phiên học nào và vẫn giữ nguyên tiến độ.";
  } else if (canAttendSafely) {
    verdictHeadline = `Đi được! Chỉ cần tự động dời ${conflictingSessionsCount} phiên sang khung trống khác, vẫn kịp 100% deadline.`;
  } else {
    const hours = (shortfallMinutes / 60).toFixed(1).replace(/\.0$/, "");
    verdictHeadline = `Cảnh báo quá tải: Nếu đi sự kiện này sẽ thiếu ${hours} giờ (${shortfallMinutes} phút) trước deadline!`;
  }

  return {
    event: input.event,
    canAttendSafely,
    conflictingSessionsCount,
    rescheduledSessionsCount,
    invariantValid: simulated.invariantCheck.valid,
    shortfallMinutes,
    overload: simulated.overload,
    movedPreview: simulated.changes.map((c) => ({
      taskTitle: c.taskTitle,
      previousRanges: c.previousSlots.map((p) =>
        formatVNRange(p.startAt, p.endAt)
      ),
      newRanges: c.newSlots.map((n) => formatVNRange(n.startAt, n.endAt)),
    })),
    verdictHeadline,
  };
}
