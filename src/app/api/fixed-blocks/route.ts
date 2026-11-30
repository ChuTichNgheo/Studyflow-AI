import { z } from "zod";
import { getPgDb } from "@/db/pg";
import { notFoundError, validationError } from "@/lib/http/errors";
import { assertUuidParam, parseJsonBody } from "@/lib/http/request";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import {
  createFixedBlockInWorkspace,
  deleteFixedBlockInWorkspace,
  listFixedBlocksByWorkspace,
} from "@/server/repositories/fixed-blocks.repository";

const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const createFixedBlockSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    category: z.enum(["class", "work", "personal", "busy_once"]).default("class"),
    isRecurring: z.boolean().default(true),
    dayOfWeek: z.number().int().min(0).max(6).nullable().optional(),
    specificDate: z.string().regex(dateRegex).nullable().optional(),
    startTime: z.string().regex(hhmmRegex, "Định dạng HH:mm"),
    endTime: z.string().regex(hhmmRegex, "Định dạng HH:mm"),
    source: z.enum(["manual", "ocr_timetable", "chat"]).default("manual"),
  })
  .strict()
  .refine(
    (data) =>
      data.isRecurring
        ? data.dayOfWeek !== null && data.dayOfWeek !== undefined
        : Boolean(data.specificDate),
    {
      message:
        "Lịch lặp hàng tuần cần dayOfWeek (0-6); lịch bận đột xuất cần specificDate (YYYY-MM-DD).",
    }
  )
  .refine((data) => data.endTime > data.startTime, {
    message: "Giờ kết thúc phải lớn hơn giờ bắt đầu.",
  });

export async function GET(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);
  let userId: string | undefined;
  let workspaceId: string | undefined;

  try {
    const ctx = await requireWorkspaceContext(request);
    userId = ctx.userId;
    workspaceId = ctx.workspaceId;

    const items = await listFixedBlocksByWorkspace(getPgDb(), ctx.workspaceId);
    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "GET /api/fixed-blocks",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 200,
    });
    return okResponse({ items }, { requestId: ctx.requestId });
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "GET /api/fixed-blocks",
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}

export async function POST(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);
  let userId: string | undefined;
  let workspaceId: string | undefined;

  try {
    const ctx = await requireWorkspaceContext(request);
    userId = ctx.userId;
    workspaceId = ctx.workspaceId;

    const parsed = createFixedBlockSchema.parse(await parseJsonBody(request));
    const item = await createFixedBlockInWorkspace(
      getPgDb(),
      ctx.workspaceId,
      ctx.userId,
      parsed
    );

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "POST /api/fixed-blocks",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 201,
    });
    return okResponse({ item }, { status: 201, requestId: ctx.requestId });
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "POST /api/fixed-blocks",
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}

export async function DELETE(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);
  let userId: string | undefined;
  let workspaceId: string | undefined;

  try {
    const ctx = await requireWorkspaceContext(request);
    userId = ctx.userId;
    workspaceId = ctx.workspaceId;

    const rawId = new URL(request.url).searchParams.get("id");
    if (!rawId) {
      throw validationError("Thiếu tham số id.");
    }
    const id = assertUuidParam(rawId, "Không tìm thấy khung giờ cố định.");

    const deleted = await deleteFixedBlockInWorkspace(
      getPgDb(),
      ctx.workspaceId,
      id
    );
    if (!deleted) {
      throw notFoundError("Không tìm thấy khung giờ cố định.");
    }

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "DELETE /api/fixed-blocks",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 200,
    });
    return okResponse({ deletedId: deleted.id }, { requestId: ctx.requestId });
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "DELETE /api/fixed-blocks",
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}
