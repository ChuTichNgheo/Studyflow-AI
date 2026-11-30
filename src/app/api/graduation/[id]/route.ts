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
  toGraduationMilestoneDTO,
  updateGraduationMilestoneInWorkspace,
} from "@/server/repositories/graduation.repository";

const ROUTE = "/api/graduation/[id]";

const patchMilestoneSchema = z
  .object({
    status: z.enum(["not_started", "in_progress", "completed"]).optional(),
    currentValue: z.number().min(0).max(10000).optional(),
    targetValue: z.number().min(1).max(10000).optional(),
    unit: z.string().trim().min(1).max(40).optional(),
    deadlineDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    notes: z.string().max(600).nullable().optional(),
    isPublic: z.boolean().optional(),
  })
  .strict();

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const { id } = await context.params;
    assertUuidParam(id, "Không tìm thấy mốc chuẩn đầu ra.");

    const body = await parseJsonBody(request);
    const parsed = patchMilestoneSchema.safeParse(body);
    if (!parsed.success) {
      throw validationError(
        "Dữ liệu cập nhật không hợp lệ.",
        parsed.error.flatten()
      );
    }

    const updated = await updateGraduationMilestoneInWorkspace(
      getPgDb(),
      ctx.workspaceId,
      id,
      parsed.data
    );
    if (!updated) {
      throw notFoundError("Không tìm thấy mốc chuẩn đầu ra.");
    }

    logEvent({
      level: "info",
      requestId,
      route: `PATCH ${ROUTE}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse(
      { milestone: toGraduationMilestoneDTO(updated) },
      { requestId }
    );
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `PATCH ${ROUTE}`,
      startedAtMs,
    });
  }
}
