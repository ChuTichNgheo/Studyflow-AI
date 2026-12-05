import { and, desc, eq } from "drizzle-orm";
import type { PgExecutor } from "@/db/pg";
import { subjectItems, type SubjectItem } from "@/db/pg/schema";
import { notFoundError } from "@/lib/http/errors";
import { resolveAssetServeUrl } from "@/lib/storage/asset-url";
import type { SubjectItemDTO } from "@/types/studyflow";
import { getPgErrorCode, PG_ERROR_CODES } from "./pg-errors";

export type SubjectItemCategory =
  | "bonus_point"
  | "board_note"
  | "homework"
  | "exam_score"
  | "resource";

export interface ListSubjectItemsOptions {
  subjectId?: string;
  category?: SubjectItemCategory;
  limit?: number;
  offset?: number;
}

export interface CreateSubjectItemInput {
  id?: string;
  subjectId: string;
  category?: SubjectItemCategory;
  title: string;
  note?: string | null;
  aiSummary?: string | null;
  scoreValue?: string | null;
  tags?: string[];
  assetKey?: string | null;
  assetMimeType?: string | null;
  assetSizeBytes?: number | null;
  isPublic?: boolean;
  capturedAt?: Date;
}

export interface UpdateSubjectItemPatch {
  subjectId?: string;
  category?: SubjectItemCategory;
  title?: string;
  note?: string | null;
  aiSummary?: string | null;
  scoreValue?: string | null;
  tags?: string[];
  isPublic?: boolean;
}

export function toSubjectItemDTO(row: SubjectItem): SubjectItemDTO {
  return {
    id: row.id,
    subjectId: row.subjectId,
    category: row.category,
    title: row.title,
    note: row.note,
    aiSummary: row.aiSummary,
    scoreValue: row.scoreValue,
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    imagePath: resolveAssetServeUrl(row.assetKey),
    assetMimeType: row.assetMimeType ?? null,
    assetSizeBytes: row.assetSizeBytes ?? null,
    isPublic: row.isPublic,
    capturedAt: row.capturedAt.getTime(),
    createdAt: row.createdAt.getTime(),
  };
}

export async function listSubjectItemsByWorkspace(
  db: PgExecutor,
  workspaceId: string,
  options?: ListSubjectItemsOptions
): Promise<SubjectItem[]> {
  const conditions = [eq(subjectItems.workspaceId, workspaceId)];

  if (options?.subjectId) {
    conditions.push(eq(subjectItems.subjectId, options.subjectId));
  }
  if (options?.category) {
    conditions.push(eq(subjectItems.category, options.category));
  }

  const baseQuery = db
    .select()
    .from(subjectItems)
    .where(and(...conditions))
    .orderBy(desc(subjectItems.capturedAt));

  if (typeof options?.limit === "number") {
    const safeLimit = Math.min(Math.max(1, options.limit), 200);
    const safeOffset = Math.max(0, options.offset ?? 0);
    return baseQuery.limit(safeLimit).offset(safeOffset);
  }

  return baseQuery;
}

export async function getSubjectItemByIdInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  itemId: string
): Promise<SubjectItem | null> {
  const rows = await db
    .select()
    .from(subjectItems)
    .where(
      and(
        eq(subjectItems.id, itemId),
        eq(subjectItems.workspaceId, workspaceId)
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

export async function createSubjectItemInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  userId: string,
  input: CreateSubjectItemInput
): Promise<SubjectItem> {
  try {
    const now = new Date();
    const [created] = await db
      .insert(subjectItems)
      .values({
        ...(input.id ? { id: input.id } : {}),
        userId,
        workspaceId,
        subjectId: input.subjectId,
        category: input.category ?? "resource",
        title: input.title,
        note: input.note ?? null,
        aiSummary: input.aiSummary ?? input.note ?? input.title,
        scoreValue: input.scoreValue ?? null,
        tags: input.tags ?? [],
        assetKey: input.assetKey ?? null,
        assetMimeType: input.assetMimeType ?? null,
        assetSizeBytes: input.assetSizeBytes ?? null,
        isPublic: input.isPublic ?? false,
        capturedAt: input.capturedAt ?? now,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return created;
  } catch (error) {
    if (getPgErrorCode(error) === PG_ERROR_CODES.FOREIGN_KEY_VIOLATION) {
      throw notFoundError("Không tìm thấy môn học tương ứng trong workspace.");
    }
    throw error;
  }
}

export async function updateSubjectItemInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  itemId: string,
  patch: UpdateSubjectItemPatch
): Promise<SubjectItem | null> {
  try {
    const rows = await db
      .update(subjectItems)
      .set({
        ...patch,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(subjectItems.id, itemId),
          eq(subjectItems.workspaceId, workspaceId)
        )
      )
      .returning();

    return rows[0] ?? null;
  } catch (error) {
    if (getPgErrorCode(error) === PG_ERROR_CODES.FOREIGN_KEY_VIOLATION) {
      throw notFoundError("Không tìm thấy môn học tương ứng trong workspace.");
    }
    throw error;
  }
}

export async function hasSubjectItemWithAssetKeyInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  assetKey: string
): Promise<boolean> {
  const rows = await db
    .select({ id: subjectItems.id })
    .from(subjectItems)
    .where(
      and(
        eq(subjectItems.workspaceId, workspaceId),
        eq(subjectItems.assetKey, assetKey)
      )
    )
    .limit(1);

  return Boolean(rows[0]);
}

export async function deleteSubjectItemInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  itemId: string
): Promise<{
  deletedId: string;
  assetKey: string | null;
  assetSizeBytes: number | null;
} | null> {
  const rows = await db
    .delete(subjectItems)
    .where(
      and(
        eq(subjectItems.id, itemId),
        eq(subjectItems.workspaceId, workspaceId)
      )
    )
    .returning({
      id: subjectItems.id,
      assetKey: subjectItems.assetKey,
      assetSizeBytes: subjectItems.assetSizeBytes,
    });

  if (!rows[0]) return null;
  return {
    deletedId: rows[0].id,
    assetKey: rows[0].assetKey,
    assetSizeBytes: rows[0].assetSizeBytes,
  };
}
