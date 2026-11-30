import { z } from "zod";
import { getPgDb } from "@/db/pg";
import { parseJsonBody } from "@/lib/http/request";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import {
  createGoalInWorkspace,
  listGoalsByWorkspace,
} from "@/server/repositories/goals.repository";

const statusQuerySchema = z
  .enum(["active", "completed", "at_risk", "archived"])
  .optional();

const createGoalSchema = z
  .object({
    title: z.string().trim().min(1).max(160),
    description: z.string().trim().max(1000).nullable().optional(),
    deadlineAt: z.union([z.number().int().positive(), z.string().datetime()]),
    priority: z.enum(["high", "medium", "low"]).default("medium"),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
    status: z
      .enum(["active", "completed", "at_risk", "archived"])
      .default("active"),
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

export async function GET(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);
  let userId: string | undefined;
  let workspaceId: string | undefined;

  try {
    const ctx = await requireWorkspaceContext(request);
    userId = ctx.userId;
    workspaceId = ctx.workspaceId;

    const statusParam = new URL(request.url).searchParams.get("status") ?? undefined;
    const status = statusQuerySchema.parse(statusParam);

    const rows = await listGoalsByWorkspace(getPgDb(), ctx.workspaceId, { status });
    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "GET /api/goals",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 200,
    });
    return okResponse(
      { goals: rows.map(serializeGoal) },
      { requestId: ctx.requestId }
    );
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "GET /api/goals",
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

    const parsed = createGoalSchema.parse(await parseJsonBody(request));
    const created = await createGoalInWorkspace(
      getPgDb(),
      ctx.workspaceId,
      ctx.userId,
      {
        title: parsed.title,
        description: parsed.description ?? null,
        deadlineAt: new Date(parsed.deadlineAt),
        priority: parsed.priority,
        color: parsed.color,
        status: parsed.status,
      }
    );

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "POST /api/goals",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 201,
    });
    return okResponse(
      { goal: serializeGoal(created) },
      { status: 201, requestId: ctx.requestId }
    );
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "POST /api/goals",
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}
