import crypto from "node:crypto";
import { generateObject } from "ai";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, getOrCreatePreferences, toSchedulerPreferences } from "@/db";
import {
  fixedBlocks,
  goals,
  studySessions,
  subjectItems,
  subjects,
  tasks,
  type Subject,
} from "@/db/schema";
import {
  DAY_MS,
  addDaysVN,
  formatVNRange,
  fromVNDateTime,
  planTasksDeterministically,
  simulateExternalEventImpact,
  toVNDateParts,
  type OverloadReport,
  type WhatIfSimulationResult,
} from "@/lib/scheduler";
import { saveSubjectImageFile } from "@/lib/storage/uploads";
import { isApiKeyConfigured, withModelFallback } from "./provider";

export type SubjectItemCategory =
  | "bonus_point"
  | "board_note"
  | "homework"
  | "exam_score"
  | "resource";

const SUBJECT_PALETTE = [
  "#7c3aed", // Violet
  "#2563eb", // Blue
  "#059669", // Emerald
  "#d97706", // Amber
  "#e11d48", // Rose
  "#0891b2", // Cyan
  "#4f46e5", // Indigo
];

const DAY_NAMES_VN = [
  "Chủ Nhật",
  "Thứ Hai",
  "Thứ Ba",
  "Thứ Tư",
  "Thứ Năm",
  "Thứ Sáu",
  "Thứ Bảy",
];

export const subjectImageAnalysisSchema = z.object({
  matchedSubjectName: z
    .string()
    .min(1)
    .max(100)
    .describe(
      "Tên môn học phù hợp nhất (ưu tiên khớp đúng tên trong danh sách môn hiện có của sinh viên; nếu là môn mới hoàn toàn thì đặt tên tiếng Việt gọn gàng)"
    ),
  category: z
    .enum(["bonus_point", "board_note", "homework", "exam_score", "resource"])
    .describe(
      "bonus_point: điểm cộng / chụp bài làm trên bảng lấy điểm; board_note: ảnh chụp bảng công thức / slide bài giảng; homework: đề bài tập / bài về nhà / thông báo nộp bài; exam_score: bài kiểm tra / bảng điểm; resource: tài liệu / đề cương / lịch thi / ghi chú khác"
    ),
  title: z
    .string()
    .min(2)
    .max(120)
    .describe("Tiêu đề ngắn gọn, dễ tìm lại khi giảng viên yêu cầu xem"),
  aiSummary: z
    .string()
    .max(500)
    .describe(
      "Tóm tắt nội dung chính nhìn thấy trong ảnh (bài toán, công thức, đề bài tập, hạn nộp, lịch thi, điểm số hoặc xác nhận của thầy/cô)"
    ),
  scoreValue: z
    .string()
    .max(30)
    .nullable()
    .optional()
    .describe(
      "Điểm số hoặc điểm cộng thấy trong ảnh / lời nhắn (VD: '+1', '+0.5', '9.5/10'), nếu không có thì null"
    ),
  tags: z
    .array(z.string().max(40))
    .max(6)
    .describe("3-6 từ khóa ngắn tiếng Việt giúp tìm nhanh ảnh này"),
  actionableDeadline: z
    .object({
      shouldAutoSchedule: z
        .boolean()
        .describe(
          "CHỈ đặt true nếu ảnh hoặc lời nhắn là ĐỀ BÀI TẬP CẦN LÀM, THÔNG BÁO ZALO CÓ HẠN NỘP / LỊCH THI SẮP TỚI, hoặc sinh viên yêu cầu xếp lịch. Đặt FALSE đối với ảnh điểm cộng đã làm xong, bài kiểm tra đã chấm điểm, hoặc ảnh bảng lý thuyết bình thường!"
        ),
      goalTitle: z
        .string()
        .max(120)
        .optional()
        .describe("Tên mục tiêu ngắn gọn để xếp lên lịch (VD: Làm bài tập chương 4 Toán rời rạc)"),
      deadlineDate: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .nullable()
        .optional()
        .describe("Ngày hạn nộp hoặc ngày thi YYYY-MM-DD (tính từ hôm nay)"),
      deadlineTime: z
        .string()
        .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
        .nullable()
        .optional()
        .describe("Giờ hạn chót HH:mm (mặc định 22:00 nếu không ghi rõ)"),
      priority: z.enum(["high", "medium", "low"]).default("high"),
      estimatedTasks: z
        .array(
          z.object({
            title: z.string().min(2).max(120),
            estimatedMinutes: z.number().int().min(30).max(240),
            difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
          })
        )
        .max(5)
        .optional()
        .describe("1-4 đầu việc nhỏ cần làm trước hạn chót"),
    })
    .nullable()
    .optional(),
  campusEvent: z
    .object({
      isCampusEventPoster: z
        .boolean()
        .describe(
          "Đặt true nếu ảnh là POSTER SỰ KIỆN / HỘI THẢO / WORKSHOP / HOẠT ĐỘNG CLB / TÌNH NGUYỆN / CUỘC THI của trường hoặc khoa có thời gian tổ chức cụ thể."
        ),
      eventTitle: z.string().max(120).optional(),
      dateStr: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .nullable()
        .optional()
        .describe("Ngày diễn ra sự kiện YYYY-MM-DD"),
      startTime: z
        .string()
        .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
        .nullable()
        .optional(),
      endTime: z
        .string()
        .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
        .nullable()
        .optional(),
      location: z
        .string()
        .max(100)
        .nullable()
        .optional()
        .describe("Địa điểm / Hội trường trên poster (VD: Hội trường A301)"),
      drlPoints: z
        .string()
        .max(30)
        .nullable()
        .optional()
        .describe("Điểm rèn luyện nếu ghi trên poster (VD: +5 ĐRL)"),
      isAskingToSimulateOnly: z
        .boolean()
        .default(false)
        .describe(
          "Đặt true nếu sinh viên đang hỏi 'đi có kịp không / có nên đi không'; đặt false nếu sinh viên muốn lưu lịch tham gia luôn."
        ),
    })
    .nullable()
    .optional(),
});

export interface AutoScheduledPhotoPlan {
  goalId: string;
  goalTitle: string;
  goalColor: string;
  deadline: string;
  tasksCount: number;
  sessionsCreated: number;
  totalMinutesScheduled: number;
  daysUsed: number;
  invariantValid: boolean;
  overload: OverloadReport;
  previewSlots: Array<{
    taskTitle: string;
    range: string;
    durationMinutes: number;
  }>;
}

export function normalizeVietnameseText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function pickSubjectColor(): string {
  const count = db.select().from(subjects).all().length;
  return SUBJECT_PALETTE[count % SUBJECT_PALETTE.length];
}

/**
 * Tìm môn học hiện có theo tên (hỗ trợ không dấu, VD "môn toán" -> "Toán rời rạc"),
 * hoặc tự tạo môn mới nếu chưa tồn tại.
 */
export function findOrCreateSubjectByName(rawName: string): {
  subject: Subject;
  createdNew: boolean;
} {
  const cleanedName = rawName.replace(/^(môn|mon)\s+/i, "").trim();
  const targetNorm = normalizeVietnameseText(cleanedName);
  const allSubjects = db
    .select()
    .from(subjects)
    .orderBy(asc(subjects.createdAt))
    .all();

  const exact = allSubjects.find(
    (s) => normalizeVietnameseText(s.name) === targetNorm
  );
  if (exact) return { subject: exact, createdNew: false };

  if (targetNorm.length >= 2) {
    const partialMatches = allSubjects.filter((s) => {
      const sNorm = normalizeVietnameseText(s.name);
      return sNorm.includes(targetNorm) || targetNorm.includes(sNorm);
    });
    if (partialMatches.length === 1) {
      return { subject: partialMatches[0], createdNew: false };
    }
  }

  const finalName = cleanedName || "Môn học chung";
  const newSubject: Subject = {
    id: crypto.randomUUID(),
    name: finalName,
    code: null,
    lecturer: null,
    room: null,
    credits: 3,
    semester: "HK1 2026-2027",
    status: "active",
    finalScore10: null,
    categoryGroup: "major",
    color: pickSubjectColor(),
    notes: null,
    createdAt: new Date(),
  };

  db.insert(subjects).values(newSubject).run();
  return { subject: newSubject, createdNew: true };
}

function inferCategoryFromText(text: string): SubjectItemCategory {
  const norm = normalizeVietnameseText(text);
  if (
    norm.includes("diem cong") ||
    norm.includes("len bang") ||
    norm.includes("cong diem") ||
    norm.includes("bonus")
  ) {
    return "bonus_point";
  }
  if (
    norm.includes("kiem tra") ||
    norm.includes("diem thi") ||
    norm.includes("giua ky")
  ) {
    return "exam_score";
  }
  if (
    norm.includes("bai tap") ||
    norm.includes("de bai") ||
    norm.includes("deadline") ||
    norm.includes("nop bai")
  ) {
    return "homework";
  }
  if (
    norm.includes("tai lieu") ||
    norm.includes("de cuong") ||
    norm.includes("link")
  ) {
    return "resource";
  }
  return "board_note";
}

export async function analyzeAndSaveSubjectImage(params: {
  file: File;
  userInstruction: string;
  explicitSubjectId?: string | null;
  explicitCategory?: SubjectItemCategory | null;
  explicitTitle?: string | null;
  explicitScoreValue?: string | null;
  autoScheduleIfDetected?: boolean;
}) {
  const nowMs = Date.now();
  const vnNow = toVNDateParts(nowMs);
  const saved = await saveSubjectImageFile(params.file);
  const allSubjects = db
    .select()
    .from(subjects)
    .orderBy(asc(subjects.name))
    .all();

  const explicitSubject = params.explicitSubjectId
    ? allSubjects.find((s) => s.id === params.explicitSubjectId) ?? null
    : null;

  let analysis: z.infer<typeof subjectImageAnalysisSchema> = {
    matchedSubjectName: explicitSubject?.name || "Môn học chung",
    category:
      params.explicitCategory || inferCategoryFromText(params.userInstruction),
    title:
      params.explicitTitle?.trim() ||
      params.userInstruction.trim().slice(0, 90) ||
      "Ảnh minh chứng học tập",
    aiSummary:
      params.userInstruction.trim() ||
      "Đã lưu ảnh gốc vào kho môn học để tra cứu nhanh.",
    scoreValue: params.explicitScoreValue?.trim() || null,
    tags: ["ảnh minh chứng"],
    actionableDeadline: null,
    campusEvent: null,
  };

  let usedModelId: string | null = null;

  if (isApiKeyConfigured()) {
    try {
      const subjectListStr =
        allSubjects.length > 0
          ? allSubjects.map((s) => `- ${s.name}`).join("\n")
          : "(Chưa có môn nào — hãy đặt tên môn tiếng Việt gọn gàng từ câu lệnh hoặc ảnh)";

      const { result, usedModelId: modelId } = await withModelFallback(
        ["primary", "fast", "vision", "fallback"],
        async (model, _id, _tier, abortSignal) =>
          generateObject({
            model,
            schema: subjectImageAnalysisSchema,
            maxRetries: 0,
            abortSignal,
            temperature: 0.15,
            messages: [
              {
                role: "user",
                content: [
                  {
                    type: "text",
                    text: `Bạn là trợ lý phân loại kho ảnh học tập & tự động phát hiện deadline cho sinh viên ĐH Lạc Hồng (LHU).
Thời gian hiện tại: **${DAY_NAMES_VN[vnNow.dayOfWeek]}, ngày ${vnNow.dateStr} lúc ${vnNow.timeStr}** (giờ Việt Nam).
Sinh viên vừa gửi ảnh kèm yêu cầu: "${params.userInstruction || "Lưu ảnh học tập này"}"
${explicitSubject ? `Sinh viên đã chọn sẵn môn: "${explicitSubject.name}".` : ""}

Danh sách môn học hiện có của sinh viên:
${subjectListStr}

Hãy quan sát kỹ ảnh (bảng viết, vở, ảnh chụp màn hình tin nhắn Zalo lớp, đề bài tập, thông báo lịch thi, bài kiểm tra, điểm cộng, slide...) và trả về JSON chuẩn xác:
1. Nếu sinh viên nhắc "môn toán" và danh sách có "Toán rời rạc" (hoặc môn toán tương ứng), ưu tiên khớp đúng tên môn trong danh sách.
2. Nếu là chụp bài đã lên bảng lấy điểm cộng -> \`category = "bonus_point"\`, \`actionableDeadline.shouldAutoSchedule = false\`.
3. **QUAN TRỌNG (Tự động xếp lịch từ ảnh Đề bài / Zalo / Lịch thi):**
   - Nếu ảnh hoặc lời nhắn là **đề bài tập cần nộp**, **ảnh thông báo Zalo về bài tập/đồ án**, hoặc **thông báo lịch kiểm tra/thi sắp tới** (VD: "nộp thứ 5 tuần sau", "kiểm tra chương 4 ngày 03/12"): đặt \`actionableDeadline.shouldAutoSchedule = true\`, tính chính xác \`deadlineDate\` (YYYY-MM-DD từ hôm nay ${vnNow.dateStr}) và rã 1–4 đầu việc ngắn gọn trong \`estimatedTasks\`!
   - Ngược lại với ảnh điểm cộng đã làm xong, bảng điểm đã chấm, hoặc ảnh công thức lý thuyết không có bài tập -> đặt \`actionableDeadline.shouldAutoSchedule = false\`.
4. **QUAN TRỌNG (Bóc ảnh Poster Sự kiện trường / Hội thảo / CLB / Điểm rèn luyện — Chặng 7A):**
   - Nếu ảnh là **Poster hoặc Thông báo sự kiện ngoại khóa / Hội thảo / Workshop / CLB / Tình nguyện** có ngày giờ diễn ra: đặt \`campusEvent.isCampusEventPoster = true\`, trích \`eventTitle\`, \`dateStr\`, \`startTime\`, \`endTime\` (nếu poster chỉ ghi giờ bắt đầu thì ước lượng kết thúc +2 tiếng), \`location\`, \`drlPoints\` (VD: "+5 ĐRL"), và đặt \`matchedSubjectName = "Hoạt động & Điểm rèn luyện"\`, \`category = "resource"\`, \`actionableDeadline.shouldAutoSchedule = false\`.
   - Nếu lời nhắn của sinh viên mang tính hỏi thử (*"có nên đi không"*, *"đi có kịp deadline không"*) -> đặt \`campusEvent.isAskingToSimulateOnly = true\`.`,
                  },
                  {
                    type: "image",
                    image: saved.bytes,
                    mimeType: saved.mimeType,
                  },
                ],
              },
            ],
          }),
        { timeoutMs: 22_000 }
      );

      analysis = result.object;
      usedModelId = modelId;
    } catch (err) {
      console.warn(
        "[StudyFlow AI] Subject image Vision fallback to manual metadata:",
        err instanceof Error ? err.message : err
      );
    }
  }

  const target = explicitSubject
    ? { subject: explicitSubject, createdNew: false }
    : findOrCreateSubjectByName(analysis.matchedSubjectName);

  const finalCategory = params.explicitCategory || analysis.category;
  const finalTitle = params.explicitTitle?.trim() || analysis.title;
  const finalScore =
    params.explicitScoreValue?.trim() ||
    analysis.campusEvent?.drlPoints?.trim() ||
    analysis.scoreValue ||
    null;

  const now = new Date(nowMs);
  const itemRow = {
    id: crypto.randomUUID(),
    subjectId: target.subject.id,
    category: finalCategory,
    title: finalTitle,
    note: params.userInstruction.trim() || null,
    aiSummary: analysis.aiSummary,
    scoreValue: finalScore,
    tagsJson: JSON.stringify(analysis.tags ?? []),
    imagePath: saved.publicUrl,
    capturedAt: now,
    createdAt: now,
  };

  db.insert(subjectItems).values(itemRow).run();

  const freshSubject =
    db
      .select()
      .from(subjects)
      .where(eq(subjects.id, target.subject.id))
      .get() ?? target.subject;

  // ===========================================================================
  // CHẶNG 6B: Tự động chạy Deterministic Scheduler nếu ảnh là Đề bài / Lịch thi có hạn nộp!
  // ===========================================================================
  let autoScheduledPlan: AutoScheduledPhotoPlan | null = null;
  const dl = analysis.actionableDeadline;

  if (params.autoScheduleIfDetected && dl?.shouldAutoSchedule) {
    const defaultDate = addDaysVN(vnNow.dateStr, 4);
    const chosenDate = dl.deadlineDate || defaultDate;
    const chosenTime = dl.deadlineTime || "22:00";

    let deadlineAt = fromVNDateTime(chosenDate, chosenTime);
    if (deadlineAt <= nowMs + 60 * 60 * 1000) {
      // Nếu ngày đọc ra bị sát/quá khứ -> tự đẩy an toàn +3 ngày
      deadlineAt = fromVNDateTime(addDaysVN(vnNow.dateStr, 3), "22:00");
    }

    const goalId = crypto.randomUUID();
    const goalTitle =
      dl.goalTitle?.trim() || `${finalTitle} (${freshSubject.name})`;
    const goalColor = freshSubject.color || "#2563eb";
    const priority = dl.priority ?? "high";

    const rawSubtasks =
      dl.estimatedTasks && dl.estimatedTasks.length > 0
        ? dl.estimatedTasks
        : [
            {
              title: `Hoàn thành: ${finalTitle}`,
              estimatedMinutes: 90,
              difficulty: "medium" as const,
            },
          ];

    const taskRows = rawSubtasks.map((st, idx) => ({
      id: crypto.randomUUID(),
      goalId,
      title: st.title,
      description: `Tự động tạo từ ảnh lưu trong môn ${freshSubject.name}`,
      estimatedMinutes: st.estimatedMinutes,
      orderIndex: idx,
      difficulty: st.difficulty,
      status: "todo" as const,
      createdAt: now,
    }));

    const pref = await getOrCreatePreferences();
    const allFixed = db.select().from(fixedBlocks).all();
    const existingSessions = db
      .select()
      .from(studySessions)
      .where(eq(studySessions.status, "scheduled"))
      .all();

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
        goalTitle,
        title: t.title,
        remainingMinutes: t.estimatedMinutes,
        orderIndex: t.orderIndex,
        priority,
        difficulty: t.difficulty,
        deadlineAt,
      })),
    });

    if (plan.invariantCheck.valid) {
      db.transaction((tx) => {
        tx.insert(goals)
          .values({
            id: goalId,
            title: goalTitle,
            description: analysis.aiSummary,
            deadlineAt: new Date(deadlineAt),
            priority,
            color: goalColor,
            status: plan.overload.isOverloaded ? "at_risk" : "active",
            createdAt: now,
          })
          .run();

        tx.insert(tasks).values(taskRows).run();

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
                aiMotivationNote: `Tự động xếp từ ảnh đề bài môn ${freshSubject.name} — tập trung ${s.durationMinutes} phút cho "${s.taskTitle}"!`,
                remindedAt: null,
                rescheduleCount: 0,
                createdAt: now,
              }))
            )
            .run();
        }
      });

      const dlParts = toVNDateParts(deadlineAt);
      autoScheduledPlan = {
        goalId,
        goalTitle,
        goalColor,
        deadline: `${dlParts.dateStr} ${dlParts.timeStr}`,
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
    }
  }

  // ===========================================================================
  // CHẶNG 7A: Bóc ảnh Poster Sự kiện trường -> Mô phỏng What-If Dry-Run (không ghi bừa nếu hỏi thử)
  // ===========================================================================
  let posterEventSimulation: WhatIfSimulationResult | null = null;
  const ce = analysis.campusEvent;

  if (
    params.autoScheduleIfDetected &&
    ce?.isCampusEventPoster &&
    ce.dateStr &&
    ce.startTime &&
    ce.endTime
  ) {
    const pref = await getOrCreatePreferences();
    const allFixed = db.select().from(fixedBlocks).all();
    const allGoals = db.select().from(goals).all();
    const allTasks = db.select().from(tasks).all();
    const allSessions = db.select().from(studySessions).all();

    const goalMap = new Map(allGoals.map((g) => [g.id, g]));
    const taskMap = new Map(allTasks.map((t) => [t.id, t]));

    const eventTitle = ce.eventTitle?.trim() || finalTitle;
    const titleWithLoc = ce.location
      ? `${eventTitle} (${ce.location})`
      : eventTitle;

    posterEventSimulation = simulateExternalEventImpact({
      nowMs,
      event: {
        title: titleWithLoc,
        dateStr: ce.dateStr,
        startTime: ce.startTime,
        endTime: ce.endTime,
        location: ce.location ?? null,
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
          deadlineAt: g?.deadlineAt.getTime() ?? nowMs + 7 * DAY_MS,
        };
      }),
    });
  }

  return {
    subject: freshSubject,
    createdNewSubject: target.createdNew,
    usedModelId,
    autoScheduledPlan,
    posterEventSimulation,
    item: {
      ...itemRow,
      tags: analysis.tags ?? [],
      capturedAt: itemRow.capturedAt.getTime(),
      createdAt: itemRow.createdAt.getTime(),
    },
  };
}
