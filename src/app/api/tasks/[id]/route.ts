import { z } from "zod";
import { getPgDb } from "@/db/pg";
import { notFoundError } from "@/lib/http/errors";
import { assertUuidParam, parseJsonBody } from "@/lib/http/request";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import {
  deleteTaskInWorkspace,
  getTaskByIdInWorkspace,
  updateTaskInWorkspace,
} from "@/server/repositories/tasks.repository";

const patchTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    estimatedMinutes: z.number().int().min(1).max(2400).optional(),
    orderIndex: z.number().int().min(0).max(1000).optional(),
    difficulty: z.enum(["easy", "medium", "hard"]).optional(),
    status: z.enum(["todo", "in_progress", "done"]).optional(),
  })
  .strict();

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);
  let userId: string | undefined;
  let workspaceId: string | undefined;

  try {
    const ctx = await requireWorkspaceContext(request);
    userId = ctx.userId;
    workspaceId = ctx.workspaceId;

    const { id: rawId } = await context.params;
    const id = assertUuidParam(rawId, "Không tìm thấy đầu việc.");
    const task = await getTaskByIdInWorkspace(getPgDb(), ctx.workspaceId, id);
    if (!task) throw notFoundError("Không tìm thấy đầu việc.");

    return okResponse({ task }, { requestId: ctx.requestId });
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "GET /api/tasks/[id]",
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);
  let userId: string | undefined;
  let workspaceId: string | undefined;

  try {
    const ctx = await requireWorkspaceContext(request);
    userId = ctx.userId;
    workspaceId = ctx.workspaceId;

    const { id: rawId } = await context.params;
    const id = assertUuidParam(rawId, "Không tìm thấy đầu việc.");
    const parsed = patchTaskSchema.parse(await parseJsonBody(request));

    const updated = await updateTaskInWorkspace(
      getPgDb(),
      ctx.workspaceId,
      id,
      parsed
    );
    if (!updated) throw notFoundError("Không tìm thấy đầu việc.");

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "PATCH /api/tasks/[id]",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 200,
    });
    return okResponse({ task: updated }, { requestId: ctx.requestId });
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "PATCH /api/tasks/[id]",
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);
  let userId: string | undefined;
  let workspaceId: string | undefined;

  try {
    const ctx = await requireWorkspaceContext(request);
    userId = ctx.userId;
    workspaceId = ctx.workspaceId;

    const { id: rawId } = await context.params;
    const id = assertUuidParam(rawId, "Không tìm thấy đầu việc.");

    const deleted = await deleteTaskInWorkspace(getPgDb(), ctx.workspaceId, id);
    if (!deleted) throw notFoundError("Không tìm thấy đầu việc.");

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "DELETE /api/tasks/[id]",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 200,
    });
    return okResponse({ deletedId: deleted.id }, { requestId: ctx.requestId });
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "DELETE /api/tasks/[id]",
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}
