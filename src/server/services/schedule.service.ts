import type { PgDatabase } from "@/db/pg";
import type { UserPreference } from "@/db/pg/schema";
import { generateOverloadAdvice } from "@/lib/ai/overload-advisor";
import { generateStudyScheduleIcs } from "@/lib/ics/generator";
import {
  computeReschedulePlan,
  formatMinutesHHMM,
  formatVNRange,
  parseHHMM,
  toVNDateParts,
  type RescheduleMode,
  type SchedulerPreferences,
  type StudyPeriod,
} from "@/lib/scheduler";
import { insertChatMessageInWorkspace } from "@/server/repositories/chat-messages.repository";
import {
  createFixedBlockInWorkspace,
  listFixedBlocksByWorkspace,
  replaceOcrFixedBlocksInWorkspace,
} from "@/server/repositories/fixed-blocks.repository";
import {
  listGoalsByWorkspace,
  markGoalsAtRiskInWorkspace,
} from "@/server/repositories/goals.repository";
import { getOrCreatePreferencesForWorkspace } from "@/server/repositories/preferences.repository";
import {
  createSessionsBatchInWorkspace,
  listSessionsByWorkspace,
  markSessionsRescheduledInWorkspace,
} from "@/server/repositories/sessions.repository";
import { findOrCreateSubjectByNameInWorkspace } from "@/server/repositories/subjects.repository";
import { listTasksByWorkspace } from "@/server/repositories/tasks.repository";
import {
  recordAuxiliaryAiUsage,
  resolveWorkspaceAiRuntime,
} from "@/server/services/ai-guard.service";
import type {
  PreferencesDTO,
  ScheduleSnapshotDTO,
  ToolResultDTO,
} from "@/types/studyflow";

export interface ScheduleActorContext {
  userId: string;
  workspaceId: string;
  timezone: string;
}

const VALID_PERIODS = new Set<StudyPeriod>(["morning", "afternoon", "evening"]);

export function sanitizePreferredSlots(raw: unknown): StudyPeriod[] {
  if (!Array.isArray(raw)) return ["evening", "morning", "afternoon"];
  const filtered = raw.filter(
    (item): item is StudyPeriod =>
      typeof item === "string" && VALID_PERIODS.has(item as StudyPeriod)
  );
  return filtered.length > 0 ? filtered : ["evening", "morning", "afternoon"];
}

export function toPreferencesDTO(
  pref: UserPreference,
  timezone: string
): PreferencesDTO {
  return {
    id: pref.id,
    displayName: pref.displayName,
    timezone,
    sleepStart: pref.sleepStart,
    sleepEnd: pref.sleepEnd,
    preferredSlots: sanitizePreferredSlots(pref.preferredSlots),
    defaultSessionMinutes: pref.defaultSessionMinutes,
    maxDailyStudyMinutes: pref.maxDailyStudyMinutes,
    breakMinutes: pref.breakMinutes,
    remindBeforeMinutes: pref.remindBeforeMinutes,
    morningBriefTime: pref.morningBriefTime,
    eveningCheckinTime: pref.eveningCheckinTime,
  };
}

export function toPgSchedulerPreferences(
  pref: UserPreference,
  timezone: string
): SchedulerPreferences {
  return {
    timezone,
    sleepStart: pref.sleepStart,
    sleepEnd: pref.sleepEnd,
    preferredSlots: sanitizePreferredSlots(pref.preferredSlots),
    defaultSessionMinutes: pref.defaultSessionMinutes,
    maxDailyStudyMinutes: pref.maxDailyStudyMinutes,
    breakMinutes: pref.breakMinutes,
  };
}

export async function getScheduleSnapshotForWorkspace(
  db: PgDatabase,
  ctx: ScheduleActorContext
): Promise<ScheduleSnapshotDTO> {
  const [pref, allFixed, allGoals, allTasks, allSessions] = await Promise.all([
    getOrCreatePreferencesForWorkspace(db, ctx.workspaceId, ctx.userId),
    listFixedBlocksByWorkspace(db, ctx.workspaceId),
    listGoalsByWorkspace(db, ctx.workspaceId),
    listTasksByWorkspace(db, ctx.workspaceId),
    listSessionsByWorkspace(db, ctx.workspaceId),
  ]);

  const taskMap = new Map(allTasks.map((t) => [t.id, t]));
  const goalMap = new Map(allGoals.map((g) => [g.id, g]));

  return {
    preferences: toPreferencesDTO(pref, ctx.timezone),
    fixedBlocks: allFixed.map((b) => ({
      id: b.id,
      title: b.title,
      category: b.category,
      isRecurring: b.isRecurring,
      dayOfWeek: b.dayOfWeek,
      specificDate: b.specificDate,
      startTime: b.startTime,
      endTime: b.endTime,
      source: b.source,
    })),
    goals: allGoals.map((g) => ({
      id: g.id,
      title: g.title,
      description: g.description,
      deadlineAt: g.deadlineAt.getTime(),
      priority: g.priority,
      color: g.color,
      status: g.status,
    })),
    tasks: allTasks.map((t) => ({
      id: t.id,
      goalId: t.goalId,
      title: t.title,
      description: t.description,
      estimatedMinutes: t.estimatedMinutes,
      orderIndex: t.orderIndex,
      difficulty: t.difficulty,
      status: t.status,
    })),
    sessions: allSessions.map((s) => {
      const task = taskMap.get(s.taskId);
      const goal = goalMap.get(s.goalId);
      return {
        id: s.id,
        taskId: s.taskId,
        goalId: s.goalId,
        startAt: s.startAt.getTime(),
        endAt: s.endAt.getTime(),
        status: s.status,
        aiMotivationNote: s.aiMotivationNote,
        rescheduleCount: s.rescheduleCount,
        taskTitle: task?.title ?? "Phiên tự học",
        goalTitle: goal?.title ?? "Mục tiêu",
        goalColor: goal?.color ?? "#2563eb",
        priority: goal?.priority ?? "medium",
      };
    }),
  };
}

export async function executeRescheduleForWorkspace(
  db: PgDatabase,
  ctx: ScheduleActorContext,
  mode: RescheduleMode,
  nowMs: number = Date.now()
) {
  const [pref, allFixed, allGoals, allTasks, allSessions] = await Promise.all([
    getOrCreatePreferencesForWorkspace(db, ctx.workspaceId, ctx.userId),
    listFixedBlocksByWorkspace(db, ctx.workspaceId),
    listGoalsByWorkspace(db, ctx.workspaceId),
    listTasksByWorkspace(db, ctx.workspaceId),
    listSessionsByWorkspace(db, ctx.workspaceId),
  ]);

  const goalMap = new Map(allGoals.map((g) => [g.id, g]));
  const taskMap = new Map(allTasks.map((t) => [t.id, t]));

  const rescheduleResult = computeReschedulePlan({
    nowMs,
    mode,
    preferences: toPgSchedulerPreferences(pref, ctx.timezone),
    fixedBlocks: allFixed,
    allSessions: allSessions.map((s) => ({
      id: s.id,
      taskId: s.taskId,
      goalId: s.goalId,
      taskTitle: taskMap.get(s.taskId)?.title,
      startAt: s.startAt.getTime(),
      endAt: s.endAt.getTime(),
      status: s.status,
    })),
    tasks: allTasks.map((t) => {
      const g = goalMap.get(t.goalId);
      return {
        id: t.id,
        goalId: t.goalId,
        title: t.title,
        orderIndex: t.orderIndex,
        priority: g?.priority ?? "medium",
        difficulty: t.difficulty,
        deadlineAt: g?.deadlineAt.getTime() ?? nowMs + 7 * 86_400_000,
      };
    }),
  });

  if (!rescheduleResult.invariantCheck.valid) {
    throw new Error(
      `Reschedule invariant failed: ${rescheduleResult.invariantCheck.violations
        .map((v) => v.message)
        .join("; ")}`
    );
  }

  const cancelledSet = new Set(rescheduleResult.cancelledSessionIds);
  const prevCountByTask = new Map<string, number>();
  for (const s of allSessions) {
    if (cancelledSet.has(s.id)) {
      prevCountByTask.set(
        s.taskId,
        Math.max(prevCountByTask.get(s.taskId) ?? 0, s.rescheduleCount)
      );
    }
  }

  const overloadedGoalIds = Array.from(
    new Set(rescheduleResult.overload.affectedTasks.map((t) => t.goalId))
  );

  // Atomic Postgres transaction: mark old sessions `rescheduled` BEFORE inserting
  // new `scheduled` sessions so `study_sessions_no_overlap_excl` never false-triggers.
  await db.transaction(async (tx) => {
    await markSessionsRescheduledInWorkspace(
      tx,
      ctx.workspaceId,
      rescheduleResult.cancelledSessionIds
    );

    await createSessionsBatchInWorkspace(
      tx,
      ctx.workspaceId,
      ctx.userId,
      rescheduleResult.newSessions.map((ns) => ({
        taskId: ns.taskId,
        goalId: ns.goalId,
        startAt: new Date(ns.startAt),
        endAt: new Date(ns.endAt),
        status: "scheduled" as const,
        aiMotivationNote: `Phiên đã được tự động dời sang khung giờ trống mới (${ns.durationMinutes} phút) — cố lên nhé!`,
        remindedAt: null,
        rescheduleCount: (prevCountByTask.get(ns.taskId) ?? 0) + 1,
      }))
    );

    await markGoalsAtRiskInWorkspace(tx, ctx.workspaceId, overloadedGoalIds);
  });

  return {
    mode,
    cancelledCount: rescheduleResult.cancelledSessionIds.length,
    createdCount: rescheduleResult.newSessions.length,
    invariantValid: rescheduleResult.invariantCheck.valid,
    overload: rescheduleResult.overload,
    changes: rescheduleResult.changes.map((c) => ({
      taskId: c.taskId,
      taskTitle: c.taskTitle,
      previousRanges: c.previousSlots.map((p) => formatVNRange(p.startAt, p.endAt)),
      newRanges: c.newSlots.map((n) => formatVNRange(n.startAt, n.endAt)),
    })),
  };
}

export type ReschedulePreset =
  | "tonight_off"
  | "today_off"
  | "missed_only"
  | "rebalance_all"
  | "custom_busy";

export interface RunPresetRescheduleInput {
  preset: ReschedulePreset;
  reason?: string;
  customBusy?: {
    title?: string;
    dateStr?: string;
    startTime: string;
    endTime: string;
  };
  logToChat: boolean;
}

export async function runPresetRescheduleForWorkspace(
  db: PgDatabase,
  ctx: ScheduleActorContext,
  input: RunPresetRescheduleInput,
  nowMs: number = Date.now()
) {
  const { preset, reason, customBusy, logToChat } = input;
  const vnNow = toVNDateParts(nowMs);
  const pref = await getOrCreatePreferencesForWorkspace(
    db,
    ctx.workspaceId,
    ctx.userId
  );

  let addedBusyBlock: {
    id: string;
    title: string;
    specificDate: string;
    startTime: string;
    endTime: string;
  } | null = null;

  let schedulerMode: RescheduleMode = "affected_only";

  if (preset === "tonight_off") {
    const nowMinutes = vnNow.hour * 60 + vnNow.minute;
    const startMin = Math.min(
      22 * 60 + 30,
      Math.max(18 * 60, Math.floor(nowMinutes / 5) * 5)
    );
    const sleepStartMin = parseHHMM(pref.sleepStart);
    const endMin = sleepStartMin > startMin ? sleepStartMin : 23 * 60;

    const created = await createFixedBlockInWorkspace(
      db,
      ctx.workspaceId,
      ctx.userId,
      {
        title: reason?.trim() || "Nghỉ / Bận đột xuất tối nay",
        category: "busy_once",
        isRecurring: false,
        dayOfWeek: null,
        specificDate: vnNow.dateStr,
        startTime: formatMinutesHHMM(startMin),
        endTime: formatMinutesHHMM(endMin),
        source: "chat",
      }
    );
    addedBusyBlock = {
      id: created.id,
      title: created.title,
      specificDate: created.specificDate ?? vnNow.dateStr,
      startTime: created.startTime,
      endTime: created.endTime,
    };
    schedulerMode = "affected_only";
  } else if (preset === "today_off") {
    const nowMinutes = vnNow.hour * 60 + vnNow.minute;
    const sleepStartMin = parseHHMM(pref.sleepStart);
    const startMin = Math.min(
      Math.max(6 * 60 + 30, Math.floor(nowMinutes / 5) * 5),
      Math.max(6 * 60 + 30, sleepStartMin - 30)
    );
    const endMin = sleepStartMin > startMin ? sleepStartMin : 23 * 60;

    const created = await createFixedBlockInWorkspace(
      db,
      ctx.workspaceId,
      ctx.userId,
      {
        title: reason?.trim() || "Bận đột xuất cả phần còn lại hôm nay",
        category: "busy_once",
        isRecurring: false,
        dayOfWeek: null,
        specificDate: vnNow.dateStr,
        startTime: formatMinutesHHMM(startMin),
        endTime: formatMinutesHHMM(endMin),
        source: "chat",
      }
    );
    addedBusyBlock = {
      id: created.id,
      title: created.title,
      specificDate: created.specificDate ?? vnNow.dateStr,
      startTime: created.startTime,
      endTime: created.endTime,
    };
    schedulerMode = "today_remaining";
  } else if (preset === "custom_busy" && customBusy) {
    const created = await createFixedBlockInWorkspace(
      db,
      ctx.workspaceId,
      ctx.userId,
      {
        title: customBusy.title?.trim() || reason?.trim() || "Lịch bận đột xuất",
        category: "busy_once",
        isRecurring: false,
        dayOfWeek: null,
        specificDate: customBusy.dateStr || vnNow.dateStr,
        startTime: customBusy.startTime,
        endTime: customBusy.endTime,
        source: "chat",
      }
    );
    addedBusyBlock = {
      id: created.id,
      title: created.title,
      specificDate: created.specificDate ?? vnNow.dateStr,
      startTime: created.startTime,
      endTime: created.endTime,
    };
    schedulerMode = "affected_only";
  } else if (preset === "missed_only") {
    schedulerMode = "missed_and_affected";
  } else if (preset === "rebalance_all") {
    schedulerMode = "all_unfinished";
  }

  const result = await executeRescheduleForWorkspace(
    db,
    ctx,
    schedulerMode,
    nowMs
  );

  let aiAdvice = null;
  let advisorModelId: string | null = null;
  if (result.overload.isOverloaded) {
    const advisorStartMs = Date.now();
    const aiRuntime = await resolveWorkspaceAiRuntime(db, {
      workspaceId: ctx.workspaceId,
      requestId: crypto.randomUUID(),
    }).catch(() => null);

    const advisor = await generateOverloadAdvice(result.overload, {
      sleepStart: pref.sleepStart,
      sleepEnd: pref.sleepEnd,
      reason,
      apiKey: aiRuntime?.apiKey,
      keySource: aiRuntime?.keySource,
    });
    aiAdvice = advisor.advice;
    advisorModelId = advisor.usedModelId;

    if (advisor.usedModelId && aiRuntime) {
      await recordAuxiliaryAiUsage(
        db,
        {
          workspaceId: ctx.workspaceId,
          userId: ctx.userId,
          requestId: aiRuntime.requestId,
        },
        {
          actionType: "other",
          modelId: advisor.usedModelId,
          keySource: aiRuntime.keySource,
          usage: advisor.usage,
          status: "success",
          latencyMs: Date.now() - advisorStartMs,
        }
      );
    }
  }

  if (logToChat) {
    const toolSummary: ToolResultDTO = {
      toolName: "rescheduleSchedule",
      ok: true,
      mutatedSchedule: result.cancelledCount > 0 || Boolean(addedBusyBlock),
      title: "Vỡ kế hoạch — Auto-Reschedule 1 chạm",
      summary:
        result.cancelledCount > 0
          ? `Đã dời ${result.cancelledCount} phiên sang ${result.createdCount} khung giờ trống mới · 0% trùng lịch`
          : addedBusyBlock
          ? `Đã khóa khung bận ${addedBusyBlock.startTime}–${addedBusyBlock.endTime} (${addedBusyBlock.specificDate}) · Không có phiên học nào bị ảnh hưởng`
          : "Lịch hiện tại đều ổn định, chưa có phiên nào cần dời lại.",
      data: {
        ...result,
        addedBusyBlock,
      },
    };

    const msgText =
      result.cancelledCount > 0
        ? `Mình đã hoàn tất **Auto-Reschedule 1 chạm**! Đã gom **${result.cancelledCount} phiên** bị ảnh hưởng và phân bổ lại vào **${result.createdCount} khung giờ trống mới** (0% trùng TKB & giờ ngủ).${
            result.overload.isOverloaded
              ? `\n\n⚠️ **Cảnh báo quá tải:** Hiện còn thiếu **${result.overload.shortfallMinutes} phút** trước deadline — xem gợi ý giải cứu trên banner màu cam nhé!`
              : " Toàn bộ vẫn kịp deadline!"
          }`
        : addedBusyBlock
        ? `Đã khóa lịch bận **${addedBusyBlock.title}** (${addedBusyBlock.startTime}–${addedBusyBlock.endTime}, ngày ${addedBusyBlock.specificDate}). Không có phiên học nào bị đụng giờ!`
        : "Mình đã rà soát toàn bộ lịch — hiện không có phiên học nào bị lỡ hay trùng giờ cần dời lại.";

    await insertChatMessageInWorkspace(db, ctx.workspaceId, ctx.userId, {
      role: "assistant",
      content: msgText,
      toolCalls: {
        usedModelId: advisorModelId ?? "deterministic-scheduler",
        toolResults: [toolSummary],
      },
    });
  }

  return {
    preset,
    addedBusyBlock,
    ...result,
    aiAdvice,
    advisorModelId,
  };
}

export interface SaveBulkTimetableInput {
  replaceExistingOcr: boolean;
  autoRescheduleConflicts: boolean;
  autoSyncSubjects: boolean;
  blocks: Array<{
    title: string;
    category: "class" | "work" | "personal";
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    room?: string | null;
    lecturer?: string | null;
    code?: string | null;
  }>;
}

export async function saveBulkTimetableForWorkspace(
  db: PgDatabase,
  ctx: ScheduleActorContext,
  input: SaveBulkTimetableInput,
  nowMs: number = Date.now()
) {
  const { createdRows, syncedSubjects } = await db.transaction(async (tx) => {
    const inserted = await replaceOcrFixedBlocksInWorkspace(
      tx,
      ctx.workspaceId,
      ctx.userId,
      input.blocks,
      input.replaceExistingOcr
    );

    const synced = { createdCount: 0, updatedCount: 0 };
    if (input.autoSyncSubjects) {
      for (const b of input.blocks) {
        if (b.category !== "class") continue;
        const res = await findOrCreateSubjectByNameInWorkspace(
          tx,
          ctx.workspaceId,
          ctx.userId,
          b.title,
          {
            room: b.room ?? null,
            lecturer: b.lecturer ?? null,
            code: b.code ?? null,
          }
        );
        if (res.createdNew) synced.createdCount++;
        else if (res.updatedExisting) synced.updatedCount++;
      }
    }

    return { createdRows: inserted, syncedSubjects: synced };
  });

  let rescheduleReport = null;
  if (input.autoRescheduleConflicts) {
    rescheduleReport = await executeRescheduleForWorkspace(
      db,
      ctx,
      "affected_only",
      nowMs
    );
  }

  return {
    insertedCount: createdRows.length,
    items: createdRows,
    syncedSubjects,
    rescheduleReport,
  };
}

export async function generateIcsForWorkspace(
  db: PgDatabase,
  ctx: ScheduleActorContext
): Promise<string> {
  const [pref, allGoals, allTasks, allSessions] = await Promise.all([
    getOrCreatePreferencesForWorkspace(db, ctx.workspaceId, ctx.userId),
    listGoalsByWorkspace(db, ctx.workspaceId),
    listTasksByWorkspace(db, ctx.workspaceId),
    listSessionsByWorkspace(db, ctx.workspaceId),
  ]);

  const taskMap = new Map(allTasks.map((t) => [t.id, t]));
  const goalMap = new Map(allGoals.map((g) => [g.id, g]));

  return generateStudyScheduleIcs(
    allSessions.map((s) => ({
      id: s.id,
      taskTitle: taskMap.get(s.taskId)?.title ?? "Phiên tự học",
      goalTitle: goalMap.get(s.goalId)?.title ?? "Mục tiêu StudyFlow AI",
      startAt: s.startAt.getTime(),
      endAt: s.endAt.getTime(),
      status: s.status,
      motivationNote: s.aiMotivationNote,
    })),
    pref.remindBeforeMinutes
  );
}
