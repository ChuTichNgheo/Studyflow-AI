import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { fixedBlocks } from "@/db/schema";
import { hhmmRegex } from "@/lib/ai/schemas";
import { executeRescheduleAndPersist } from "@/lib/ai/tools";

const bulkFixedBlocksSchema = z.object({
  replaceExistingOcr: z.boolean().default(true),
  autoRescheduleConflicts: z.boolean().default(true),
  blocks: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(120),
        category: z.enum(["class", "work", "personal"]).default("class"),
        dayOfWeek: z.number().int().min(0).max(6),
        startTime: z.string().regex(hhmmRegex),
        endTime: z.string().regex(hhmmRegex),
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

    let rescheduleReport = null;
    if (parsed.data.autoRescheduleConflicts) {
      rescheduleReport = await executeRescheduleAndPersist("affected_only", nowMs);
    }

    return NextResponse.json(
      {
        insertedCount: createdRows.length,
        items: createdRows,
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
