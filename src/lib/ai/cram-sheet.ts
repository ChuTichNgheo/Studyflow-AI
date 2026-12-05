import { generateObject } from "ai";
import { z } from "zod";
import { BRAND_CONFIG } from "@/config/brand";
import type { PgDatabase } from "@/db/pg";
import { ApiError, notFoundError } from "@/lib/http/errors";
import {
  createSubjectItemInWorkspace,
  listSubjectItemsByWorkspace,
} from "@/server/repositories/subject-items.repository";
import {
  findOrCreateSubjectByNameInWorkspace,
  getSubjectByIdInWorkspace,
} from "@/server/repositories/subjects.repository";
import {
  runGuardedAiExecution,
  type GuardedAiContext,
  type GuardedAiRuntime,
  type QuotaMetaPayload,
} from "@/server/services/ai-guard.service";
import { withModelFallback } from "./provider";

export const cramSheetSchema = z.object({
  title: z
    .string()
    .describe("Tiêu đề đề cương ôn thi ngắn gọn cho môn học"),
  overview: z
    .string()
    .describe(
      "Tóm tắt tổng quan 2–3 câu về trọng tâm kiến thức của môn dựa trên kho dữ liệu đã lưu"
    ),
  keyFormulas: z
    .array(
      z.object({
        name: z.string().describe("Tên công thức / định lý / khái niệm"),
        content: z.string().describe("Nội dung công thức hoặc quy tắc cốt lõi"),
        note: z.string().optional().describe("Lưu ý khi áp dụng làm bài thi"),
      })
    )
    .max(8)
    .describe("Các công thức, định lý hoặc khái niệm quan trọng nhất"),
  coreTopics: z
    .array(
      z.object({
        topic: z.string().describe("Tên chủ đề / chương / dạng bài"),
        summary: z.string().describe("Tóm tắt kiến thức cốt lõi"),
        mustRemember: z
          .string()
          .describe("Điểm hay ra thi / dễ mất điểm cần nhớ"),
      })
    )
    .min(1)
    .max(6),
  practiceChecklist: z
    .array(z.string())
    .min(2)
    .max(6)
    .describe("Danh sách các dạng bài tập / đầu việc cần luyện trước khi thi"),
  examTips: z
    .array(z.string())
    .min(2)
    .max(4)
    .describe("Mẹo ôn nhanh & làm bài thi hiệu quả"),
});

export type CramSheetData = z.infer<typeof cramSheetSchema>;

export interface CramSheetResult {
  subjectId: string;
  subjectName: string;
  subjectColor: string;
  sourceItemCount: number;
  usedModelId: string | null;
  fallbackUsed?: boolean;
  cramSheet: CramSheetData;
  savedItemId: string | null;
  quota?: QuotaMetaPayload | null;
}

function buildFallbackCramSheet(
  subjectName: string,
  items: Array<{
    title: string;
    aiSummary: string | null;
    note: string | null;
    category: string;
  }>
): CramSheetData {
  const topics = items.slice(0, 5).map((item) => ({
    topic: item.title,
    summary: item.aiSummary || item.note || "Nội dung đã lưu từ lớp học.",
    mustRemember:
      item.category === "bonus_point"
        ? "Dạng bài thầy đã cho lên bảng lấy điểm cộng — khả năng rất cao có trong đề thi!"
        : "Xem lại ảnh gốc đã lưu trong kho môn học để nắm chắc từng bước giải.",
  }));

  return {
    title: `Đề cương ôn tập nhanh — ${subjectName}`,
    overview:
      items.length > 0
        ? `Tổng hợp trọng tâm từ ${items.length} ảnh bảng, tài liệu PDF, bài tập và minh chứng bạn đã lưu trong môn ${subjectName}.`
        : `Đề cương khung cơ bản cho môn ${subjectName} (hãy chụp ảnh bảng hoặc tải tài liệu PDF lên để AI tổng hợp sâu hơn!).`,
    keyFormulas: items.slice(0, 4).map((it) => ({
      name: it.title,
      content: it.aiSummary || it.note || "Xem chi tiết trong ảnh đã lưu",
    })),
    coreTopics:
      topics.length > 0
        ? topics
        : [
            {
              topic: `Kiến thức trọng tâm môn ${subjectName}`,
              summary: "Rà soát lại giáo trình, slide và bài tập trên lớp.",
              mustRemember:
                "Ưu tiên các dạng bài giảng viên nhấn mạnh nhiều lần.",
            },
          ],
    practiceChecklist: [
      `Xem lại toàn bộ ${items.length} ảnh/ghi chú đã lưu trong kho ${subjectName}`,
      "Tự giải lại các bài đã từng lên bảng lấy điểm cộng không nhìn đáp án",
      "Làm thử 1 đề mẫu trong đúng thời gian thi thật",
    ],
    examTips: [
      "Tập trung 80% thời gian vào các dạng bài từng xuất hiện trên bảng và bài kiểm tra quá trình.",
      `Chia nhỏ thành các phiên 60 phút trên ${BRAND_CONFIG.appName} thay vì học dồn xuyên đêm.`,
    ],
  };
}

export function cramSheetToMarkdownSummary(sheet: CramSheetData): string {
  const formulas =
    sheet.keyFormulas.length > 0
      ? sheet.keyFormulas
          .map((f) => `- ${f.name}: ${f.content}`)
          .join("\n")
      : "";
  const topics = sheet.coreTopics
    .map((t) => `• ${t.topic}: ${t.summary} (Cần nhớ: ${t.mustRemember})`)
    .join("\n");
  return `${sheet.overview}\n\nTrọng tâm:\n${topics}${
    formulas ? `\n\nCông thức/Khái niệm:\n${formulas}` : ""
  }`;
}

export async function generateCramSheetForSubject(
  db: PgDatabase,
  ctx: GuardedAiContext,
  params: {
    subjectId?: string;
    subjectName?: string;
    saveToVault?: boolean;
    existingRuntime?: GuardedAiRuntime;
    skipQuota?: boolean;
  }
): Promise<CramSheetResult> {
  let subject = params.subjectId
    ? await getSubjectByIdInWorkspace(db, ctx.workspaceId, params.subjectId)
    : null;

  if (!subject && params.subjectName) {
    const found = await findOrCreateSubjectByNameInWorkspace(
      db,
      ctx.workspaceId,
      ctx.userId,
      params.subjectName
    );
    subject = found.subject;
  }

  if (!subject) {
    throw notFoundError("Không tìm thấy môn học để tổng hợp đề cương.");
  }

  const items = await listSubjectItemsByWorkspace(db, ctx.workspaceId, {
    subjectId: subject.id,
  });

  let cramSheet = buildFallbackCramSheet(subject.name, items);
  let usedModelId: string | null = null;
  let fallbackUsed = false;
  let quotaMeta: QuotaMetaPayload | null = null;

  try {
    const vaultContext =
      items.length > 0
        ? items
            .slice(0, 24)
            .map((it, idx) => {
              const sourceKind =
                it.assetMimeType === "application/pdf"
                  ? "Tài liệu PDF"
                  : it.assetKey
                  ? "Ảnh minh chứng"
                  : "Ghi chú";
              return `${idx + 1}. [${sourceKind} · ${it.category}] ${it.title}${
                it.scoreValue ? ` (Điểm: ${it.scoreValue})` : ""
              }\n   - Tóm tắt AI từ ảnh/tài liệu: ${it.aiSummary || "Không có"}\n   - Ghi chú SV: ${it.note || "Không có"}`;
            })
            .join("\n")
        : "(Sinh viên chưa lưu ảnh bảng hay tài liệu PDF nào cho môn này — hãy tạo bộ đề cương khung súc tích theo tên môn học đại học tại Việt Nam.)";

    const guarded = await runGuardedAiExecution(db, ctx, {
      actionType: "brief_generation",
      quotaBucket: "ai_credits_monthly",
      skipQuota: params.skipQuota,
      skipRateLimit: Boolean(params.existingRuntime),
      existingRuntime: params.existingRuntime,
      execute: (runtime) =>
        withModelFallback(
          ["deep", "fallback", "primary", "fast"],
          async (model, _id, _tier, abortSignal) =>
            generateObject({
              model,
              schema: cramSheetSchema,
              maxRetries: 0,
              abortSignal,
              temperature: 0.25,
              prompt: `Bạn là trợ giảng xuất sắc giúp sinh viên ${BRAND_CONFIG.defaultInstitution} ôn thi cấp tốc hiệu quả.
Hãy tổng hợp **Đề cương ôn thi cô đọng (Cram Sheet)** bằng tiếng Việt cho môn **${subject.name}**${
                subject.notes ? ` (Ghi chú môn: ${subject.notes})` : ""
              }.

Dữ liệu thật sinh viên đã chụp ảnh bảng, tải tài liệu PDF (slide/giáo trình/đề cương), bài lên bảng lấy điểm cộng, bài tập và ghi chú trong suốt học kỳ:
${vaultContext}

Yêu cầu:
- Ưu tiên khai thác tối đa các nội dung/công thức/dạng bài có trong dữ liệu đã lưu ở trên (đặc biệt các mục \`Tài liệu PDF\`, \`bonus_point\` và \`board_note\` vì đó là bài giảng và trọng tâm thi của giảng viên!).
- Trình bày súc tích, dễ thuộc, có tính thực chiến cao để sinh viên đọc nhanh trước khi thi.`,
            }),
          {
            timeoutMs: 22_000,
            apiKey: runtime.apiKey,
            keySource: runtime.keySource,
          }
        ),
    });

    cramSheet = guarded.result.object;
    usedModelId = guarded.usedModelId;
    fallbackUsed = guarded.fallbackUsed;
    quotaMeta = guarded.quota;
  } catch (err) {
    if (
      err instanceof ApiError &&
      (err.code === "QUOTA_EXCEEDED" || err.code === "RATE_LIMITED")
    ) {
      throw err;
    }
    console.warn(
      "[StudyFlow AI] Cram sheet fallback to deterministic:",
      err instanceof Error ? err.message : err
    );
  }

  let savedItemId: string | null = null;
  if (params.saveToVault) {
    const saved = await createSubjectItemInWorkspace(
      db,
      ctx.workspaceId,
      ctx.userId,
      {
        subjectId: subject.id,
        category: "resource",
        title: cramSheet.title,
        note: `Tổng hợp tự động từ ${items.length} minh chứng đã lưu.`,
        aiSummary: cramSheetToMarkdownSummary(cramSheet).slice(0, 1200),
        scoreValue: null,
        tags: ["đề cương", "ôn thi", "ai cram sheet"],
        assetKey: null,
      }
    );
    savedItemId = saved.id;
  }

  return {
    subjectId: subject.id,
    subjectName: subject.name,
    subjectColor: subject.color,
    sourceItemCount: items.length,
    usedModelId,
    fallbackUsed,
    cramSheet,
    savedItemId,
    quota: quotaMeta,
  };
}
