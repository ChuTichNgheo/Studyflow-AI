import { expandBusyIntervals, intervalsOverlap } from "./free-slots";
import { planTasksDeterministically } from "./planner";
import { MINUTE_MS, getVNDateString } from "./timezone";
import type {
  ExistingSessionInput,
  RescheduleChangeItem,
  RescheduleInput,
  RescheduleResult,
  SchedulableTask,
} from "./types";

/**
 * Thuật toán Auto-Reschedule tất định ("Vỡ kế hoạch - Xếp lại hộ tôi"):
 * 1. Xác định các phiên học bị ảnh hưởng (đã lỡ, quá giờ, trùng lịch bận đột xuất mới, hoặc toàn bộ hôm nay).
 * 2. Kéo theo các phiên phụ thuộc phía sau của cùng mục tiêu để giữ nguyên thứ tự Backward Planning.
 * 3. Chạy lại Deterministic Scheduler trên phần thời lượng chưa hoàn tất và xuất Diff trước/sau.
 */
export function computeReschedulePlan(input: RescheduleInput): RescheduleResult {
  const { nowMs, mode, preferences, fixedBlocks, allSessions, tasks } = input;
  const taskMap = new Map(tasks.map((t) => [t.id, t]));
  const todayVN = getVNDateString(nowMs);

  const activeCandidates = allSessions.filter(
    (s) => s.status === "scheduled" || s.status === "missed"
  );

  if (activeCandidates.length === 0) {
    return {
      cancelledSessionIds: [],
      keptSessionIds: [],
      newSessions: [],
      changes: [],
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
    };
  }

  const minWindow = Math.min(nowMs, ...activeCandidates.map((s) => s.startAt));
  const maxWindow = Math.max(nowMs, ...activeCandidates.map((s) => s.endAt));

  // Kiểm tra xung đột với giờ ngủ + fixedBlocks (bao gồm busy_once mới thêm!)
  const busyWithoutSessions = expandBusyIntervals(
    minWindow,
    maxWindow,
    preferences,
    fixedBlocks,
    [],
    { padExistingSessionsWithBreak: false }
  );

  const impactedSet = new Set<string>();

  for (const session of activeCandidates) {
    if (session.status === "missed") {
      impactedSet.add(session.id);
      continue;
    }
    if (mode === "all_unfinished") {
      impactedSet.add(session.id);
      continue;
    }
    // Phiên đã qua giờ bắt đầu mà chưa hoàn thành -> coi như lỡ lịch
    if (session.startAt < nowMs) {
      impactedSet.add(session.id);
      continue;
    }
    // Chế độ "Hôm nay bận / nghỉ phần còn lại"
    if (mode === "today_remaining" && getVNDateString(session.startAt) === todayVN) {
      impactedSet.add(session.id);
      continue;
    }
    // Phiên bị trùng với giờ bận/TKB/giờ ngủ mới cập nhật
    const hasConflict = busyWithoutSessions.some((busy) =>
      intervalsOverlap(session.startAt, session.endAt, busy.startAt, busy.endAt)
    );
    if (hasConflict) {
      impactedSet.add(session.id);
    }
  }

  // Lan truyền phụ thuộc: nếu 1 task có orderIndex nhỏ bị dời, kéo theo các task orderIndex lớn hơn của cùng goal
  // để đảm bảo thứ tự thực hiện không bị đảo lộn sau khi xếp lại.
  const impactedGoalMinOrder = new Map<string, number>();
  for (const session of activeCandidates) {
    if (!impactedSet.has(session.id)) continue;
    const task = taskMap.get(session.taskId);
    if (!task) continue;
    const prev = impactedGoalMinOrder.get(task.goalId);
    if (prev === undefined || task.orderIndex < prev) {
      impactedGoalMinOrder.set(task.goalId, task.orderIndex);
    }
  }

  for (const session of activeCandidates) {
    if (impactedSet.has(session.id)) continue;
    const task = taskMap.get(session.taskId);
    if (!task) continue;
    const minImpactedOrder = impactedGoalMinOrder.get(task.goalId);
    if (minImpactedOrder !== undefined && task.orderIndex >= minImpactedOrder) {
      impactedSet.add(session.id);
    }
  }

  const cancelledSessions: ExistingSessionInput[] = [];
  const keptSessions: ExistingSessionInput[] = [];

  for (const session of allSessions) {
    if (impactedSet.has(session.id)) {
      cancelledSessions.push(session);
    } else if (session.status === "scheduled" || session.status === "completed") {
      keptSessions.push(session);
    }
  }

  if (cancelledSessions.length === 0) {
    return {
      cancelledSessionIds: [],
      keptSessionIds: keptSessions.map((s) => s.id),
      newSessions: [],
      changes: [],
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
    };
  }

  // Tính tổng thời lượng cần xếp lại cho từng task bị ảnh hưởng
  const minutesByTask = new Map<string, number>();
  const previousSlotsByTask = new Map<
    string,
    Array<{ startAt: number; endAt: number }>
  >();

  for (const s of cancelledSessions) {
    const durationMin = Math.max(15, Math.round((s.endAt - s.startAt) / MINUTE_MS));
    minutesByTask.set(s.taskId, (minutesByTask.get(s.taskId) ?? 0) + durationMin);
    const list = previousSlotsByTask.get(s.taskId) ?? [];
    list.push({ startAt: s.startAt, endAt: s.endAt });
    previousSlotsByTask.set(s.taskId, list);
  }

  // Nếu cùng mục tiêu vẫn còn phiên học của task orderIndex nhỏ hơn ĐANG GIỮ LẠI -> đặt minStartAt sau phiên đó
  const keptGoalLastEndByOrder = new Map<string, Map<number, number>>();
  for (const ks of keptSessions) {
    if (ks.status !== "scheduled") continue;
    const task = taskMap.get(ks.taskId);
    if (!task) continue;
    const orderMap = keptGoalLastEndByOrder.get(task.goalId) ?? new Map<number, number>();
    const prevEnd = orderMap.get(task.orderIndex) ?? 0;
    orderMap.set(task.orderIndex, Math.max(prevEnd, ks.endAt));
    keptGoalLastEndByOrder.set(task.goalId, orderMap);
  }

  const tasksToReplan: SchedulableTask[] = [];
  for (const [taskId, remainingMinutes] of minutesByTask.entries()) {
    const task = taskMap.get(taskId);
    if (!task) continue;

    let minStartAt = nowMs;
    const orderMap = keptGoalLastEndByOrder.get(task.goalId);
    if (orderMap) {
      for (const [ord, endMs] of orderMap.entries()) {
        if (ord < task.orderIndex) {
          minStartAt = Math.max(
            minStartAt,
            endMs + preferences.breakMinutes * MINUTE_MS
          );
        }
      }
    }

    tasksToReplan.push({
      id: task.id,
      goalId: task.goalId,
      title: task.title,
      remainingMinutes,
      orderIndex: task.orderIndex,
      priority: task.priority,
      difficulty: task.difficulty,
      deadlineAt: task.deadlineAt,
      minStartAt,
    });
  }

  const plan = planTasksDeterministically({
    nowMs,
    preferences,
    fixedBlocks,
    existingSessions: keptSessions,
    tasks: tasksToReplan,
  });

  // Dựng danh sách Diff Trước / Sau phục vụ UI & Chat summary
  const newSlotsByTask = new Map<string, Array<{ startAt: number; endAt: number }>>();
  for (const ns of plan.sessions) {
    const list = newSlotsByTask.get(ns.taskId) ?? [];
    list.push({ startAt: ns.startAt, endAt: ns.endAt });
    newSlotsByTask.set(ns.taskId, list);
  }

  const changes: RescheduleChangeItem[] = [];
  for (const [taskId, prevSlots] of previousSlotsByTask.entries()) {
    const task = taskMap.get(taskId);
    changes.push({
      taskId,
      taskTitle: task?.title ?? "Nhiệm vụ học tập",
      previousSlots: prevSlots.sort((a, b) => a.startAt - b.startAt),
      newSlots: (newSlotsByTask.get(taskId) ?? []).sort(
        (a, b) => a.startAt - b.startAt
      ),
    });
  }

  return {
    cancelledSessionIds: cancelledSessions.map((s) => s.id),
    keptSessionIds: keptSessions.map((s) => s.id),
    newSessions: plan.sessions,
    changes,
    overload: plan.overload,
    invariantCheck: plan.invariantCheck,
  };
}
