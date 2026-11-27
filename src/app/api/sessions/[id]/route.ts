import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { goals, studySessions, tasks } from "@/db/schema";

const patchSessionSchema = z.object({
  status: z.enum(["scheduled", "completed", "missed", "rescheduled"]).optional(),
  startAt: z.number().int().positive().optional(),
  endAt: z.number().int().positive().optional(),
});

function syncParentTaskAndGoalStatus(taskId: string, goalId: string) {
  const taskSessions = db
    .select()
    .from(studySessions)
    .where(eq(studySessions.taskId, taskId))
    .all()
    .filter((s) => s.status !== "rescheduled");

  if (taskSessions.length > 0) {
    const allDone = taskSessions.every((s) => s.status === "completed");
    const anyDone = taskSessions.some((s) => s.status === "completed");
    db.update(tasks)
      .set({
        status: allDone ? "done" : anyDone ? "in_progress" : "todo",
      })
      .where(eq(tasks.id, taskId))
      .run();
  }

  const goalTasks = db
    .select()
    .from(tasks)
    .where(eq(tasks.goalId, goalId))
    .all();

  if (goalTasks.length > 0) {
    const allTasksDone = goalTasks.every((t) => t.status === "done");
    db.update(goals)
      .set({ status: allTasksDone ? "completed" : "active" })
      .where(eq(goals.id, goalId))
      .run();
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = db
      .select()
      .from(studySessions)
      .where(eq(studySessions.id, id))
      .get();

    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy phiên học" },
        { status: 404 }
      );
    }

    const body = await request.json();
    const parsed = patchSessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu cập nhật không hợp lệ", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const nextStart = parsed.data.startAt ?? existing.startAt.getTime();
    const nextEnd = parsed.data.endAt ?? existing.endAt.getTime();
    if (nextEnd <= nextStart) {
      return NextResponse.json(
        { error: "Giờ kết thúc phải lớn hơn giờ bắt đầu" },
        { status: 400 }
      );
    }

    db.update(studySessions)
      .set({
        ...(parsed.data.status ? { status: parsed.data.status } : {}),
        ...(parsed.data.startAt ? { startAt: new Date(nextStart) } : {}),
        ...(parsed.data.endAt ? { endAt: new Date(nextEnd) } : {}),
      })
      .where(eq(studySessions.id, id))
      .run();

    syncParentTaskAndGoalStatus(existing.taskId, existing.goalId);

    const updated = db
      .select()
      .from(studySessions)
      .where(eq(studySessions.id, id))
      .get()!;

    return NextResponse.json({
      session: {
        ...updated,
        startAt: updated.startAt.getTime(),
        endAt: updated.endAt.getTime(),
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Update session failed" },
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
    .from(studySessions)
    .where(eq(studySessions.id, id))
    .get();

  if (!existing) {
    return NextResponse.json(
      { error: "Không tìm thấy phiên học" },
      { status: 404 }
    );
  }

  db.delete(studySessions).where(eq(studySessions.id, id)).run();
  syncParentTaskAndGoalStatus(existing.taskId, existing.goalId);

  return NextResponse.json({ deletedId: id });
}
