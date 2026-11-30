import { z } from "zod";
import { getPgDb } from "@/db/pg";
import { assertUuidParam, parseJsonBody } from "@/lib/http/request";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import {
  createTaskInWorkspace,
  listTasksByWorkspace,
} from "@/server/repositories/tasks.repository";

const statusQuerySchema = z.enum(["todo", "in_progress", "done"]).optional();

const createTaskSchema = z
  .object({
    goalId: z.string().uuid(),
    title: z.string().trim().min(1).max(160),
    description: z.string().trim().max(1000).nullable().optional(),
    estimatedMinutes: z.number().int().min(1).max(2400),
    orderIndex: z.number().int().min(0).max(1000).default(0),
    difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
    status: z.enum(["todo", "in_progress", "done"]).default("todo"),
  })
  .strict();

export async function GET(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);
  let userId: string | undefined;
  let workspaceId: string | undefined;

  try {
    const ctx = await requireWorkspaceContext(request);
    userId = ctx.userId;
    workspaceId = ctx.workspaceId;

    const { searchParams } = new URL(request.url);
    const rawGoalId = searchParams.get("goalId");
    const goalId = rawGoalId
      ? assertUuidParam(rawGoalId, "Không tìm thấy mục tiêu.")
      : undefined;
    const status = statusQuerySchema.parse(searchParams.get("status") ?? undefined);

    const rows = await listTasksByWorkspace(getPgDb(), ctx.workspaceId, {
      goalId,
      status,
    });
    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "GET /api/tasks",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 200,
    });
    return okResponse({ tasks: rows }, { requestId: ctx.requestId });
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "GET /api/tasks",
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

    const parsed = createTaskSchema.parse(await parseJsonBody(request));
    const task = await createTaskInWorkspace(
      getPgDb(),
      ctx.workspaceId,
      ctx.userId,
      parsed
    );

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "POST /api/tasks",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 201,
    });
    return okResponse({ task }, { status: 201, requestId: ctx.requestId });
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "POST /api/tasks",
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}
