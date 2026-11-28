import crypto from "node:crypto";
import { tool } from "ai";
import { asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, getOrCreatePreferences, toSchedulerPreferences } from "@/db";
import { getOrCreateGraduationMilestones } from "@/db/graduation";
import { fixedBlocks, goals, studySessions, subjectItems, subjects, tasks } from "@/db/schema";
import {
  findOrCreateSubjectByName,
  normalizeVietnameseText,
} from "./subject-vault";
import { generateCramSheetForSubject } from "./cram-sheet";
import {
  computeGraduationReadiness,
  extractCommunityServicePointsFromItems,
} from "@/lib/graduation/readiness";
import { computeDrlSummary, isDrlSubjectName } from "@/lib/subjects/drl";
import { computeFourYearAcademicSummary } from "@/lib/subjects/gpa";
import { computeSubjectGradeSummary } from "@/lib/subjects/grades";
import {
  computeReschedulePlan,
  formatVNRange,
  fromVNDateTime,
  planTasksDeterministically,
  simulateExternalEventImpact,
  toVNDateParts,
  type RescheduleMode,
} from "@/lib/scheduler";
import {
  addFixedBusyBlockParamsSchema,
  createStudyPlanParamsSchema,
  rescheduleScheduleParamsSchema,
} from "./schemas";

const GOAL_PALETTE = [
  "#2563eb", // Blue
  "#7c3aed", // Violet
  "#059669", // Emerald
  "#d97706", // Amber
  "#e11d48", // Rose
  "#0891b2", // Cyan
];

function pickGoalColor(preferred?: string): string {
  if (preferred && /^#[0-9a-fA-F]{6}$/.test(preferred)) return preferred;
  const count = db.select().from(goals).all().length;
  return GOAL_PALETTE[count % GOAL_PALETTE.length];
}

/**
 * Hàm thực thi Auto-Reschedule và ghi nguyên tử vào SQLite.
 * Dùng chung cho cả AI Chat Tool (Phase 2) lẫn nút 1-chạm Auto-Reschedule (Phase 3).
 */
export async function executeRescheduleAndPersist(
  mode: RescheduleMode,
  nowMs: number = Date.now()
) {
  const pref = await getOrCreatePreferences();
  const allFixed = db.select().from(fixedBlocks).all();
  const allGoals = db.select().from(goals).all();
  const allTasks = db.select().from(tasks).all();
  const allSessions = db.select().from(studySessions).all();

  const goalMap = new Map(allGoals.map((g) => [g.id, g]));
  const taskMap = new Map(allTasks.map((t) => [t.id, t]));

  const rescheduleResult = computeReschedulePlan({
    nowMs,
    mode,
    preferences: toSchedulerPreferences(pref),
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
        deadlineAt: g?.deadlineAt.getTime() ?? nowMs + 7 * 86400000,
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

  // Đếm rescheduleCount cũ để tăng lên cho các phiên dời lịch
  const prevCountByTask = new Map<string, number>();
  for (const s of allSessions) {
    if (rescheduleResult.cancelledSessionIds.includes(s.id)) {
      prevCountByTask.set(
        s.taskId,
        Math.max(prevCountByTask.get(s.taskId) ?? 0, s.rescheduleCount)
      );
    }
  }

  db.transaction((tx) => {
    if (rescheduleResult.cancelledSessionIds.length > 0) {
      tx.update(studySessions)
        .set({ status: "rescheduled" })
        .where(inArray(studySessions.id, rescheduleResult.cancelledSessionIds))
        .run();
    }

    if (rescheduleResult.newSessions.length > 0) {
      tx.insert(studySessions)
        .values(
          rescheduleResult.newSessions.map((ns) => ({
            id: crypto.randomUUID(),
            taskId: ns.taskId,
            goalId: ns.goalId,
            startAt: new Date(ns.startAt),
            endAt: new Date(ns.endAt),
            status: "scheduled" as const,
            aiMotivationNote: `Phiên đã được tự động dời sang khung giờ trống mới (${ns.durationMinutes} phút) — cố lên nhé!`,
            remindedAt: null,
            rescheduleCount: (prevCountByTask.get(ns.taskId) ?? 0) + 1,
            createdAt: new Date(nowMs),
          }))
        )
        .run();
    }

    // Đánh dấu goal bị overload là at_risk
    const overloadedGoalIds = new Set(
      rescheduleResult.overload.affectedTasks.map((t) => t.goalId)
    );
    for (const gid of overloadedGoalIds) {
      tx.update(goals)
        .set({ status: "at_risk" })
        .where(eq(goals.id, gid))
        .run();
    }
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

export interface ToolExecutionSummary {
  toolName: string;
  ok: boolean;
  mutatedSchedule: boolean;
  title: string;
  summary: string;
  data: Record<string, unknown>;
}

/**
 * Khởi tạo bộ AI Tools cho StudyFlow Agent.
 * Mọi tool đều chạy qua Deterministic Scheduler Engine trước khi ghi SQLite.
 */
export function buildStudyFlowTools(
  nowMs: number,
  collectedResults: ToolExecutionSummary[]
) {
  return {
    createStudyPlan: tool({
      description:
        "Tạo mục tiêu học tập mới từ danh sách đầu việc đã rã theo Backward Planning, sau đó gọi Deterministic Scheduler tự xếp khung giờ trống 0% trùng lịch và lưu vào SQLite.",
      parameters: createStudyPlanParamsSchema,
      execute: async (params) => {
        const pref = await getOrCreatePreferences();
        const allFixed = db.select().from(fixedBlocks).all();
        const existingSessions = db
          .select()
          .from(studySessions)
          .where(eq(studySessions.status, "scheduled"))
          .all();

        const deadlineAt = fromVNDateTime(
          params.deadlineDate,
          params.deadlineTime || "22:00"
        );
        if (deadlineAt <= nowMs) {
          const errPayload = {
            ok: false,
            error: `Mốc hạn chót ${params.deadlineDate} ${params.deadlineTime} đang ở trong quá khứ so với hiện tại.`,
          };
          collectedResults.push({
            toolName: "createStudyPlan",
            ok: false,
            mutatedSchedule: false,
            title: "Deadline không hợp lệ",
            summary: errPayload.error,
            data: errPayload,
          });
          return errPayload;
        }

        const goalId = crypto.randomUUID();
        const goalColor = pickGoalColor(params.color);
        const sortedSubtasks = [...params.subtasks].sort(
          (a, b) => a.orderIndex - b.orderIndex
        );

        const taskRows = sortedSubtasks.map((st, idx) => ({
          id: crypto.randomUUID(),
          goalId,
          title: st.title,
          description: st.description ?? null,
          estimatedMinutes: st.estimatedMinutes,
          orderIndex: idx,
          difficulty: st.difficulty,
          status: "todo" as const,
          motivationTip: st.motivationTip ?? null,
          createdAt: new Date(nowMs),
        }));

        // GỌI LÕI THUẬT TOÁN TẤT ĐỊNH (0% ẢO GIÁC, 0% TRÙNG LỊCH)
        const plan = planTasksDeterministically({
          nowMs,
          preferences: toSchedulerPreferences(pref),
          fixedBlocks: allFixed,
          existingSessions: existingSessions.map((s) => ({
            id: s.id,
            taskId: s.taskId,
            goalId: s.goalId,
            startAt: s.startAt.getTime(),
            endAt: s.endAt.getTime(),
            status: s.status,
          })),
          tasks: taskRows.map((t) => ({
            id: t.id,
            goalId: t.goalId,
            goalTitle: params.goalTitle,
            title: t.title,
            remainingMinutes: t.estimatedMinutes,
            orderIndex: t.orderIndex,
            priority: params.priority,
            difficulty: t.difficulty,
            deadlineAt,
          })),
        });

        if (!plan.invariantCheck.valid) {
          throw new Error(
            `Invariant violated: ${plan.invariantCheck.violations
              .map((v) => v.message)
              .join("; ")}`
          );
        }

        const tipByTaskId = new Map<string, string | null>(
          taskRows.map((t) => [t.id, t.motivationTip])
        );

        db.transaction((tx) => {
          tx.insert(goals)
            .values({
              id: goalId,
              title: params.goalTitle,
              description: params.goalDescription ?? null,
              deadlineAt: new Date(deadlineAt),
              priority: params.priority,
              color: goalColor,
              status: plan.overload.isOverloaded ? "at_risk" : "active",
              createdAt: new Date(nowMs),
            })
            .run();

          tx.insert(tasks)
            .values(
              taskRows.map((t) => ({
                id: t.id,
                goalId: t.goalId,
                title: t.title,
                description: t.description,
                estimatedMinutes: t.estimatedMinutes,
                orderIndex: t.orderIndex,
                difficulty: t.difficulty,
                status: t.status,
                createdAt: t.createdAt,
              }))
            )
            .run();

          if (plan.sessions.length > 0) {
            tx.insert(studySessions)
              .values(
                plan.sessions.map((s) => ({
                  id: crypto.randomUUID(),
                  taskId: s.taskId,
                  goalId: s.goalId,
                  startAt: new Date(s.startAt),
                  endAt: new Date(s.endAt),
                  status: "scheduled" as const,
                  aiMotivationNote:
                    tipByTaskId.get(s.taskId) ||
                    `Tập trung ${s.durationMinutes} phút cho "${s.taskTitle}" để giữ đúng tiến độ!`,
                  remindedAt: null,
                  rescheduleCount: 0,
                  createdAt: new Date(nowMs),
                }))
              )
              .run();
          }
        });

        const payload = {
          ok: true,
          goalId,
          goalTitle: params.goalTitle,
          goalColor,
          deadline: `${params.deadlineDate} ${params.deadlineTime}`,
          tasksCount: taskRows.length,
          sessionsCreated: plan.sessions.length,
          totalMinutesScheduled: plan.stats.totalMinutesScheduled,
          daysUsed: plan.stats.daysUsed,
          invariantValid: plan.invariantCheck.valid,
          overload: plan.overload,
          previewSlots: plan.sessions.slice(0, 6).map((s) => ({
            taskTitle: s.taskTitle,
            range: formatVNRange(s.startAt, s.endAt),
            durationMinutes: s.durationMinutes,
          })),
        };

        collectedResults.push({
          toolName: "createStudyPlan",
          ok: true,
          mutatedSchedule: true,
          title: `Đã lập kế hoạch: ${params.goalTitle}`,
          summary: `${taskRows.length} đầu việc → ${plan.sessions.length} phiên học (${Math.round(plan.stats.totalMinutesScheduled / 60 * 10) / 10}h) trên ${plan.stats.daysUsed} ngày · 0% trùng lịch`,
          data: payload,
        });

        return payload;
      },
    }),

    addFixedBusyBlock: tool({
      description:
        "Thêm một khung giờ bận cố định (lặp hàng tuần) hoặc bận đột xuất 1 ngày cụ thể (busy_once), và tự động xếp lại các phiên học bị trùng nếu có.",
      parameters: addFixedBusyBlockParamsSchema,
      execute: async (params) => {
        const blockId = crypto.randomUUID();
        const block = {
          id: blockId,
          title: params.title,
          category: params.category,
          isRecurring: params.isRecurring,
          dayOfWeek: params.isRecurring ? params.dayOfWeek ?? 1 : null,
          specificDate: params.isRecurring ? null : params.specificDate ?? toVNDateParts(nowMs).dateStr,
          startTime: params.startTime,
          endTime: params.endTime,
          source: "chat" as const,
          createdAt: new Date(nowMs),
        };

        db.insert(fixedBlocks).values(block).run();

        let rescheduleSummary = null;
        if (params.autoRescheduleConflicts) {
          rescheduleSummary = await executeRescheduleAndPersist(
            "affected_only",
            nowMs
          );
        }

        const payload = {
          ok: true,
          fixedBlock: block,
          autoRescheduled: rescheduleSummary,
        };

        const whenLabel = block.isRecurring
          ? `Thứ ${block.dayOfWeek === 0 ? "CN" : (block.dayOfWeek ?? 1) + 1} (${block.startTime}-${block.endTime})`
          : `Ngày ${block.specificDate} (${block.startTime}-${block.endTime})`;

        collectedResults.push({
          toolName: "addFixedBusyBlock",
          ok: true,
          mutatedSchedule: true,
          title: `Đã ghi nhận lịch bận: ${block.title}`,
          summary:
            rescheduleSummary && rescheduleSummary.cancelledCount > 0
              ? `${whenLabel} · Đã tự động dời ${rescheduleSummary.cancelledCount} phiên bị trùng sang giờ trống mới`
              : `${whenLabel} · Không có phiên học nào bị ảnh hưởng`,
          data: payload,
        });

        return payload;
      },
    }),

    rescheduleSchedule: tool({
      description:
        "Tự động xếp lại lịch học (Auto-Reschedule) khi sinh viên bị vỡ kế hoạch, mệt, hoặc lỡ phiên học. Trả về thay đổi trước/sau và cảnh báo quá tải nếu có.",
      parameters: rescheduleScheduleParamsSchema,
      execute: async (params) => {
        const result = await executeRescheduleAndPersist(params.mode, nowMs);

        collectedResults.push({
          toolName: "rescheduleSchedule",
          ok: true,
          mutatedSchedule: result.cancelledCount > 0,
          title: "Auto-Reschedule — Đã sắp xếp lại lịch",
          summary:
            result.cancelledCount > 0
              ? `Đã dời ${result.cancelledCount} phiên sang ${result.createdCount} khung giờ trống mới · 0% trùng lịch`
              : "Hiện không có phiên học nào cần dời lại.",
          data: result,
        });

        return { ok: true, ...result };
      },
    }),

    getScheduleOverview: tool({
      description:
        "Đọc tổng quan lịch học hiện tại từ SQLite (mục tiêu đang chạy, các phiên học sắp tới, lịch cố định) để trả lời chính xác câu hỏi của sinh viên.",
      parameters: z.object({
        limitSessions: z.number().int().min(1).max(30).default(12),
      }),
      execute: async ({ limitSessions }) => {
        const allGoals = db
          .select()
          .from(goals)
          .orderBy(asc(goals.deadlineAt))
          .all();
        const allTasks = db.select().from(tasks).all();
        const allSessions = db
          .select()
          .from(studySessions)
          .where(eq(studySessions.status, "scheduled"))
          .orderBy(asc(studySessions.startAt))
          .all();

        const taskMap = new Map(allTasks.map((t) => [t.id, t]));
        const upcoming = allSessions
          .filter((s) => s.endAt.getTime() >= nowMs)
          .slice(0, limitSessions)
          .map((s) => ({
            taskTitle: taskMap.get(s.taskId)?.title ?? "Phiên học",
            range: formatVNRange(s.startAt.getTime(), s.endAt.getTime()),
            status: s.status,
          }));

        const payload = {
          ok: true,
          activeGoalsCount: allGoals.filter((g) => g.status !== "archived").length,
          upcomingSessionsCount: allSessions.filter((s) => s.endAt.getTime() >= nowMs)
            .length,
          upcomingSessions: upcoming,
        };

        collectedResults.push({
          toolName: "getScheduleOverview",
          ok: true,
          mutatedSchedule: false,
          title: "Đã tra cứu lịch học thực tế",
          summary: `${payload.activeGoalsCount} mục tiêu · ${payload.upcomingSessionsCount} phiên sắp tới`,
          data: payload,
        });

        return payload;
      },
    }),

    saveSubjectNote: tool({
      description:
        "Tạo môn học mới hoặc lưu nhanh điểm cộng, ghi chú bài giảng, bài tập, điểm kiểm tra hoặc tài liệu vào kho của một môn học.",
      parameters: z.object({
        subjectName: z.string().min(1).max(100).describe("Tên môn học (VD: Toán rời rạc, Nhập môn ngành)"),
        category: z
          .enum(["bonus_point", "board_note", "homework", "exam_score", "resource"])
          .default("resource"),
        title: z.string().min(1).max(120).optional().describe("Tiêu đề mục cần lưu (bỏ trống nếu chỉ muốn tạo môn học mới)"),
        note: z.string().max(400).optional(),
        scoreValue: z.string().max(30).optional().describe("Điểm cộng / điểm số nếu có (VD: +1, 9.5)"),
        lecturer: z.string().max(80).optional(),
      }),
      execute: async (params) => {
        const { subject, createdNew } = findOrCreateSubjectByName(params.subjectName);

        if (params.lecturer && !subject.lecturer) {
          db.update(subjects)
            .set({ lecturer: params.lecturer })
            .where(eq(subjects.id, subject.id))
            .run();
        }

        let createdItem = null;
        if (params.title) {
          const itemId = crypto.randomUUID();
          const nowDate = new Date(nowMs);
          createdItem = {
            id: itemId,
            subjectId: subject.id,
            category: params.category,
            title: params.title,
            note: params.note ?? null,
            aiSummary: params.note ?? params.title,
            scoreValue: params.scoreValue ?? null,
            tagsJson: JSON.stringify([params.category, subject.name]),
            imagePath: null,
            capturedAt: nowDate,
            createdAt: nowDate,
          };
          db.insert(subjectItems).values(createdItem).run();
        }

        const payload = {
          ok: true,
          subjectId: subject.id,
          subjectName: subject.name,
          subjectColor: subject.color,
          createdNewSubject: createdNew,
          item: createdItem
            ? {
                id: createdItem.id,
                title: createdItem.title,
                category: createdItem.category,
                scoreValue: createdItem.scoreValue,
              }
            : null,
        };

        collectedResults.push({
          toolName: "saveSubjectNote",
          ok: true,
          mutatedSchedule: false,
          title: createdItem
            ? `Đã lưu vào môn ${subject.name}`
            : `Đã thêm môn học: ${subject.name}`,
          summary: createdItem
            ? `${createdItem.title}${createdItem.scoreValue ? ` (${createdItem.scoreValue})` : ""}`
            : "Môn học đã sẵn sàng trong Kho môn học & ảnh minh chứng.",
          data: payload,
        });

        return payload;
      },
    }),

    searchSubjectVault: tool({
      description:
        "Tra cứu danh sách môn học, tổng điểm cộng, ảnh bảng và ghi chú đã lưu trong kho môn học theo tên môn hoặc từ khóa.",
      parameters: z.object({
        subjectQuery: z.string().max(100).optional().describe("Tên môn muốn lọc (VD: Toán)"),
        keyword: z.string().max(100).optional().describe("Từ khóa cần tìm trong tiêu đề/tóm tắt ảnh/tags"),
        category: z
          .enum(["bonus_point", "board_note", "homework", "exam_score", "resource"])
          .optional(),
      }),
      execute: async (params) => {
        const allSubjects = db.select().from(subjects).orderBy(asc(subjects.name)).all();
        const allItems = db.select().from(subjectItems).all();

        const subjMap = new Map(allSubjects.map((s) => [s.id, s]));
        const qSubj = params.subjectQuery
          ? normalizeVietnameseText(params.subjectQuery)
          : "";
        const qKey = params.keyword ? normalizeVietnameseText(params.keyword) : "";

        const matchedItems = allItems
          .filter((item) => {
            const subj = subjMap.get(item.subjectId);
            if (qSubj && (!subj || !normalizeVietnameseText(subj.name).includes(qSubj))) {
              return false;
            }
            if (params.category && item.category !== params.category) {
              return false;
            }
            if (qKey) {
              const haystack = normalizeVietnameseText(
                `${item.title} ${item.note ?? ""} ${item.aiSummary ?? ""} ${item.tagsJson}`
              );
              return haystack.includes(qKey);
            }
            return true;
          })
          .sort((a, b) => b.capturedAt.getTime() - a.capturedAt.getTime())
          .slice(0, 12);

        const payload = {
          ok: true,
          totalSubjects: allSubjects.length,
          subjects: allSubjects.map((s) => ({
            id: s.id,
            name: s.name,
            bonusCount: allItems.filter(
              (i) => i.subjectId === s.id && i.category === "bonus_point"
            ).length,
            totalItems: allItems.filter((i) => i.subjectId === s.id).length,
          })),
          matchedItems: matchedItems.map((i) => ({
            id: i.id,
            subjectName: subjMap.get(i.subjectId)?.name ?? "Môn học",
            category: i.category,
            title: i.title,
            scoreValue: i.scoreValue,
            aiSummary: i.aiSummary,
            hasImage: Boolean(i.imagePath),
            imagePath: i.imagePath,
            date: toVNDateParts(i.capturedAt.getTime()).dateStr,
          })),
        };

        collectedResults.push({
          toolName: "searchSubjectVault",
          ok: true,
          mutatedSchedule: false,
          title: "Đã tra cứu Kho môn học & Minh chứng",
          summary: `Tìm thấy ${matchedItems.length} mục phù hợp trên ${allSubjects.length} môn học`,
          data: payload,
        });

        return payload;
      },
    }),

    generateSubjectCramSheet: tool({
      description:
        "Tổng hợp Đề cương ôn thi cô đọng (AI Cram Sheet) từ toàn bộ ảnh bảng, bài tập và điểm cộng đã lưu của một môn học, đồng thời lưu luôn vào mục Tài liệu của môn đó.",
      parameters: z.object({
        subjectName: z
          .string()
          .min(1)
          .max(100)
          .describe("Tên môn học cần tổng hợp đề cương (VD: Toán rời rạc)"),
      }),
      execute: async ({ subjectName }) => {
        const res = await generateCramSheetForSubject({
          subjectName,
          saveToVault: true,
        });

        const payload = {
          ok: true,
          subjectId: res.subjectId,
          subjectName: res.subjectName,
          subjectColor: res.subjectColor,
          sourceItemCount: res.sourceItemCount,
          cramSheet: res.cramSheet,
        };

        collectedResults.push({
          toolName: "generateSubjectCramSheet",
          ok: true,
          mutatedSchedule: false,
          title: `Đề cương ôn thi: ${res.subjectName}`,
          summary: `Tổng hợp từ ${res.sourceItemCount} minh chứng · ${res.cramSheet.keyFormulas.length} công thức & ${res.cramSheet.coreTopics.length} chủ đề trọng tâm (đã lưu vào Kho môn)`,
          data: payload,
        });

        return payload;
      },
    }),

    calculateSubjectGradeProgress: tool({
      description:
        "Tính toán chính xác (100% tất định) tổng điểm cộng, điểm quá trình ước tính và số điểm thi cuối kỳ tối thiểu cần đạt để Qua môn (4.0), Khá (7.0) hoặc Giỏi (8.5) cho một môn học dựa trên kho minh chứng đã lưu.",
      parameters: z.object({
        subjectName: z
          .string()
          .min(1)
          .max(100)
          .describe("Tên môn học cần tính điểm (VD: Toán rời rạc)"),
        processWeightPercent: z
          .number()
          .int()
          .min(10)
          .max(70)
          .default(40)
          .describe("Tỷ trọng % điểm quá trình (mặc định 40% quá trình - 60% cuối kỳ)"),
      }),
      execute: async ({ subjectName, processWeightPercent }) => {
        const { subject } = findOrCreateSubjectByName(subjectName);
        const items = db
          .select()
          .from(subjectItems)
          .where(eq(subjectItems.subjectId, subject.id))
          .all();

        const grade = computeSubjectGradeSummary(
          items.map((i) => ({
            id: i.id,
            title: i.title,
            category: i.category,
            scoreValue: i.scoreValue,
          })),
          { processWeight: processWeightPercent / 100 }
        );

        const payload = {
          ok: true,
          subjectId: subject.id,
          subjectName: subject.name,
          subjectColor: subject.color,
          grade,
        };

        collectedResults.push({
          toolName: "calculateSubjectGradeProgress",
          ok: true,
          mutatedSchedule: false,
          title: `Tổng kết điểm: ${subject.name}`,
          summary: `Điểm cộng +${grade.bonusTotal} (${grade.bonusCount} lần) · QT ước tính ${grade.estimatedProcessScore}/10 (${Math.round(grade.processWeight * 100)}/${Math.round(grade.finalWeight * 100)})`,
          data: payload,
        });

        return payload;
      },
    }),

    simulateEventImpact: tool({
      description:
        "Chạy MÔ PHỎNG THỬ (What-If Dry-Run — KHÔNG sửa DB) khi sinh viên hỏi 'Có nên đi sự kiện / hội thảo / hoạt động CLB này không, có bị trễ deadline đồ án hay bài thi không?'. Trả về kết luận toán học chính xác từ Deterministic Scheduler.",
      parameters: z.object({
        eventTitle: z
          .string()
          .min(1)
          .max(120)
          .describe("Tên sự kiện / hội thảo / hoạt động trường"),
        dateStr: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .describe("Ngày diễn ra sự kiện YYYY-MM-DD (giờ Việt Nam)"),
        startTime: z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
          .describe("Giờ bắt đầu HH:mm"),
        endTime: z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
          .describe("Giờ kết thúc HH:mm"),
        location: z.string().max(100).optional().describe("Địa điểm / Hội trường nếu có"),
      }),
      execute: async (params) => {
        const pref = await getOrCreatePreferences();
        const allFixed = db.select().from(fixedBlocks).all();
        const allGoals = db.select().from(goals).all();
        const allTasks = db.select().from(tasks).all();
        const allSessions = db.select().from(studySessions).all();

        const goalMap = new Map(allGoals.map((g) => [g.id, g]));
        const taskMap = new Map(allTasks.map((t) => [t.id, t]));

        const sim = simulateExternalEventImpact({
          nowMs,
          event: {
            title: params.eventTitle,
            dateStr: params.dateStr,
            startTime: params.startTime,
            endTime: params.endTime,
            location: params.location ?? null,
          },
          preferences: toSchedulerPreferences(pref),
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
              deadlineAt: g?.deadlineAt.getTime() ?? nowMs + 7 * 86400000,
            };
          }),
        });

        collectedResults.push({
          toolName: "simulateEventImpact",
          ok: true,
          mutatedSchedule: false,
          title: `Mô phỏng What-If: ${params.eventTitle}`,
          summary: sim.verdictHeadline,
          data: sim as unknown as Record<string, unknown>,
        });

        return { ok: true, ...sim };
      },
    }),

    getDrlSummary: tool({
      description:
        "Tra cứu & tính toán chính xác Điểm Rèn Luyện (ĐRL) từ kho Hoạt động & Điểm rèn luyện bằng thuật toán tất định (nền mặc định 70đ + điểm các sự kiện đã lưu, xếp loại Khá/Tốt/Xuất sắc, cần thêm bao nhiêu điểm và cảnh báo sự kiện nào còn thiếu ảnh check-in minh chứng).",
      parameters: z.object({
        baseScore: z
          .number()
          .min(0)
          .max(100)
          .default(70)
          .describe("Điểm nền rèn luyện mặc định nếu không vi phạm (mặc định 70)"),
      }),
      execute: async ({ baseScore }) => {
        const allSubjects = db.select().from(subjects).all();
        const drlSubject =
          allSubjects.find((s) => isDrlSubjectName(s.name)) ?? null;
        const drlItems = drlSubject
          ? db
              .select()
              .from(subjectItems)
              .where(eq(subjectItems.subjectId, drlSubject.id))
              .all()
          : [];

        const drl = computeDrlSummary(
          drlItems.map((i) => ({
            id: i.id,
            title: i.title,
            category: i.category,
            scoreValue: i.scoreValue,
            aiSummary: i.aiSummary,
            note: i.note,
            imagePath: i.imagePath,
            capturedAt: i.capturedAt,
          })),
          { baseScore }
        );

        const payload = {
          ok: true,
          subjectId: drlSubject?.id ?? null,
          subjectName: drlSubject?.name ?? "Hoạt động & Điểm rèn luyện",
          subjectColor: drlSubject?.color ?? "#7c3aed",
          drl,
        };

        collectedResults.push({
          toolName: "getDrlSummary",
          ok: true,
          mutatedSchedule: false,
          title: `Tổng kết Điểm Rèn Luyện: ${drl.totalScore}/100 (${drl.rank})`,
          summary: `Nền ${drl.baseScore} + ${drl.earnedPoints}đ (${drl.activitiesCount} hoạt động)${
            drl.pointsToExcellent > 0
              ? ` · Cần thêm ${drl.pointsToExcellent}đ để đạt Xuất sắc`
              : " · Đã đạt mức Xuất sắc!"
          }`,
          data: payload,
        });

        return payload;
      },
    }),

    getFourYearAcademicProgress: tool({
      description:
        "Tra cứu & tính toán chính xác tiến độ 4 năm đại học từ SQLite: GPA tích lũy hệ 4.0 & hệ 10, tổng tín chỉ đã tích lũy/đang học so với mục tiêu tốt nghiệp (130 TC), xếp loại học lực và mức GPA cần đạt các kỳ sau để tốt nghiệp Giỏi (≥ 3.2) hoặc Xuất sắc (≥ 3.6).",
      parameters: z.object({
        targetGraduationCredits: z
          .number()
          .int()
          .min(60)
          .max(200)
          .default(130)
          .describe("Tổng số tín chỉ cần để tốt nghiệp (mặc định 130 TC chuẩn CNTT/Kỹ thuật LHU)"),
      }),
      execute: async ({ targetGraduationCredits }) => {
        const allSubjects = db.select().from(subjects).all();
        const academic = computeFourYearAcademicSummary(
          allSubjects.map((s) => ({
            id: s.id,
            name: s.name,
            credits: s.credits,
            semester: s.semester || "HK1 2026-2027",
            status: s.status || "active",
            finalScore10: s.finalScore10 ?? null,
            categoryGroup: s.categoryGroup || "major",
          })),
          { targetGraduationCredits }
        );

        const payload = { ok: true, academic };

        collectedResults.push({
          toolName: "getFourYearAcademicProgress",
          ok: true,
          mutatedSchedule: false,
          title:
            academic.cumulativeGpa4 !== null
              ? `Tiến độ 4 năm: GPA ${academic.cumulativeGpa4.toFixed(2)}/4.0 (${academic.standing})`
              : "Tiến độ 4 năm: Chưa chốt điểm tổng kết",
          summary: `Tích lũy ${academic.earnedCredits}/${academic.targetGraduationCredits} TC (${academic.inProgressCredits} TC đang học) · ${academic.bySemester.length} học kỳ`,
          data: payload,
        });

        return payload;
      },
    }),

    getGraduationReadiness: tool({
      description:
        "Kiểm tra toàn bộ Checklist Chuẩn đầu ra Tốt nghiệp 4 năm (Tín chỉ, GPA, ĐRL, Điểm Phục vụ Cộng đồng PVCĐ/CTXH, Ngoại ngữ TOEIC/IELTS, Tin học MOS/IC3, GDQP, GDTC, Thực tập, Đồ án tốt nghiệp) từ dữ liệu thật SQLite.",
      parameters: z.object({}),
      execute: async () => {
        const allSubjects = db.select().from(subjects).all();
        const drlSubject =
          allSubjects.find((s) => isDrlSubjectName(s.name)) ?? null;
        const drlItems = drlSubject
          ? db
              .select()
              .from(subjectItems)
              .where(eq(subjectItems.subjectId, drlSubject.id))
              .all()
          : [];

        const academic = computeFourYearAcademicSummary(
          allSubjects.map((s) => ({
            id: s.id,
            name: s.name,
            credits: s.credits,
            semester: s.semester || "HK1 2026-2027",
            status: s.status || "active",
            finalScore10: s.finalScore10 ?? null,
            categoryGroup: s.categoryGroup || "major",
          }))
        );
        const drl = computeDrlSummary(
          drlItems.map((i) => ({
            id: i.id,
            title: i.title,
            category: i.category,
            scoreValue: i.scoreValue,
            aiSummary: i.aiSummary,
            note: i.note,
            imagePath: i.imagePath,
            capturedAt: i.capturedAt,
          }))
        );
        const vaultCommunityPoints = extractCommunityServicePointsFromItems(
          drlItems.map((i) => ({
            title: i.title,
            scoreValue: i.scoreValue,
            aiSummary: i.aiSummary,
            note: i.note,
          }))
        );
        const milestones = getOrCreateGraduationMilestones().map((m) => ({
          id: m.id,
          key: m.key,
          title: m.title,
          category: m.category,
          status: m.status,
          currentValue: m.currentValue,
          targetValue: m.targetValue,
          unit: m.unit,
          targetYear: m.targetYear,
          deadlineDate: m.deadlineDate,
          notes: m.notes,
          updatedAt: m.updatedAt.getTime(),
        }));

        const readiness = computeGraduationReadiness({
          academic,
          drl,
          milestones,
          vaultCommunityPoints,
        });

        const payload = { ok: true, readiness };

        collectedResults.push({
          toolName: "getGraduationReadiness",
          ok: true,
          mutatedSchedule: false,
          title: `Chuẩn đầu ra 4 năm: ${readiness.overallPercent}% (${readiness.completedItems}/${readiness.totalItems} hạng mục)`,
          summary: `Điểm PVCĐ: ${readiness.communityService.currentPoints}/${readiness.communityService.targetPoints} · Tín chỉ: ${academic.earnedCredits}/${academic.targetGraduationCredits} TC · ĐRL: ${drl.totalScore}/100`,
          data: payload,
        });

        return payload;
      },
    }),
  };
}
