import { z } from "zod";
import { getPlanWorkspaceLimit } from "@/config/ai-plans";
import { getPgDb } from "@/db/pg";
import { WORKSPACE_PERSONAS } from "@/db/pg/schema";
import { validationError } from "@/lib/http/errors";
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
  listUserWorkspaces,
  toWorkspaceSummaryDTO,
} from "@/server/repositories/workspaces.repository";
import { createWorkspaceWithLimitCheck } from "@/server/services/workspace.service";

const createWorkspaceSchema = z
  .object({
    name: z.string().trim().min(2, "Tên tối thiểu 2 ký tự.").max(80),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(
        /^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/,
        "Slug chỉ gồm chữ thường, số và dấu gạch ngang (3–50 ký tự)."
      )
      .optional(),
    persona: z.enum(WORKSPACE_PERSONAS).default("student"),
    timezone: z.string().trim().min(3).max(64).default("Asia/Ho_Chi_Minh"),
    switchToNew: z.boolean().default(true),
  })
  .strict();

export async function GET(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);

  try {
    const ctx = await requireWorkspaceContext(request);
    const items = await listUserWorkspaces(getPgDb(), ctx.userId);

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "GET /api/workspaces",
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse(
      {
        activeWorkspaceId: ctx.workspaceId,
        maxWorkspaces: getPlanWorkspaceLimit(ctx.plan),
        workspaces: items.map(toWorkspaceSummaryDTO),
      },
      { requestId: ctx.requestId }
    );
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "GET /api/workspaces",
      startedAtMs,
    });
  }
}

export async function POST(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);

  try {
    const ctx = await requireWorkspaceContext(request);
    const body = await parseJsonBody(request);
    const parsed = createWorkspaceSchema.safeParse(body);
    if (!parsed.success) {
      throw validationError(
        "Thông tin tạo không gian làm việc không hợp lệ.",
        parsed.error.flatten()
      );
    }

    const result = await createWorkspaceWithLimitCheck(getPgDb(), ctx, {
      name: parsed.data.name,
      slug: parsed.data.slug,
      persona: parsed.data.persona,
      timezone: parsed.data.timezone,
    });

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "POST /api/workspaces",
      userId: ctx.userId,
      workspaceId: result.workspace.id,
      status: 201,
      latencyMs: Date.now() - startedAtMs,
    });

    const res = okResponse(
      {
        ...result.workspace,
        workspace: result.workspace,
        workspaces: result.workspaces,
        maxWorkspaces: result.maxWorkspaces,
      },
      { status: 201, requestId: ctx.requestId }
    );

    if (parsed.data.switchToNew) {
      res.cookies.set(
        ACTIVE_WORKSPACE_COOKIE,
        result.workspace.id,
        buildWorkspaceCookieOptions()
      );
    }

    return res;
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "POST /api/workspaces",
      startedAtMs,
    });
  }
}
