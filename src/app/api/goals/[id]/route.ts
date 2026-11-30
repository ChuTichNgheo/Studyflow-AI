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
  deleteGoalInWorkspace,
  getGoalByIdInWorkspace,
  updateGoalInWorkspace,
} from "@/server/repositories/goals.repository";

const patchGoalSchema = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    deadlineAt: z.union([z.number().int().positive(), z.string().datetime()]).optional(),
    priority: z.enum(["high", "medium", "low"]).optional(),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
    status: z.enum(["active", "completed", "at_risk", "archived"]).optional(),
  })
  .strict();

function serializeGoal(g: {
  id: string;
  title: string;
  description: string | null;
  deadlineAt: Date;
  priority: "high" | "medium" | "low";
  color: string;
  status: "active" | "completed" | "at_risk" | "archived";
  createdAt: Date;
}) {
  return {
    id: g.id,
    title: g.title,
    description: g.description,
    deadlineAt: g.deadlineAt.getTime(),
    priority: g.priority,
    color: g.color,
    status: g.status,
    createdAt: g.createdAt.getTime(),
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
    const id = assertUuidParam(rawId, "Không tìm thấy mục tiêu.");

    const goal = await getGoalByIdInWorkspace(getPgDb(), ctx.workspaceId, id);
    if (!goal) throw notFoundError("Không tìm thấy mục tiêu.");

    return okResponse(
      { goal: serializeGoal(goal) },
      { requestId: ctx.requestId }
    );
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "GET /api/goals/[id]",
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
    const id = assertUuidParam(rawId, "Không tìm thấy mục tiêu.");
    const parsed = patchGoalSchema.parse(await parseJsonBody(request));

    const updated = await updateGoalInWorkspace(getPgDb(), ctx.workspaceId, id, {
      ...(parsed.title !== undefined ? { title: parsed.title } : {}),
      ...(parsed.description !== undefined
        ? { description: parsed.description }
        : {}),
      ...(parsed.deadlineAt !== undefined
        ? { deadlineAt: new Date(parsed.deadlineAt) }
        : {}),
      ...(parsed.priority !== undefined ? { priority: parsed.priority } : {}),
      ...(parsed.color !== undefined ? { color: parsed.color } : {}),
      ...(parsed.status !== undefined ? { status: parsed.status } : {}),
    });

    if (!updated) throw notFoundError("Không tìm thấy mục tiêu.");

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "PATCH /api/goals/[id]",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 200,
    });
    return okResponse(
      { goal: serializeGoal(updated) },
      { requestId: ctx.requestId }
    );
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "PATCH /api/goals/[id]",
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
    const id = assertUuidParam(rawId, "Không tìm thấy mục tiêu.");

    const deleted = await deleteGoalInWorkspace(getPgDb(), ctx.workspaceId, id);
    if (!deleted) throw notFoundError("Không tìm thấy mục tiêu.");

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "DELETE /api/goals/[id]",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 200,
    });
    return okResponse({ deletedId: deleted.id }, { requestId: ctx.requestId });
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "DELETE /api/goals/[id]",
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}
