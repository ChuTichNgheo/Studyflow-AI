import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { fixedBlocks } from "@/db/schema";

const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const createFixedBlockSchema = z
  .object({
    title: z.string().min(1).max(120),
    category: z.enum(["class", "work", "personal", "busy_once"]).default("class"),
    isRecurring: z.boolean().default(true),
    dayOfWeek: z.number().int().min(0).max(6).nullable().optional(),
    specificDate: z.string().regex(dateRegex).nullable().optional(),
    startTime: z.string().regex(hhmmRegex, "Định dạng HH:mm"),
    endTime: z.string().regex(hhmmRegex, "Định dạng HH:mm"),
    source: z.enum(["manual", "ocr_timetable", "chat"]).default("manual"),
  })
  .refine(
    (data) =>
      data.isRecurring
        ? data.dayOfWeek !== null && data.dayOfWeek !== undefined
        : Boolean(data.specificDate),
    {
      message:
        "Lịch lặp hàng tuần cần dayOfWeek (0-6); lịch bận đột xuất cần specificDate (YYYY-MM-DD).",
    }
  );

export async function GET() {
  const rows = db
    .select()
    .from(fixedBlocks)
    .orderBy(asc(fixedBlocks.dayOfWeek), asc(fixedBlocks.startTime))
    .all();

  return NextResponse.json({ items: rows });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = createFixedBlockSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Lịch bận không hợp lệ", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const row = {
      id: crypto.randomUUID(),
      title: parsed.data.title,
      category: parsed.data.category,
      isRecurring: parsed.data.isRecurring,
      dayOfWeek: parsed.data.isRecurring ? parsed.data.dayOfWeek ?? 1 : null,
      specificDate: parsed.data.isRecurring ? null : parsed.data.specificDate ?? null,
      startTime: parsed.data.startTime,
      endTime: parsed.data.endTime,
      source: parsed.data.source,
      createdAt: new Date(),
    };

    db.insert(fixedBlocks).values(row).run();
    return NextResponse.json({ item: row }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to create fixed block" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Thiếu tham số id" }, { status: 400 });
  }

  db.delete(fixedBlocks).where(eq(fixedBlocks.id, id)).run();
  return NextResponse.json({ deletedId: id });
}
