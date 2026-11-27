import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { fixedBlocks, subjects } from "@/db/schema";
import { hhmmRegex } from "@/lib/ai/schemas";
import { findOrCreateSubjectByName } from "@/lib/ai/subject-vault";
import { executeRescheduleAndPersist } from "@/lib/ai/tools";

const bulkFixedBlocksSchema = z.object({
  replaceExistingOcr: z.boolean().default(true),
  autoRescheduleConflicts: z.boolean().default(true),
  autoSyncSubjects: z.boolean().default(true),
  blocks: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(120),
        category: z.enum(["class", "work", "personal"]).default("class"),
        dayOfWeek: z.number().int().min(0).max(6),
        startTime: z.string().regex(hhmmRegex),
        endTime: z.string().regex(hhmmRegex),
        room: z.string().trim().max(50).nullable().optional(),
        lecturer: z.string().trim().max(80).nullable().optional(),
        code: z.string().trim().max(30).nullable().optional(),
      })
    )
    .min(1, "Cần chọn ít nhất 1 khung giờ để lưu"),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = bulkFixedBlocksSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Danh sách TKB không hợp lệ", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const nowMs = Date.now();
    const createdRows = parsed.data.blocks.map((b) => ({
      id: crypto.randomUUID(),
      title: b.title,
      category: b.category,
      isRecurring: true,
      dayOfWeek: b.dayOfWeek,
      specificDate: null,
      startTime: b.startTime,
      endTime: b.endTime,
      source: "ocr_timetable" as const,
      createdAt: new Date(nowMs),
    }));

    db.transaction((tx) => {
      if (parsed.data.replaceExistingOcr) {
        tx.delete(fixedBlocks)
          .where(eq(fixedBlocks.source, "ocr_timetable"))
          .run();
      }
      tx.insert(fixedBlocks).values(createdRows).run();
    });

    // Tự động đồng bộ thẳng môn học + phòng học + giảng viên + mã môn vào bảng `subjects`
    let syncedSubjects = { createdCount: 0, updatedCount: 0 };
    if (parsed.data.autoSyncSubjects) {
      for (const b of parsed.data.blocks) {
        if (b.category !== "class") continue;
        const { subject, createdNew } = findOrCreateSubjectByName(b.title);
        if (createdNew) syncedSubjects.createdCount++;

        const patch: Partial<typeof subjects.$inferInsert> = {};
        if (b.room && b.room !== subject.room) patch.room = b.room;
        if (b.lecturer && b.lecturer !== subject.lecturer) {
          patch.lecturer = b.lecturer;
        }
        if (b.code && b.code !== subject.code) patch.code = b.code;

        if (Object.keys(patch).length > 0) {
          db.update(subjects)
            .set(patch)
            .where(eq(subjects.id, subject.id))
            .run();
          if (!createdNew) syncedSubjects.updatedCount++;
        }
      }
    }

    let rescheduleReport = null;
    if (parsed.data.autoRescheduleConflicts) {
      rescheduleReport = await executeRescheduleAndPersist("affected_only", nowMs);
    }

    return NextResponse.json(
      {
        insertedCount: createdRows.length,
        items: createdRows,
        syncedSubjects,
        rescheduleReport,
      },
      { status: 201 }
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể lưu danh sách Thời khóa biểu.",
      },
      { status: 500 }
    );
  }
}
