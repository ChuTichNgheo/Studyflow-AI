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
  deleteSubjectItemInWorkspace,
  getSubjectItemByIdInWorkspace,
  toSubjectItemDTO,
  updateSubjectItemInWorkspace,
} from "@/server/repositories/subject-items.repository";
import { deleteWorkspaceAssetsAndReleaseQuota } from "@/server/services/media.service";

const ROUTE = "/api/subjects/items/[id]";

const patchItemSchema = z
  .object({
    subjectId: z.string().uuid().optional(),
    category: z
      .enum(["bonus_point", "board_note", "homework", "exam_score", "resource"])
      .optional(),
    title: z.string().trim().min(1).max(140).optional(),
    note: z.string().max(600).nullable().optional(),
    scoreValue: z.string().max(30).nullable().optional(),
    isPublic: z.boolean().optional(),
  })
  .strict();

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const { id } = await context.params;
    assertUuidParam(id, "Không tìm thấy mục đã lưu.");

    const existing = await getSubjectItemByIdInWorkspace(
      getPgDb(),
      ctx.workspaceId,
      id
    );
    if (!existing) {
      throw notFoundError("Không tìm thấy mục đã lưu.");
    }

    logEvent({
      level: "info",
      requestId,
      route: `GET ${ROUTE}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse({ item: toSubjectItemDTO(existing) }, { requestId });
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `GET ${ROUTE}`,
      startedAtMs,
    });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const { id } = await context.params;
    assertUuidParam(id, "Không tìm thấy mục đã lưu.");

    const body = await parseJsonBody(request);
    const parsed = patchItemSchema.safeParse(body);
    if (!parsed.success) {
      throw validationError(
        "Dữ liệu cập nhật không hợp lệ.",
        parsed.error.flatten()
      );
    }

    const updated = await updateSubjectItemInWorkspace(
      getPgDb(),
      ctx.workspaceId,
      id,
      parsed.data
    );
    if (!updated) {
      throw notFoundError("Không tìm thấy mục đã lưu.");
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

    return okResponse({ item: toSubjectItemDTO(updated) }, { requestId });
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `PATCH ${ROUTE}`,
      startedAtMs,
    });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const { id } = await context.params;
    assertUuidParam(id, "Không tìm thấy mục đã lưu.");

    const pgDb = getPgDb();
    const deleted = await deleteSubjectItemInWorkspace(
      pgDb,
      ctx.workspaceId,
      id
    );
    if (!deleted) {
      throw notFoundError("Không tìm thấy mục đã lưu.");
    }

    if (deleted.assetKey) {
      await deleteWorkspaceAssetsAndReleaseQuota(
        pgDb,
        ctx.workspaceId,
        [
          {
            assetKey: deleted.assetKey,
            assetSizeBytes: deleted.assetSizeBytes,
          },
        ],
        requestId
      );
    }

    logEvent({
      level: "info",
      requestId,
      route: `DELETE ${ROUTE}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse({ deletedId: deleted.deletedId }, { requestId });
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `DELETE ${ROUTE}`,
      startedAtMs,
    });
  }
}
