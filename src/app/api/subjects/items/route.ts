import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { subjectItems, subjects } from "@/db/schema";
import {
  analyzeAndSaveSubjectImage,
  type SubjectItemCategory,
} from "@/lib/ai/subject-vault";

const MAX_ITEM_IMAGE_BYTES = 10 * 1024 * 1024;

const createManualItemSchema = z.object({
  subjectId: z.string().min(1),
  category: z
    .enum(["bonus_point", "board_note", "homework", "exam_score", "resource"])
    .default("resource"),
  title: z.string().trim().min(1).max(140),
  note: z.string().max(600).nullable().optional(),
  scoreValue: z.string().max(30).nullable().optional(),
  tags: z.array(z.string().max(40)).max(8).optional(),
});

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") || "";

    // Nhánh 1: Upload ảnh trực tiếp từ Kho Môn học (có AI Vision tự đọc & tóm tắt)
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      const subjectId = String(formData.get("subjectId") || "").trim() || null;
      const rawCategory = String(formData.get("category") || "").trim();
      const title = String(formData.get("title") || "").trim() || null;
      const note = String(formData.get("note") || "").trim();
      const scoreValue = String(formData.get("scoreValue") || "").trim() || null;

      if (!(file instanceof File) || !file.type.startsWith("image/")) {
        return NextResponse.json(
          { error: "Vui lòng chọn file ảnh hợp lệ (PNG, JPG, WEBP)." },
          { status: 400 }
        );
      }

      if (file.size > MAX_ITEM_IMAGE_BYTES) {
        return NextResponse.json(
          { error: "Ảnh quá lớn (tối đa 10MB)." },
          { status: 400 }
        );
      }

      const validCategories: SubjectItemCategory[] = [
        "bonus_point",
        "board_note",
        "homework",
        "exam_score",
        "resource",
      ];
      const explicitCategory = validCategories.includes(
        rawCategory as SubjectItemCategory
      )
        ? (rawCategory as SubjectItemCategory)
        : null;

      const saved = await analyzeAndSaveSubjectImage({
        file,
        userInstruction: note || title || "Lưu ảnh minh chứng môn học",
        explicitSubjectId: subjectId,
        explicitCategory,
        explicitTitle: title,
        explicitScoreValue: scoreValue,
      });

      return NextResponse.json(saved, { status: 201 });
    }

    // Nhánh 2: Thêm ghi chú / điểm cộng chữ không kèm ảnh
    const body = await request.json();
    const parsed = createManualItemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu mục lưu không hợp lệ", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const subj = db
      .select()
      .from(subjects)
      .where(eq(subjects.id, parsed.data.subjectId))
      .get();
    if (!subj) {
      return NextResponse.json(
        { error: "Không tìm thấy môn học tương ứng." },
        { status: 404 }
      );
    }

    const now = new Date();
    const row = {
      id: crypto.randomUUID(),
      subjectId: subj.id,
      category: parsed.data.category,
      title: parsed.data.title,
      note: parsed.data.note || null,
      aiSummary: parsed.data.note || parsed.data.title,
      scoreValue: parsed.data.scoreValue || null,
      tagsJson: JSON.stringify(parsed.data.tags ?? []),
      imagePath: null,
      capturedAt: now,
      createdAt: now,
    };

    db.insert(subjectItems).values(row).run();

    return NextResponse.json(
      {
        subject: subj,
        item: {
          ...row,
          tags: parsed.data.tags ?? [],
          capturedAt: row.capturedAt.getTime(),
          createdAt: row.createdAt.getTime(),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Không thể lưu mục mới.",
      },
      { status: 500 }
    );
  }
}
