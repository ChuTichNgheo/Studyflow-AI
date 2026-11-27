import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { subjectItems } from "@/db/schema";
import { deleteSubjectImageByUrl } from "@/lib/storage/uploads";

const patchItemSchema = z.object({
  subjectId: z.string().min(1).optional(),
  category: z
    .enum(["bonus_point", "board_note", "homework", "exam_score", "resource"])
    .optional(),
  title: z.string().trim().min(1).max(140).optional(),
  note: z.string().max(600).nullable().optional(),
  scoreValue: z.string().max(30).nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = db
      .select()
      .from(subjectItems)
      .where(eq(subjectItems.id, id))
      .get();
    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy mục đã lưu" },
        { status: 404 }
      );
    }

    const body = await request.json();
    const parsed = patchItemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu cập nhật không hợp lệ", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    db.update(subjectItems).set(parsed.data).where(eq(subjectItems.id, id)).run();
    const updated = db
      .select()
      .from(subjectItems)
      .where(eq(subjectItems.id, id))
      .get()!;

    return NextResponse.json({
      item: {
        ...updated,
        capturedAt: updated.capturedAt.getTime(),
        createdAt: updated.createdAt.getTime(),
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Update item failed" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const existing = db
    .select()
    .from(subjectItems)
    .where(eq(subjectItems.id, id))
    .get();
  if (!existing) {
    return NextResponse.json(
      { error: "Không tìm thấy mục đã lưu" },
      { status: 404 }
    );
  }

  deleteSubjectImageByUrl(existing.imagePath);
  db.delete(subjectItems).where(eq(subjectItems.id, id)).run();
  return NextResponse.json({ deletedId: id });
}
