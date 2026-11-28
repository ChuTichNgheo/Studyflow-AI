import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { graduationMilestones } from "@/db/schema";

const patchMilestoneSchema = z.object({
  status: z.enum(["not_started", "in_progress", "completed"]).optional(),
  currentValue: z.number().min(0).max(10000).optional(),
  targetValue: z.number().min(1).max(10000).optional(),
  unit: z.string().trim().min(1).max(40).optional(),
  deadlineDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  notes: z.string().max(600).nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = db
      .select()
      .from(graduationMilestones)
      .where(eq(graduationMilestones.id, id))
      .get();

    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy mốc chuẩn đầu ra." },
        { status: 404 }
      );
    }

    const body = await request.json();
    const parsed = patchMilestoneSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu cập nhật không hợp lệ", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const nextCurrent = parsed.data.currentValue ?? existing.currentValue;
    const nextTarget = parsed.data.targetValue ?? existing.targetValue;
    let nextStatus = parsed.data.status ?? existing.status;

    if (parsed.data.status === undefined && parsed.data.currentValue !== undefined) {
      if (nextCurrent >= nextTarget && nextTarget > 0) {
        nextStatus = "completed";
      } else if (nextCurrent > 0) {
        nextStatus = "in_progress";
      } else {
        nextStatus = "not_started";
      }
    }

    const updatedAt = new Date();
    db.update(graduationMilestones)
      .set({
        ...parsed.data,
        status: nextStatus,
        currentValue: nextCurrent,
        targetValue: nextTarget,
        updatedAt,
      })
      .where(eq(graduationMilestones.id, id))
      .run();

    const updated = db
      .select()
      .from(graduationMilestones)
      .where(eq(graduationMilestones.id, id))
      .get()!;

    return NextResponse.json({
      milestone: {
        ...updated,
        updatedAt: updated.updatedAt.getTime(),
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Update milestone failed",
      },
      { status: 500 }
    );
  }
}
