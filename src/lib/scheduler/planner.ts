import {
  DEFAULT_MIN_SESSION_MINUTES,
  computeFreeSlots,
  expandBusyIntervals,
  getPeriodPreferenceRank,
  getStudyPeriodForMs,
  intervalsOverlap,
} from "./free-slots";
import {
  MINUTE_MS,
  formatVNRange,
  fromVNDateMinutes,
  getVNDateString,
  roundUpToInterval,
} from "./timezone";
import type {
  ExistingSessionInput,
  FixedBlockInput,
  FreeSlot,
  InvariantViolation,
  OverloadReport,
  OverloadTaskDetail,
  PriorityLevel,
  SchedulableTask,
  SchedulePlanInput,
  SchedulePlanResult,
  ScheduledSessionDraft,
  SchedulerPreferences,
} from "./types";

const PRIORITY_WEIGHT: Record<PriorityLevel, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

/**
 * Chia tổng thời lượng một task thành các phiên học tập trung hợp lý,
 * tránh sinh ra phiên vụn cuối cùng (VD: 75p không tách 60+15 mà giữ 75p hoặc tách cân đối).
 */
export function splitTaskIntoChunks(
  totalMinutes: number,
  defaultSessionMinutes: number,
  minSessionMinutes: number,
  maxSessionMinutes: number
): number[] {
  if (totalMinutes <= 0) return [];
  if (totalMinutes <= maxSessionMinutes) {
    return [totalMinutes];
  }

  const target = Math.max(minSessionMinutes, Math.min(defaultSessionMinutes, maxSessionMinutes));
  const chunks: number[] = [];
  let remaining = totalMinutes;

  while (remaining > 0) {
    if (remaining <= maxSessionMinutes) {
      chunks.push(remaining);
      break;
    }

    const afterTake = remaining - target;
    if (afterTake < minSessionMinutes) {
      // Chia đôi đều để tránh mẩu vụn nhỏ hơn minSessionMinutes
      const firstHalf = Math.ceil(remaining / 2 / 5) * 5;
      const secondHalf = remaining - firstHalf;
      chunks.push(firstHalf);
      if (secondHalf > 0) chunks.push(secondHalf);
      break;
    }

    chunks.push(target);
    remaining = afterTake;
  }

  return chunks;
}

/**
 * Tạo các thời điểm bắt đầu ứng viên trong 1 khung giờ trống (đầu slot + đầu các buổi ưa thích)
 * để xếp phiên học ưu tiên khung giờ sinh viên thích nhất trong ngày.
 */
function getCandidateStartsInSlot(
  slot: FreeSlot,
  earliestStart: number,
  latestEnd: number,
  chunkDurationMs: number
): number[] {
  const minStart = Math.max(slot.startAt, earliestStart);
  const maxStart = Math.min(slot.endAt, latestEnd) - chunkDurationMs;
  if (maxStart < minStart) return [];

  const candidates = new Set<number>([minStart]);

  // Mốc đầu các khung buổi trong ngày: sáng 07:00, chiều 13:30, tối 19:00
  const anchorMinutes = [7 * 60, 13 * 60 + 30, 18 * 60, 19 * 60];
  for (const mins of anchorMinutes) {
    const anchorMs = fromVNDateMinutes(slot.dateStr, mins);
    if (anchorMs >= minStart && anchorMs <= maxStart) {
      candidates.add(anchorMs);
    }
  }

  return Array.from(candidates).sort((a, b) => a - b);
}

/**
 * Cắt bỏ đoạn [chosenStart, chosenEnd] (kèm đệm nghỉ breakMinutes 2 đầu) ra khỏi danh sách slot trống.
 */
function carveSlot(
  slots: FreeSlot[],
  slotIndex: number,
  chosenStart: number,
  chosenEnd: number,
  breakMs: number,
  minSessionMs: number
): void {
  const slot = slots[slotIndex];
  const replacements: FreeSlot[] = [];

  const leftEnd = chosenStart - breakMs;
  if (leftEnd - slot.startAt >= minSessionMs) {
    replacements.push({
      startAt: slot.startAt,
      endAt: leftEnd,
      durationMinutes: Math.floor((leftEnd - slot.startAt) / MINUTE_MS),
      dateStr: slot.dateStr,
    });
  }

  const rightStart = chosenEnd + breakMs;
  if (slot.endAt - rightStart >= minSessionMs) {
    replacements.push({
      startAt: rightStart,
      endAt: slot.endAt,
      durationMinutes: Math.floor((slot.endAt - rightStart) / MINUTE_MS),
      dateStr: slot.dateStr,
    });
  }

  slots.splice(slotIndex, 1, ...replacements);
}

interface PassAttemptResult {
  sessions: ScheduledSessionDraft[];
  shortfallMinutes: number;
  affectedTasks: OverloadTaskDetail[];
}

function runSchedulingPass(
  sortedTasks: SchedulableTask[],
  initialSlots: FreeSlot[],
  initialDailyMinutes: Map<string, number>,
  horizonStart: number,
  preferences: SchedulerPreferences,
  dailyCapMinutes: number
): PassAttemptResult {
  const minSessionMinutes = Math.max(
    15,
    preferences.minSessionMinutes ?? DEFAULT_MIN_SESSION_MINUTES
  );
  const defaultSessionMinutes = Math.max(
    minSessionMinutes,
    preferences.defaultSessionMinutes || 60
  );
  const maxSessionMinutes = Math.max(
    defaultSessionMinutes,
    preferences.maxSessionMinutes ?? Math.min(90, defaultSessionMinutes + 30)
  );
  const breakMs = Math.max(0, preferences.breakMinutes) * MINUTE_MS;
  const minSessionMs = minSessionMinutes * MINUTE_MS;

  // Bản sao sâu danh sách slot & tải theo ngày cho pass này
  const slots: FreeSlot[] = initialSlots.map((s) => ({ ...s }));
  const dailyUsed = new Map<string, number>(initialDailyMinutes);
  const goalCursorMs = new Map<string, number>();

  const sessions: ScheduledSessionDraft[] = [];
  const affectedTasks: OverloadTaskDetail[] = [];
  let totalShortfall = 0;

  for (const task of sortedTasks) {
    if (task.remainingMinutes <= 0) continue;

    const plannedChunks = splitTaskIntoChunks(
      task.remainingMinutes,
      defaultSessionMinutes,
      minSessionMinutes,
      maxSessionMinutes
    );

    let scheduledForTask = 0;
    const taskDrafts: ScheduledSessionDraft[] = [];

    // Đảm bảo thứ tự phụ thuộc trong cùng 1 mục tiêu (task orderIndex sau bắt đầu sau task trước)
    let taskEarliestStart = Math.max(
      horizonStart,
      task.minStartAt ?? horizonStart,
      goalCursorMs.get(task.goalId) ?? horizonStart
    );

    // Hàng đợi động các chunk (có thể tách nhỏ hơn nếu còn khung trống vừa phải trước deadline)
    const queue = [...plannedChunks];

    while (queue.length > 0) {
      const chunkMinutes = queue.shift()!;
      const chunkMs = chunkMinutes * MINUTE_MS;

      let bestChoice: {
        slotIndex: number;
        startAt: number;
        endAt: number;
        dateStr: string;
        score: number;
      } | null = null;

      // Tìm ngày sớm nhất còn chỗ để tiến độ trôi mượt mà theo thứ tự Backward Planning
      let earliestEligibleDate: string | null = null;

      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        if (slot.endAt <= taskEarliestStart) continue;
        if (slot.startAt >= task.deadlineAt) break;

        const usedToday = dailyUsed.get(slot.dateStr) ?? 0;
        if (Number.isFinite(dailyCapMinutes) && usedToday + chunkMinutes > dailyCapMinutes) {
          continue;
        }

        const starts = getCandidateStartsInSlot(
          slot,
          taskEarliestStart,
          task.deadlineAt,
          chunkMs
        );
        if (starts.length === 0) continue;

        if (earliestEligibleDate === null) {
          earliestEligibleDate = slot.dateStr;
        }

        // Chỉ so sánh ưu tiên buổi học trong phạm vi ngày sớm nhất (hoặc ngày kế tiếp)
        // để tránh nhảy quá sát deadline làm kẹt các task phụ thuộc phía sau.
        if (slot.dateStr > earliestEligibleDate) {
          // Cho phép xét thêm tối đa ngày tiếp theo nếu ngày đầu không có buổi ưu tiên #0
          if (bestChoice && bestChoice.score < 50) {
            break;
          }
        }

        for (const startAt of starts) {
          const endAt = startAt + chunkMs;
          const period = getStudyPeriodForMs(startAt);
          const prefRank = getPeriodPreferenceRank(period, preferences.preferredSlots);

          // Điểm thấp hơn = tốt hơn
          const dayPenalty = slot.dateStr === earliestEligibleDate ? 0 : 120;
          const periodWeight = task.difficulty === "hard" ? 30 : 20;
          const score = dayPenalty + prefRank * periodWeight + usedToday * 0.1;

          if (
            bestChoice === null ||
            score < bestChoice.score ||
            (score === bestChoice.score && startAt < bestChoice.startAt)
          ) {
            bestChoice = {
              slotIndex: i,
              startAt,
              endAt,
              dateStr: slot.dateStr,
              score,
            };
          }
        }
      }

      if (bestChoice) {
        carveSlot(
          slots,
          bestChoice.slotIndex,
          bestChoice.startAt,
          bestChoice.endAt,
          breakMs,
          minSessionMs
        );

        dailyUsed.set(
          bestChoice.dateStr,
          (dailyUsed.get(bestChoice.dateStr) ?? 0) + chunkMinutes
        );

        const draft: ScheduledSessionDraft = {
          tempId: `${task.id}::chunk-${taskDrafts.length + 1}`,
          taskId: task.id,
          goalId: task.goalId,
          taskTitle: task.title,
          startAt: bestChoice.startAt,
          endAt: bestChoice.endAt,
          durationMinutes: chunkMinutes,
          chunkIndex: taskDrafts.length + 1,
          totalChunks: 0, // Cập nhật sau khi xếp xong task
          dateStr: bestChoice.dateStr,
        };
        taskDrafts.push(draft);
        scheduledForTask += chunkMinutes;

        // Các chunk tiếp theo của cùng task hoặc task sau phải xếp sau mốc này + thời gian nghỉ
        taskEarliestStart = Math.max(taskEarliestStart, bestChoice.endAt + breakMs);
      } else if (chunkMinutes >= minSessionMinutes * 2) {
        // Thử chia nhỏ hơn (tới tối thiểu minSessionMinutes) để lấp khung giờ trống hẹp trước deadline
        const halfA = Math.floor(chunkMinutes / 2 / 5) * 5;
        const halfB = chunkMinutes - halfA;
        if (halfA >= minSessionMinutes && halfB >= minSessionMinutes) {
          queue.unshift(halfA, halfB);
          continue;
        }
      }
    }

    for (const draft of taskDrafts) {
      draft.totalChunks = taskDrafts.length;
      sessions.push(draft);
    }

    if (taskDrafts.length > 0) {
      const lastEnd = Math.max(...taskDrafts.map((d) => d.endAt));
      const prevCursor = goalCursorMs.get(task.goalId) ?? horizonStart;
      goalCursorMs.set(task.goalId, Math.max(prevCursor, lastEnd + breakMs));
    }

    const shortfall = Math.max(0, task.remainingMinutes - scheduledForTask);
    if (shortfall > 0) {
      totalShortfall += shortfall;
      affectedTasks.push({
        taskId: task.id,
        goalId: task.goalId,
        taskTitle: task.title,
        deadlineAt: task.deadlineAt,
        requiredMinutes: task.remainingMinutes,
        scheduledMinutes: scheduledForTask,
        shortfallMinutes: shortfall,
      });
    }
  }

  return {
    sessions,
    shortfallMinutes: totalShortfall,
    affectedTasks,
  };
}

/**
 * Bộ kiểm tra bất biến độc lập (Zero-Overlap & Constraint Verifier).
 * Chứng minh toán học 0% trùng giờ ngủ, 0% trùng TKB, 0% trùng phiên khác,
 * không vượt deadline và giữ đúng thứ tự phụ thuộc của từng mục tiêu.
 */
export function verifyScheduleInvariants(
  plannedSessions: ScheduledSessionDraft[],
  tasks: SchedulableTask[],
  fixedBlocks: FixedBlockInput[],
  existingSessions: ExistingSessionInput[],
  preferences: SchedulerPreferences
): { valid: boolean; violations: InvariantViolation[] } {
  const violations: InvariantViolation[] = [];
  if (plannedSessions.length === 0) {
    return { valid: true, violations };
  }

  const taskMap = new Map(tasks.map((t) => [t.id, t]));
  const minStart = Math.min(...plannedSessions.map((s) => s.startAt));
  const maxEnd = Math.max(...plannedSessions.map((s) => s.endAt));

  // Dựng lại lịch bận cứng (không đệm break để kiểm tra xung đột thật sự)
  const hardBusy = expandBusyIntervals(
    minStart,
    maxEnd,
    preferences,
    fixedBlocks,
    existingSessions,
    { padExistingSessionsWithBreak: false }
  );

  // 1. Kiểm tra range hợp lệ, deadline và xung đột với giờ ngủ/TKB/phiên cũ
  for (const session of plannedSessions) {
    if (session.endAt <= session.startAt) {
      violations.push({
        type: "invalid_range",
        message: `Phiên "${session.taskTitle}" có khoảng thời gian không hợp lệ.`,
        sessionIds: [session.tempId],
      });
      continue;
    }

    const task = taskMap.get(session.taskId);
    if (task && session.endAt > task.deadlineAt) {
      violations.push({
        type: "past_deadline",
        message: `Phiên "${session.taskTitle}" (${formatVNRange(session.startAt, session.endAt)}) vượt quá deadline.`,
        sessionIds: [session.tempId],
      });
    }

    for (const busy of hardBusy) {
      if (intervalsOverlap(session.startAt, session.endAt, busy.startAt, busy.endAt)) {
        violations.push({
          type: "overlap_busy",
          message: `Phiên "${session.taskTitle}" (${formatVNRange(session.startAt, session.endAt)}) trùng với "${busy.label ?? "lịch bận"}".`,
          sessionIds: [session.tempId],
        });
        break;
      }
    }
  }

  // 2. Sweep-line kiểm tra 0% trùng giữa các phiên mới được xếp
  const sortedPlanned = [...plannedSessions].sort(
    (a, b) => a.startAt - b.startAt || a.endAt - b.endAt
  );
  for (let i = 1; i < sortedPlanned.length; i++) {
    const prev = sortedPlanned[i - 1];
    const curr = sortedPlanned[i];
    if (curr.startAt < prev.endAt) {
      violations.push({
        type: "overlap_session",
        message: `Hai phiên mới trùng nhau: "${prev.taskTitle}" và "${curr.taskTitle}".`,
        sessionIds: [prev.tempId, curr.tempId],
      });
    }
  }

  // 3. Kiểm tra thứ tự phụ thuộc (orderIndex nhỏ hơn phải kết thúc trước khi orderIndex lớn hơn bắt đầu)
  const byGoal = new Map<string, ScheduledSessionDraft[]>();
  for (const s of plannedSessions) {
    const list = byGoal.get(s.goalId) ?? [];
    list.push(s);
    byGoal.set(s.goalId, list);
  }

  for (const [, goalSessions] of byGoal) {
    const taskBounds = new Map<
      string,
      { orderIndex: number; title: string; minStart: number; maxEnd: number }
    >();
    for (const s of goalSessions) {
      const task = taskMap.get(s.taskId);
      if (!task) continue;
      const existing = taskBounds.get(task.id);
      if (!existing) {
        taskBounds.set(task.id, {
          orderIndex: task.orderIndex,
          title: task.title,
          minStart: s.startAt,
          maxEnd: s.endAt,
        });
      } else {
        existing.minStart = Math.min(existing.minStart, s.startAt);
        existing.maxEnd = Math.max(existing.maxEnd, s.endAt);
      }
    }

    const ordered = Array.from(taskBounds.entries()).sort(
      (a, b) => a[1].orderIndex - b[1].orderIndex
    );
    for (let i = 1; i < ordered.length; i++) {
      const prev = ordered[i - 1][1];
      const curr = ordered[i][1];
      if (curr.orderIndex > prev.orderIndex && curr.minStart < prev.maxEnd) {
        violations.push({
          type: "dependency_order",
          message: `Sai thứ tự phụ thuộc: "${curr.title}" bắt đầu trước khi "${prev.title}" hoàn tất.`,
          sessionIds: [ordered[i - 1][0], ordered[i][0]],
        });
      }
    }
  }

  return {
    valid: violations.length === 0,
    violations,
  };
}

function buildOverloadSuggestions(
  shortfallMinutes: number,
  affectedTasks: OverloadTaskDetail[],
  preferences: SchedulerPreferences
): string[] {
  if (shortfallMinutes <= 0) return [];
  const hours = (shortfallMinutes / 60).toFixed(1).replace(/\.0$/, "");
  const suggestions = [
    `Hiện còn thiếu khoảng ${hours} giờ (${shortfallMinutes} phút) trước deadline cho ${affectedTasks.length} đầu việc.`,
    `Thử giảm bớt phạm vi/thời lượng các mục tiêu ưu tiên thấp hoặc tách nhỏ khối lượng cho tuần sau.`,
    `Nếu gấp, có thể tạm mở rộng khung giờ học buổi sáng sớm (giờ dậy hiện tại: ${preferences.sleepEnd}) hoặc tận dụng cuối tuần.`,
  ];
  return suggestions;
}

/**
 * LÕI XẾP LỊCH TẤT ĐỊNH (DETERMINISTIC SCHEDULER ENGINE)
 * - 100% TypeScript thuần, không gọi LLM -> 0% ảo giác ngày giờ.
 * - Chiến lược 3 lớp: (1) Phân bổ đều bền vững -> (2) Dùng tối đa hạn mức ngày -> (3) Nới trần ngày khi sát deadline.
 * - Luôn tự chạy verifyScheduleInvariants() trước khi trả kết quả.
 */
export function planTasksDeterministically(
  input: SchedulePlanInput
): SchedulePlanResult {
  const { nowMs, preferences, fixedBlocks, existingSessions, tasks } = input;
  const activeTasks = tasks.filter((t) => t.remainingMinutes > 0);

  if (activeTasks.length === 0) {
    return {
      sessions: [],
      overload: {
        isOverloaded: false,
        totalRequiredMinutes: 0,
        totalScheduledMinutes: 0,
        shortfallMinutes: 0,
        totalFreeMinutesBeforeLatestDeadline: 0,
        relaxedDailyCapUsed: false,
        affectedTasks: [],
        suggestions: [],
      },
      invariantCheck: { valid: true, violations: [] },
      stats: {
        totalSessions: 0,
        totalMinutesScheduled: 0,
        daysUsed: 0,
        relaxedDailyCapUsed: false,
      },
    };
  }

  // Sắp xếp EDF (Earliest Deadline First) -> Priority -> Goal -> orderIndex
  const sortedTasks = [...activeTasks].sort((a, b) => {
    if (a.deadlineAt !== b.deadlineAt) return a.deadlineAt - b.deadlineAt;
    const pDiff = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
    if (pDiff !== 0) return pDiff;
    if (a.goalId !== b.goalId) return a.goalId.localeCompare(b.goalId);
    return a.orderIndex - b.orderIndex;
  });

  const horizonStart = roundUpToInterval(nowMs, 5);
  const latestDeadline = Math.max(...sortedTasks.map((t) => t.deadlineAt));
  const totalRequiredMinutes = sortedTasks.reduce(
    (sum, t) => sum + t.remainingMinutes,
    0
  );

  // Tính tổng khung giờ trống trước deadline xa nhất
  const busyForScheduling = expandBusyIntervals(
    horizonStart,
    latestDeadline,
    preferences,
    fixedBlocks,
    existingSessions,
    { padExistingSessionsWithBreak: true }
  );
  const minSessionMinutes = Math.max(
    15,
    preferences.minSessionMinutes ?? DEFAULT_MIN_SESSION_MINUTES
  );
  const freeSlots = computeFreeSlots(
    horizonStart,
    latestDeadline,
    busyForScheduling,
    minSessionMinutes
  );

  const totalFreeMinutes = freeSlots.reduce((sum, s) => sum + s.durationMinutes, 0);

  // Khởi tạo tải đã có từng ngày từ existingSessions
  const initialDailyMinutes = new Map<string, number>();
  for (const s of existingSessions) {
    if (s.status !== "scheduled") continue;
    const dateStr = getVNDateString(s.startAt);
    const dur = Math.max(0, Math.round((s.endAt - s.startAt) / MINUTE_MS));
    initialDailyMinutes.set(dateStr, (initialDailyMinutes.get(dateStr) ?? 0) + dur);
  }

  const uniqueFreeDays = new Set(freeSlots.map((s) => s.dateStr)).size;
  const maxDailyCap = Math.max(
    preferences.defaultSessionMinutes || 60,
    preferences.maxDailyStudyMinutes || 180
  );

  // Lớp 1A: Phân bổ nhịp độ nhẹ nhàng đều qua các ngày có sẵn
  const balancedDailyCap =
    uniqueFreeDays > 1
      ? Math.min(
          maxDailyCap,
          Math.max(
            preferences.defaultSessionMinutes || 60,
            Math.ceil(totalRequiredMinutes / uniqueFreeDays / 30) * 30 + 30
          )
        )
      : maxDailyCap;

  let chosenPass = runSchedulingPass(
    sortedTasks,
    freeSlots,
    initialDailyMinutes,
    horizonStart,
    preferences,
    balancedDailyCap
  );
  let relaxedDailyCapUsed = false;

  // Lớp 1B: Nếu phân bổ nhẹ chưa đủ, nâng lên hạn mức học mỗi ngày (maxDailyStudyMinutes)
  if (chosenPass.shortfallMinutes > 0 && balancedDailyCap < maxDailyCap) {
    const fullCapPass = runSchedulingPass(
      sortedTasks,
      freeSlots,
      initialDailyMinutes,
      horizonStart,
      preferences,
      maxDailyCap
    );
    if (fullCapPass.shortfallMinutes < chosenPass.shortfallMinutes) {
      chosenPass = fullCapPass;
    }
  }

  // Lớp 2: Nếu sát deadline vẫn thiếu giờ, tự động nới trần ngày để cố gắng cứu deadline
  if (chosenPass.shortfallMinutes > 0) {
    const emergencyPass = runSchedulingPass(
      sortedTasks,
      freeSlots,
      initialDailyMinutes,
      horizonStart,
      preferences,
      Number.POSITIVE_INFINITY
    );
    if (emergencyPass.shortfallMinutes < chosenPass.shortfallMinutes) {
      chosenPass = emergencyPass;
      relaxedDailyCapUsed = true;
    }
  }

  const totalScheduledMinutes = chosenPass.sessions.reduce(
    (sum, s) => sum + s.durationMinutes,
    0
  );
  const daysUsed = new Set(chosenPass.sessions.map((s) => s.dateStr)).size;

  const invariantCheck = verifyScheduleInvariants(
    chosenPass.sessions,
    sortedTasks,
    fixedBlocks,
    existingSessions,
    preferences
  );

  const overload: OverloadReport = {
    isOverloaded: chosenPass.shortfallMinutes > 0,
    totalRequiredMinutes,
    totalScheduledMinutes,
    shortfallMinutes: chosenPass.shortfallMinutes,
    totalFreeMinutesBeforeLatestDeadline: totalFreeMinutes,
    relaxedDailyCapUsed,
    affectedTasks: chosenPass.affectedTasks,
    suggestions: buildOverloadSuggestions(
      chosenPass.shortfallMinutes,
      chosenPass.affectedTasks,
      preferences
    ),
  };

  return {
    sessions: chosenPass.sessions,
    overload,
    invariantCheck,
    stats: {
      totalSessions: chosenPass.sessions.length,
      totalMinutesScheduled: totalScheduledMinutes,
      daysUsed,
      relaxedDailyCapUsed,
    },
  };
}
