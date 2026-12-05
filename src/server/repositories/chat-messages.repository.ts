import { and, desc, eq, lt } from "drizzle-orm";
import type { PgExecutor } from "@/db/pg";
import { chatMessages, type ChatMessage } from "@/db/pg/schema";
import type { ChatMessageDTO, ToolResultDTO } from "@/types/studyflow";

export interface StoredChatToolMeta {
  usedModelId?: string;
  attachedImageUrl?: string | null;
  attachedFileMime?: string | null;
  attachedFileName?: string | null;
  toolResults?: ToolResultDTO[];
}

export interface InsertChatMessageInput {
  id?: string;
  role: "user" | "assistant" | "tool";
  content: string;
  toolCalls?: Record<string, unknown> | null;
  createdAt?: Date;
}

export interface ListChatMessagesOptions {
  limit?: number;
  beforeCreatedAt?: Date;
}

export function extractChatToolMeta(
  raw: Record<string, unknown> | null | undefined
): StoredChatToolMeta {
  if (!raw || typeof raw !== "object") return {};
  return {
    usedModelId:
      typeof raw.usedModelId === "string" ? raw.usedModelId : undefined,
    attachedImageUrl:
      typeof raw.attachedImageUrl === "string" ? raw.attachedImageUrl : null,
    attachedFileMime:
      typeof raw.attachedFileMime === "string" ? raw.attachedFileMime : null,
    attachedFileName:
      typeof raw.attachedFileName === "string" ? raw.attachedFileName : null,
    toolResults: Array.isArray(raw.toolResults)
      ? (raw.toolResults as ToolResultDTO[])
      : [],
  };
}

export function toChatMessageDTO(row: ChatMessage): ChatMessageDTO {
  const meta = extractChatToolMeta(row.toolCalls);
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    createdAt: row.createdAt.getTime(),
    usedModelId: meta.usedModelId ?? null,
    attachedImageUrl: meta.attachedImageUrl ?? null,
    attachedFileMime: meta.attachedFileMime ?? null,
    attachedFileName: meta.attachedFileName ?? null,
    toolResults: meta.toolResults ?? [],
  };
}

/**
 * Trả danh sách tin nhắn gần nhất trong workspace theo thứ tự thời gian tăng dần
 * (hỗ trợ cursor-based pagination theo `beforeCreatedAt`, tối đa 100 bản ghi/lần).
 */
export async function listChatMessagesByWorkspace(
  db: PgExecutor,
  workspaceId: string,
  options?: ListChatMessagesOptions
): Promise<{ rows: ChatMessage[]; hasMore: boolean; nextCursor: number | null }> {
  const safeLimit = Math.min(Math.max(1, options?.limit ?? 50), 100);
  const conditions = [eq(chatMessages.workspaceId, workspaceId)];

  if (options?.beforeCreatedAt) {
    conditions.push(lt(chatMessages.createdAt, options.beforeCreatedAt));
  }

  const fetchedDesc = await db
    .select()
    .from(chatMessages)
    .where(and(...conditions))
    .orderBy(desc(chatMessages.createdAt))
    .limit(safeLimit + 1);

  const hasMore = fetchedDesc.length > safeLimit;
  const pageDesc = hasMore ? fetchedDesc.slice(0, safeLimit) : fetchedDesc;
  const chronological = [...pageDesc].reverse();
  const nextCursor =
    hasMore && chronological.length > 0
      ? chronological[0].createdAt.getTime()
      : null;

  return { rows: chronological, hasMore, nextCursor };
}

export async function listRecentChatMessagesByWorkspace(
  db: PgExecutor,
  workspaceId: string,
  limit = 10
): Promise<ChatMessage[]> {
  const { rows } = await listChatMessagesByWorkspace(db, workspaceId, {
    limit,
  });
  return rows;
}

export async function insertChatMessageInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  userId: string,
  input: InsertChatMessageInput
): Promise<ChatMessage> {
  const [created] = await db
    .insert(chatMessages)
    .values({
      ...(input.id ? { id: input.id } : {}),
      userId,
      workspaceId,
      role: input.role,
      content: input.content,
      toolCalls: input.toolCalls ?? null,
      ...(input.createdAt ? { createdAt: input.createdAt } : {}),
    })
    .returning();

  return created;
}

export async function clearChatMessagesInWorkspace(
  db: PgExecutor,
  workspaceId: string
): Promise<{ deletedCount: number }> {
  const deleted = await db
    .delete(chatMessages)
    .where(eq(chatMessages.workspaceId, workspaceId))
    .returning({ id: chatMessages.id });

  return { deletedCount: deleted.length };
}
