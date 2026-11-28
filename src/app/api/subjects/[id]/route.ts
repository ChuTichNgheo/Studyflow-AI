import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { subjectItems, subjects } from "@/db/schema";
import { deleteSubjectImageByUrl } from "@/lib/storage/uploads";

const patchSubjectSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  code: z.string().trim().max(30).nullable().optional(),
  lecturer: z.string().trim().max(80).nullable().optional(),
  room: z.string().trim().max(50).nullable().optional(),
  credits: z.number().int().min(1).max(15).nullable().optional(),
  semester: z.string().trim().min(2).max(40).optional(),
  status: z.enum(["active", "completed", "archived"]).optional(),
  finalScore10: z.number().min(0).max(10).nullable().optional(),
  categoryGroup: z.enum(["general", "foundation", "major", "elective"]).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  notes: z.string().max(500).nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = db.select().from(subjects).where(eq(subjects.id, id)).get();
    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy môn học" },
        { status: 404 }
      );
    }

    const body = await request.json();
    const parsed = patchSubjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu cập nhật không hợp lệ", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    db.update(subjects).set(parsed.data).where(eq(subjects.id, id)).run();
    const updated = db.select().from(subjects).where(eq(subjects.id, id)).get()!;
    return NextResponse.json({
      subject: { ...updated, createdAt: updated.createdAt.getTime() },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Update subject failed" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const existing = db.select().from(subjects).where(eq(subjects.id, id)).get();
  if (!existing) {
    return NextResponse.json(
      { error: "Không tìm thấy môn học" },
      { status: 404 }
    );
  }

  // Dọn ảnh gốc trên ổ đĩa trước khi xóa cascade DB
  const items = db
    .select()
    .from(subjectItems)
    .where(eq(subjectItems.subjectId, id))
    .all();
  for (const item of items) {
    deleteSubjectImageByUrl(item.imagePath);
  }

  db.delete(subjects).where(eq(subjects.id, id)).run();
  return NextResponse.json({ deletedId: id });
}
