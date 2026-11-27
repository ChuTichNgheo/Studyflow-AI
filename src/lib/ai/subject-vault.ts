import crypto from "node:crypto";
import { generateObject } from "ai";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { subjectItems, subjects, type Subject } from "@/db/schema";
import { isApiKeyConfigured, withModelFallback } from "./provider";
import { saveSubjectImageFile } from "@/lib/storage/uploads";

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
      "bonus_point: điểm cộng / chụp bài làm trên bảng lấy điểm; board_note: ảnh chụp bảng công thức / slide bài giảng; homework: đề bài tập / bài về nhà; exam_score: bài kiểm tra / bảng điểm; resource: tài liệu / đề cương / ghi chú khác"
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
      "Tóm tắt nội dung chính nhìn thấy trong ảnh (bài toán, công thức, chữ viết trên bảng, điểm số hoặc xác nhận của thầy/cô) để sinh viên tìm kiếm lại bằng từ khóa"
    ),
  scoreValue: z
    .string()
    .max(30)
    .nullable()
    .optional()
    .describe("Điểm số hoặc điểm cộng thấy trong ảnh / lời nhắn (VD: '+1', '+0.5', '9.5/10'), nếu không có thì null"),
  tags: z
    .array(z.string().max(40))
    .max(6)
    .describe("3-6 từ khóa ngắn tiếng Việt giúp tìm nhanh ảnh này"),
});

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
  const cleanedName = rawName
    .replace(/^(môn|mon)\s+/i, "")
    .trim();
  const targetNorm = normalizeVietnameseText(cleanedName);
  const allSubjects = db
    .select()
    .from(subjects)
    .orderBy(asc(subjects.createdAt))
    .all();

  // 1. Khớp chính xác (không phân biệt dấu/hoa thường)
  const exact = allSubjects.find(
    (s) => normalizeVietnameseText(s.name) === targetNorm
  );
  if (exact) return { subject: exact, createdNew: false };

  // 2. Khớp chứa nhau (VD: "toan" khớp "Toán rời rạc" nếu chỉ có 1 môn toán)
  if (targetNorm.length >= 2) {
    const partialMatches = allSubjects.filter((s) => {
      const sNorm = normalizeVietnameseText(s.name);
      return sNorm.includes(targetNorm) || targetNorm.includes(sNorm);
    });
    if (partialMatches.length === 1) {
      return { subject: partialMatches[0], createdNew: false };
    }
  }

  // 3. Tự tạo môn học mới
  const finalName = cleanedName || "Môn học chung";
  const newSubject: Subject = {
    id: crypto.randomUUID(),
    name: finalName,
    code: null,
    lecturer: null,
    room: null,
    credits: null,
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
  if (norm.includes("kiem tra") || norm.includes("diem thi") || norm.includes("giua ky")) {
    return "exam_score";
  }
  if (norm.includes("bai tap") || norm.includes("de bai") || norm.includes("deadline")) {
    return "homework";
  }
  if (norm.includes("tai lieu") || norm.includes("de cuong") || norm.includes("link")) {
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
}) {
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
                    text: `Bạn là trợ lý phân loại kho ảnh học tập cho sinh viên đại học.
Sinh viên vừa gửi ảnh kèm yêu cầu: "${params.userInstruction || "Lưu ảnh học tập này"}"
${explicitSubject ? `Sinh viên đã chọn sẵn môn: "${explicitSubject.name}".` : ""}

Danh sách môn học hiện có của sinh viên:
${subjectListStr}

Hãy quan sát kỹ ảnh (bảng viết, vở, bài kiểm tra, điểm cộng, đề bài, slide...) và trả về JSON phân loại chuẩn xác:
- Nếu sinh viên nhắc "môn toán" và danh sách có "Toán rời rạc" (hoặc môn toán tương ứng), hãy ưu tiên trả về đúng tên môn trong danh sách. Nếu họ nói rõ một tên môn mới khác (VD: "Giải tích 1"), trả về tên môn mới đó.
- Nếu là chụp bài làm trên bảng để lấy điểm / minh chứng điểm cộng -> chọn category = "bonus_point".
- Trích xuất gọn nội dung chính / công thức / điểm số trong ảnh vào \`aiSummary\` & \`scoreValue\` để sinh viên dễ tìm lại khi giảng viên cần kiểm tra.`,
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

  // Nếu người dùng đã chỉ định rõ môn/nhóm/tiêu đề từ UI thì ưu tiên lựa chọn tường minh của họ
  const target = explicitSubject
    ? { subject: explicitSubject, createdNew: false }
    : findOrCreateSubjectByName(analysis.matchedSubjectName);

  const finalCategory = params.explicitCategory || analysis.category;
  const finalTitle = params.explicitTitle?.trim() || analysis.title;
  const finalScore =
    params.explicitScoreValue?.trim() || analysis.scoreValue || null;

  const now = new Date();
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

  // Lấy bản mới nhất của subject
  const freshSubject =
    db
      .select()
      .from(subjects)
      .where(eq(subjects.id, target.subject.id))
      .get() ?? target.subject;

  return {
    subject: freshSubject,
    createdNewSubject: target.createdNew,
    usedModelId,
    item: {
      ...itemRow,
      tags: analysis.tags ?? [],
      capturedAt: itemRow.capturedAt.getTime(),
      createdAt: itemRow.createdAt.getTime(),
    },
  };
}
