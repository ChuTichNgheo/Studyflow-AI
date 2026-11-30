import { z } from "zod";
import { getPgDb } from "@/db/pg";
import { WORKSPACE_PERSONAS } from "@/db/pg/schema";
import { notFoundError, validationError } from "@/lib/http/errors";
import { parseJsonBody } from "@/lib/http/request";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import {
  ACTIVE_WORKSPACE_COOKIE,
  buildWorkspaceCookieOptions,
  requireWorkspaceContext,
} from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import {
  deleteWorkspaceWithCleanup,
  updateWorkspaceSettings,
} from "@/server/services/workspace.service";

const uuidSchema = z.string().uuid();

const updateWorkspaceSchema = z
  .object({
    name: z.string().trim().min(2, "Tên tối thiểu 2 ký tự.").max(80).optional(),
    persona: z.enum(WORKSPACE_PERSONAS).optional(),
    timezone: z.string().trim().min(3).max(64).optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.name !== undefined ||
      data.persona !== undefined ||
      data.timezone !== undefined,
    { message: "Cần ít nhất một trường để cập nhật." }
  );

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);

  try {
    const ctx = await requireWorkspaceContext(request);
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      throw notFoundError("Không tìm thấy không gian làm việc yêu cầu.");
    }

    const body = await parseJsonBody(request);
    const parsed = updateWorkspaceSchema.safeParse(body);
    if (!parsed.success) {
      throw validationError(
        "Dữ liệu cập nhật không gian làm việc không hợp lệ.",
        parsed.error.flatten()
      );
    }

    const result = await updateWorkspaceSettings(
      getPgDb(),
      ctx,
      id,
      parsed.data
    );

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "PATCH /api/workspaces/[id]",
      userId: ctx.userId,
      workspaceId: result.workspace.id,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse(result, { requestId: ctx.requestId });
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "PATCH /api/workspaces/[id]",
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

  try {
    const ctx = await requireWorkspaceContext(request);
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      throw notFoundError("Không tìm thấy không gian làm việc yêu cầu.");
    }

    const result = await deleteWorkspaceWithCleanup(getPgDb(), ctx, id);

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "DELETE /api/workspaces/[id]",
      userId: ctx.userId,
      workspaceId: result.fallbackWorkspace.id,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    const res = okResponse(result, { requestId: ctx.requestId });
    if (ctx.workspaceId === id) {
      res.cookies.set(
        ACTIVE_WORKSPACE_COOKIE,
        result.fallbackWorkspace.id,
        buildWorkspaceCookieOptions()
      );
    }
    return res;
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "DELETE /api/workspaces/[id]",
      startedAtMs,
    });
  }
}
