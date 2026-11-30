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
  deleteSessionAndSyncParentsInWorkspace,
  getSessionByIdInWorkspace,
  updateSessionAndSyncParentsInWorkspace,
} from "@/server/repositories/sessions.repository";

const patchSessionSchema = z
  .object({
    status: z
      .enum(["scheduled", "completed", "missed", "rescheduled"])
      .optional(),
    startAt: z.number().int().positive().optional(),
    endAt: z.number().int().positive().optional(),
  })
  .strict();

function serializeSession(s: {
  id: string;
  taskId: string;
  goalId: string;
  startAt: Date;
  endAt: Date;
  status: "scheduled" | "completed" | "missed" | "rescheduled";
  aiMotivationNote: string | null;
  rescheduleCount: number;
}) {
  return {
    id: s.id,
    taskId: s.taskId,
    goalId: s.goalId,
    startAt: s.startAt.getTime(),
    endAt: s.endAt.getTime(),
    status: s.status,
    aiMotivationNote: s.aiMotivationNote,
    rescheduleCount: s.rescheduleCount,
  };
}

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
    const id = assertUuidParam(rawId, "Không tìm thấy phiên học.");
    const session = await getSessionByIdInWorkspace(
      getPgDb(),
      ctx.workspaceId,
      id
    );
    if (!session) throw notFoundError("Không tìm thấy phiên học.");

    return okResponse(
      { session: serializeSession(session) },
      { requestId: ctx.requestId }
    );
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "GET /api/sessions/[id]",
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
    const id = assertUuidParam(rawId, "Không tìm thấy phiên học.");
    const parsed = patchSessionSchema.parse(await parseJsonBody(request));

    const updated = await updateSessionAndSyncParentsInWorkspace(
      getPgDb(),
      ctx.workspaceId,
      id,
      {
        ...(parsed.status ? { status: parsed.status } : {}),
        ...(parsed.startAt !== undefined
          ? { startAt: new Date(parsed.startAt) }
          : {}),
        ...(parsed.endAt !== undefined ? { endAt: new Date(parsed.endAt) } : {}),
      }
    );

    if (!updated) throw notFoundError("Không tìm thấy phiên học.");

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "PATCH /api/sessions/[id]",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 200,
    });
    return okResponse(
      { session: serializeSession(updated) },
      { requestId: ctx.requestId }
    );
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "PATCH /api/sessions/[id]",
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
    const id = assertUuidParam(rawId, "Không tìm thấy phiên học.");

    const deleted = await deleteSessionAndSyncParentsInWorkspace(
      getPgDb(),
      ctx.workspaceId,
      id
    );
    if (!deleted) throw notFoundError("Không tìm thấy phiên học.");

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "DELETE /api/sessions/[id]",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 200,
    });
    return okResponse({ deletedId: deleted.id }, { requestId: ctx.requestId });
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "DELETE /api/sessions/[id]",
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}
