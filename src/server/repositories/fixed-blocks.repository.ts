import { and, asc, eq } from "drizzle-orm";
import type { PgExecutor } from "@/db/pg";
import { fixedBlocks, type FixedBlock } from "@/db/pg/schema";
import { validationError } from "@/lib/http/errors";

export interface CreateFixedBlockInput {
  title: string;
  category: "class" | "work" | "personal" | "busy_once";
  isRecurring: boolean;
  dayOfWeek?: number | null;
  specificDate?: string | null;
  startTime: string;
  endTime: string;
  source?: "manual" | "ocr_timetable" | "chat";
}

function assertValidTimeRange(startTime: string, endTime: string) {
  if (endTime <= startTime) {
    throw validationError("Giờ kết thúc phải lớn hơn giờ bắt đầu.");
  }
}

export async function listFixedBlocksByWorkspace(
  db: PgExecutor,
  workspaceId: string
): Promise<FixedBlock[]> {
  return db
    .select()
    .from(fixedBlocks)
    .where(eq(fixedBlocks.workspaceId, workspaceId))
    .orderBy(
      asc(fixedBlocks.dayOfWeek),
      asc(fixedBlocks.specificDate),
      asc(fixedBlocks.startTime)
    );
}

export async function listClassBlocksByWorkspace(
  db: PgExecutor,
  workspaceId: string
): Promise<FixedBlock[]> {
  return db
    .select()
    .from(fixedBlocks)
    .where(
      and(
        eq(fixedBlocks.workspaceId, workspaceId),
        eq(fixedBlocks.category, "class")
      )
    )
    .orderBy(asc(fixedBlocks.dayOfWeek), asc(fixedBlocks.startTime));
}

export async function getFixedBlockByIdInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  blockId: string
): Promise<FixedBlock | null> {
  const rows = await db
    .select()
    .from(fixedBlocks)
    .where(
      and(
        eq(fixedBlocks.id, blockId),
        eq(fixedBlocks.workspaceId, workspaceId)
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

export async function createFixedBlockInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  userId: string,
  input: CreateFixedBlockInput
): Promise<FixedBlock> {
  assertValidTimeRange(input.startTime, input.endTime);

  const [created] = await db
    .insert(fixedBlocks)
    .values({
      userId,
      workspaceId,
      title: input.title,
      category: input.category,
      isRecurring: input.isRecurring,
      dayOfWeek: input.isRecurring ? (input.dayOfWeek ?? 1) : null,
      specificDate: input.isRecurring ? null : (input.specificDate ?? null),
      startTime: input.startTime,
      endTime: input.endTime,
      source: input.source ?? "manual",
    })
    .returning();

  return created;
}

export async function replaceOcrFixedBlocksInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  userId: string,
  blocks: Array<{
    title: string;
    category: "class" | "work" | "personal";
    dayOfWeek: number;
    startTime: string;
    endTime: string;
  }>,
  replaceExistingOcr: boolean
): Promise<FixedBlock[]> {
  for (const b of blocks) {
    assertValidTimeRange(b.startTime, b.endTime);
  }

  if (replaceExistingOcr) {
    await db
      .delete(fixedBlocks)
      .where(
        and(
          eq(fixedBlocks.workspaceId, workspaceId),
          eq(fixedBlocks.source, "ocr_timetable")
        )
      );
  }

  if (blocks.length === 0) return [];

  return db
    .insert(fixedBlocks)
    .values(
      blocks.map((b) => ({
        userId,
        workspaceId,
        title: b.title,
        category: b.category,
        isRecurring: true,
        dayOfWeek: b.dayOfWeek,
        specificDate: null,
        startTime: b.startTime,
        endTime: b.endTime,
        source: "ocr_timetable" as const,
      }))
    )
    .returning();
}

export async function deleteFixedBlockInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  blockId: string
): Promise<FixedBlock | null> {
  const rows = await db
    .delete(fixedBlocks)
    .where(
      and(
        eq(fixedBlocks.id, blockId),
        eq(fixedBlocks.workspaceId, workspaceId)
      )
    )
    .returning();

  return rows[0] ?? null;
}
