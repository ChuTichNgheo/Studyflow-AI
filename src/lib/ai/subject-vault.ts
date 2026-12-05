import crypto from "node:crypto";
import { generateObject } from "ai";
import { z } from "zod";
import { BRAND_CONFIG } from "@/config/brand";
import { inferLhuPvcdPreset } from "@/config/lhu-rules";
import type { PgDatabase } from "@/db/pg";
import { goals, tasks } from "@/db/pg/schema";
import { extractCommunityServicePointsFromItems } from "@/lib/graduation/readiness";
import { isDrlSubjectName } from "@/lib/subjects/drl";
import { ApiError, notFoundError } from "@/lib/http/errors";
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
import {
  rollbackUploadedWorkspaceMedia,
  uploadWorkspaceMedia,
} from "@/server/services/media.service";
import { normalizeVietnameseText } from "@/lib/subjects/normalize";
import { listFixedBlocksByWorkspace } from "@/server/repositories/fixed-blocks.repository";
import { listGoalsByWorkspace } from "@/server/repositories/goals.repository";
import { getOrCreatePreferencesForWorkspace } from "@/server/repositories/preferences.repository";
import {
  createSessionsBatchInWorkspace,
  listSessionsByWorkspace,
} from "@/server/repositories/sessions.repository";
import {
  createSubjectItemInWorkspace,
  listSubjectItemsByWorkspace,
  toSubjectItemDTO,
  type SubjectItemCategory,
} from "@/server/repositories/subject-items.repository";
import {
  getOrCreateGraduationMilestonesForWorkspace,
  updateGraduationMilestoneInWorkspace,
} from "@/server/repositories/graduation.repository";
import {
  findOrCreateSubjectByNameInWorkspace,
  getSubjectByIdInWorkspace,
  listSubjectsByWorkspace,
} from "@/server/repositories/subjects.repository";
import { listTasksByWorkspace } from "@/server/repositories/tasks.repository";
import { toPgSchedulerPreferences } from "@/server/services/schedule.service";
import {
  runGuardedAiExecution,
  type GuardedAiContext,
  type QuotaMetaPayload,
} from "@/server/services/ai-guard.service";
import { withModelFallback } from "./provider";

export { normalizeVietnameseText };
export type { SubjectItemCategory };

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
        .describe(
          "Tên mục tiêu ngắn gọn để xếp lên lịch (VD: Làm bài tập chương 4 Toán rời rạc)"
        ),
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

export async function analyzeAndSaveSubjectImage(
  db: PgDatabase,
  ctx: GuardedAiContext,
  params: {
    file: File;
    userInstruction: string;
    explicitSubjectId?: string | null;
    explicitCategory?: SubjectItemCategory | null;
    explicitTitle?: string | null;
    explicitScoreValue?: string | null;
    autoScheduleIfDetected?: boolean;
  }
) {
  const nowMs = Date.now();
  const vnNow = toVNDateParts(nowMs);
  const allSubjects = await listSubjectsByWorkspace(db, ctx.workspaceId);

  let explicitSubject = null;
  if (params.explicitSubjectId) {
    explicitSubject = await getSubjectByIdInWorkspace(
      db,
      ctx.workspaceId,
      params.explicitSubjectId
    );
    if (!explicitSubject) {
      throw notFoundError("Không tìm thấy môn học tương ứng trong workspace.");
    }
  }

  const uploaded = await uploadWorkspaceMedia(db, ctx, {
    file: params.file,
    category: "subjects",
    allowedKinds: ["image", "pdf"],
  });

  const isPdfDocument = uploaded.mimeType === "application/pdf";
  const cleanedFileName = params.file.name
    ? params.file.name.replace(/\.[^.]+$/, "").trim()
    : "";

  let analysis: z.infer<typeof subjectImageAnalysisSchema> = {
    matchedSubjectName: explicitSubject?.name || "Môn học chung",
    category:
      params.explicitCategory ||
      (isPdfDocument ? "resource" : inferCategoryFromText(params.userInstruction)),
    title:
      params.explicitTitle?.trim() ||
      (isPdfDocument && cleanedFileName ? cleanedFileName.slice(0, 90) : "") ||
      params.userInstruction.trim().slice(0, 90) ||
      (isPdfDocument ? "Tài liệu môn học PDF" : "Ảnh minh chứng học tập"),
    aiSummary:
      params.userInstruction.trim() ||
      (isPdfDocument
        ? "Đã lưu tài liệu PDF vào kho môn học để tra cứu và ôn thi nhanh."
        : "Đã lưu ảnh gốc vào kho môn học để tra cứu nhanh."),
    scoreValue: params.explicitScoreValue?.trim() || null,
    tags: isPdfDocument ? ["tài liệu pdf", "môn học"] : ["ảnh minh chứng"],
    actionableDeadline: null,
    campusEvent: null,
  };

  let usedModelId: string | null = null;
  let fallbackUsed = false;
  let quotaMeta: QuotaMetaPayload | null = null;

  try {
    const subjectListStr =
      allSubjects.length > 0
        ? allSubjects.map((s) => `- ${s.name}`).join("\n")
        : "(Chưa có môn nào — hãy đặt tên môn tiếng Việt gọn gàng từ câu lệnh hoặc ảnh)";

    const guarded = await runGuardedAiExecution(db, ctx, {
      actionType: "ocr_subject_item",
      quotaBucket: "ocr_monthly",
      execute: (runtime) =>
        withModelFallback(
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
                      text: `Bạn là trợ lý phân loại kho ảnh & tài liệu học tập (PDF) và tự động phát hiện deadline cho sinh viên ${BRAND_CONFIG.defaultInstitution}.
Thời gian hiện tại: **${DAY_NAMES_VN[vnNow.dayOfWeek]}, ngày ${vnNow.dateStr} lúc ${vnNow.timeStr}** (giờ Việt Nam).
Loại tệp vừa tải lên: **${isPdfDocument ? `Tài liệu PDF (${params.file.name || "tai-lieu.pdf"})` : "Ảnh chụp / hình ảnh"}**.
Sinh viên gửi kèm yêu cầu: "${params.userInstruction || (isPdfDocument ? "Lưu tài liệu PDF này vào đúng môn học" : "Lưu ảnh học tập này")}"
${explicitSubject ? `Sinh viên đã chọn sẵn môn: "${explicitSubject.name}".` : ""}

Danh sách môn học hiện có của sinh viên:
${subjectListStr}

Hãy đọc kỹ nội dung tệp (bảng viết, vở, tin nhắn Zalo lớp, đề bài tập, slide PDF bài giảng, giáo trình, đề cương ôn thi, lịch thi, bài kiểm tra, điểm cộng, giấy chứng nhận...) và trả về JSON chuẩn xác:
1. Nếu sinh viên nhắc "môn toán" và danh sách có "Toán rời rạc" (hoặc môn toán tương ứng), ưu tiên khớp đúng tên môn trong danh sách.
2. Nếu là tài liệu PDF slide bài giảng / giáo trình / đề cương -> đặt \`category = "resource"\`, tóm tắt rõ các chương/chủ đề/công thức trọng tâm trong \`aiSummary\` (để dùng làm nguồn tạo Đề cương ôn thi), và đặt \`actionableDeadline.shouldAutoSchedule = false\` trừ khi trong PDF là đề bài tập có hạn nộp rõ ràng.
3. Nếu là chụp bài đã lên bảng lấy điểm cộng -> \`category = "bonus_point"\`, \`actionableDeadline.shouldAutoSchedule = false\`.
4. **QUAN TRỌNG (Tự động xếp lịch từ Đề bài / Zalo / Lịch thi):**
   - Nếu tệp hoặc lời nhắn là **đề bài tập cần nộp**, **ảnh thông báo Zalo về bài tập/đồ án**, hoặc **thông báo lịch kiểm tra/thi sắp tới** (VD: "nộp thứ 5 tuần sau", "kiểm tra chương 4 ngày 03/12"): đặt \`actionableDeadline.shouldAutoSchedule = true\`, tính chính xác \`deadlineDate\` (YYYY-MM-DD từ hôm nay ${vnNow.dateStr}) và rã 1–4 đầu việc ngắn gọn trong \`estimatedTasks\`!
   - Ngược lại với ảnh điểm cộng đã làm xong, bảng điểm đã chấm, hoặc tài liệu/slide lý thuyết không có bài tập -> đặt \`actionableDeadline.shouldAutoSchedule = false\`.
5. **QUAN TRỌNG (Bóc ảnh Poster Sự kiện / Check-in Hoạt động KN-PVCĐ LHU — Chặng 7A):**
   - Nếu tệp là **Poster / Ảnh check-in / Giấy chứng nhận sự kiện ngoại khóa, hội thảo, tọa đàm, CLB, hiến máu, khám sức khỏe, tình nguyện**:
     * Đặt \`matchedSubjectName = "Hoạt động & Điểm rèn luyện"\`.
     * Theo định mức thực tế tại ĐH Lạc Hồng (LHU): hoạt động **tham dự / ngồi nghe** (hội thảo, talkshow, tọa đàm, sinh hoạt CLB...) mặc định \`+10 KN-PVCĐ\`; hoạt động **đóng góp trực tiếp / sức khỏe cộng đồng** (hiến máu, khám sức khỏe, tiếp sức mùa thi, tình nguyện...) mặc định \`+20 KN-PVCĐ\` (ưu tiên số điểm ghi rõ trên poster/giấy chứng nhận nếu có).
     * Nếu là Poster sự kiện sắp diễn ra có ngày giờ cụ thể: đặt \`campusEvent.isCampusEventPoster = true\`, trích \`eventTitle\`, \`dateStr\`, \`startTime\`, \`endTime\` (nếu chỉ có giờ bắt đầu thì +2 tiếng), \`location\`, \`drlPoints\` (VD: "+10 KN-PVCĐ" hoặc "+20 KN-PVCĐ"), \`category = "resource"\`, \`actionableDeadline.shouldAutoSchedule = false\`.
     * Nếu là Ảnh check-in / Giấy chứng nhận đã tham gia xong: đặt \`category = "bonus_point"\`, \`scoreValue = "+10 KN-PVCĐ"\` (hoặc \`"+20 KN-PVCĐ"\`), \`campusEvent.isCampusEventPoster = false\`.
   - Nếu lời nhắn của sinh viên mang tính hỏi thử (*"có nên đi không"*, *"đi có kịp deadline không"*) -> đặt \`campusEvent.isAskingToSimulateOnly = true\`.`,
                    },
                    isPdfDocument
                      ? {
                          type: "file" as const,
                          data: uploaded.bytes,
                          mimeType: "application/pdf",
                        }
                      : {
                          type: "image" as const,
                          image: uploaded.bytes,
                          mimeType: uploaded.mimeType,
                        },
                  ],
                },
              ],
            }),
          {
            timeoutMs: 22_000,
            apiKey: runtime.apiKey,
            keySource: runtime.keySource,
          }
        ),
    });

    analysis = guarded.result.object;
    usedModelId = guarded.usedModelId;
    fallbackUsed = guarded.fallbackUsed;
    quotaMeta = guarded.quota;
  } catch (err) {
    // Propagate 402 QUOTA_EXCEEDED and 429 RATE_LIMITED cleanly after rolling back R2 object + storage_kb
    if (
      err instanceof ApiError &&
      (err.code === "QUOTA_EXCEEDED" || err.code === "RATE_LIMITED")
    ) {
      await rollbackUploadedWorkspaceMedia(
        db,
        ctx.workspaceId,
        uploaded,
        ctx.requestId
      );
      throw err;
    }
    console.warn(
      "[StudyFlow AI] Subject image Vision fallback to manual metadata:",
      err instanceof Error ? err.message : err
    );
  }

  let target: { subject: typeof explicitSubject extends infer T ? NonNullable<T> : never; createdNew: boolean };
  let createdItem: Awaited<ReturnType<typeof createSubjectItemInWorkspace>>;
  try {
    target = explicitSubject
      ? { subject: explicitSubject, createdNew: false }
      : await findOrCreateSubjectByNameInWorkspace(
          db,
          ctx.workspaceId,
          ctx.userId,
          analysis.matchedSubjectName
        );

    const isDrlVault = isDrlSubjectName(target.subject.name);
    const finalCategory = params.explicitCategory || analysis.category;
    const finalTitle = params.explicitTitle?.trim() || analysis.title;
    let finalScore =
      params.explicitScoreValue?.trim() ||
      analysis.campusEvent?.drlPoints?.trim() ||
      analysis.scoreValue ||
      null;

    // Tự động áp định mức KN-PVCĐ LHU (+10đ tham dự / +20đ hiến máu, khám sức khỏe) cho minh chứng trong Kho ĐRL
    if (isDrlVault && !finalScore && !analysis.campusEvent?.isCampusEventPoster) {
      const preset = inferLhuPvcdPreset(
        `${finalTitle} ${params.userInstruction} ${analysis.aiSummary}`
      );
      finalScore = `+${preset.points} KN-PVCĐ`;
    }

    const baseTags = Array.isArray(analysis.tags) ? [...analysis.tags] : [];
    if (isDrlVault && !baseTags.includes("pending_me") && !baseTags.includes("verified_me")) {
      baseTags.push("pending_me");
    }

    const now = new Date(nowMs);
    createdItem = await createSubjectItemInWorkspace(
      db,
      ctx.workspaceId,
      ctx.userId,
      {
        subjectId: target.subject.id,
        category: finalCategory,
        title: finalTitle,
        note: params.userInstruction.trim() || null,
        aiSummary: analysis.aiSummary,
        scoreValue: finalScore,
        tags: baseTags,
        assetKey: uploaded.assetKey,
        assetMimeType: uploaded.mimeType,
        assetSizeBytes: uploaded.sizeBytes,
        capturedAt: now,
      }
    );

    // Tự động đồng bộ tiến độ Điểm KN-PVCĐ sang cột mốc tốt nghiệp 4N ngay khi lưu minh chứng hoạt động
    if (isDrlVault) {
      try {
        const [allDrlItems, milestones] = await Promise.all([
          listSubjectItemsByWorkspace(db, ctx.workspaceId, {
            subjectId: target.subject.id,
          }),
          getOrCreateGraduationMilestonesForWorkspace(
            db,
            ctx.workspaceId,
            ctx.userId
          ),
        ]);
        const pvcdMilestone = milestones.find(
          (m) => m.key === "community_service"
        );
        if (pvcdMilestone) {
          const totalVaultPvcd = extractCommunityServicePointsFromItems(
            allDrlItems.map((it) => ({
              title: it.title,
              scoreValue: it.scoreValue,
              aiSummary: it.aiSummary,
              note: it.note,
            }))
          );
          if (totalVaultPvcd > pvcdMilestone.currentValue) {
            await updateGraduationMilestoneInWorkspace(
              db,
              ctx.workspaceId,
              pvcdMilestone.id,
              { currentValue: totalVaultPvcd }
            );
          }
        }
      } catch {
        // Non-fatal sync
      }
    }
  } catch (dbErr) {
    await rollbackUploadedWorkspaceMedia(
      db,
      ctx.workspaceId,
      uploaded,
      ctx.requestId
    );
    throw dbErr;
  }

  const finalTitle = createdItem.title;
  const now = createdItem.capturedAt;

  const freshSubject =
    (await getSubjectByIdInWorkspace(db, ctx.workspaceId, target.subject.id)) ??
    target.subject;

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
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      goalId,
      title: st.title,
      description: `Tự động tạo từ ảnh lưu trong môn ${freshSubject.name}`,
      estimatedMinutes: st.estimatedMinutes,
      orderIndex: idx,
      difficulty: st.difficulty,
      status: "todo" as const,
      createdAt: now,
      updatedAt: now,
    }));

    const [pref, allFixed, existingSessions] = await Promise.all([
      getOrCreatePreferencesForWorkspace(db, ctx.workspaceId, ctx.userId),
      listFixedBlocksByWorkspace(db, ctx.workspaceId),
      listSessionsByWorkspace(db, ctx.workspaceId, { status: "scheduled" }),
    ]);

    const plan = planTasksDeterministically({
      nowMs,
      preferences: toPgSchedulerPreferences(pref, ctx.timezone),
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
      await db.transaction(async (tx) => {
        await tx.insert(goals).values({
          id: goalId,
          userId: ctx.userId,
          workspaceId: ctx.workspaceId,
          title: goalTitle,
          description: analysis.aiSummary,
          deadlineAt: new Date(deadlineAt),
          priority,
          color: goalColor,
          status: plan.overload.isOverloaded ? "at_risk" : "active",
          createdAt: now,
          updatedAt: now,
        });

        await tx.insert(tasks).values(taskRows);

        if (plan.sessions.length > 0) {
          await createSessionsBatchInWorkspace(
            tx,
            ctx.workspaceId,
            ctx.userId,
            plan.sessions.map((s) => ({
              taskId: s.taskId,
              goalId: s.goalId,
              startAt: new Date(s.startAt),
              endAt: new Date(s.endAt),
              status: "scheduled",
              aiMotivationNote: `Tự động xếp từ ảnh đề bài môn ${freshSubject.name} — tập trung ${s.durationMinutes} phút cho "${s.taskTitle}"!`,
              remindedAt: null,
              rescheduleCount: 0,
            }))
          );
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
  // CHẶNG 7A: Bóc ảnh Poster Sự kiện trường -> Mô phỏng What-If Dry-Run (không ghi DB)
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
    const [pref, allFixed, allGoals, allTasks, allSessions] = await Promise.all(
      [
        getOrCreatePreferencesForWorkspace(db, ctx.workspaceId, ctx.userId),
        listFixedBlocksByWorkspace(db, ctx.workspaceId),
        listGoalsByWorkspace(db, ctx.workspaceId),
        listTasksByWorkspace(db, ctx.workspaceId),
        listSessionsByWorkspace(db, ctx.workspaceId),
      ]
    );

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
          deadlineAt: g?.deadlineAt.getTime() ?? nowMs + 7 * DAY_MS,
        };
      }),
    });
  }

  return {
    subject: freshSubject,
    createdNewSubject: target.createdNew,
    usedModelId,
    fallbackUsed,
    quota: quotaMeta,
    autoScheduledPlan,
    posterEventSimulation,
    item: toSubjectItemDTO(createdItem),
  };
}

export const analyzeAndSaveSubjectMedia = analyzeAndSaveSubjectImage;
