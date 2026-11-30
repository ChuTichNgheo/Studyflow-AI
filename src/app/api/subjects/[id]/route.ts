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
  deleteSubjectInWorkspace,
  getSubjectByIdInWorkspace,
  updateSubjectInWorkspace,
} from "@/server/repositories/subjects.repository";
import { deleteWorkspaceAssetsAndReleaseQuota } from "@/server/services/media.service";

const patchSubjectSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    code: z.string().trim().max(30).nullable().optional(),
    lecturer: z.string().trim().max(80).nullable().optional(),
    room: z.string().trim().max(50).nullable().optional(),
    credits: z.number().int().min(0).max(30).nullable().optional(),
    semester: z.string().trim().min(2).max(40).optional(),
    status: z.enum(["active", "completed", "archived"]).optional(),
    finalScore10: z.number().min(0).max(10).nullable().optional(),
    categoryGroup: z
      .enum(["general", "foundation", "major", "elective"])
      .optional(),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
    notes: z.string().max(500).nullable().optional(),
    isPublic: z.boolean().optional(),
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
    const id = assertUuidParam(rawId, "Không tìm thấy môn học.");
    const subject = await getSubjectByIdInWorkspace(
      getPgDb(),
      ctx.workspaceId,
      id
    );
    if (!subject) throw notFoundError("Không tìm thấy môn học.");

    return okResponse(
      { subject: { ...subject, createdAt: subject.createdAt.getTime() } },
      { requestId: ctx.requestId }
    );
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "GET /api/subjects/[id]",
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
    const id = assertUuidParam(rawId, "Không tìm thấy môn học.");
    const parsed = patchSubjectSchema.parse(await parseJsonBody(request));

    const updated = await updateSubjectInWorkspace(
      getPgDb(),
      ctx.workspaceId,
      id,
      parsed
    );
    if (!updated) throw notFoundError("Không tìm thấy môn học.");

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "PATCH /api/subjects/[id]",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 200,
    });
    return okResponse(
      { subject: { ...updated, createdAt: updated.createdAt.getTime() } },
      { requestId: ctx.requestId }
    );
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "PATCH /api/subjects/[id]",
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
    const id = assertUuidParam(rawId, "Không tìm thấy môn học.");

    const pgDb = getPgDb();
    const deleted = await deleteSubjectInWorkspace(
      pgDb,
      ctx.workspaceId,
      id
    );
    if (!deleted) throw notFoundError("Không tìm thấy môn học.");

    if (deleted.assets.length > 0) {
      await deleteWorkspaceAssetsAndReleaseQuota(
        pgDb,
        ctx.workspaceId,
        deleted.assets,
        ctx.requestId
      );
    }

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "DELETE /api/subjects/[id]",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 200,
    });
    return okResponse(
      { deletedId: deleted.deletedId },
      { requestId: ctx.requestId }
    );
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "DELETE /api/subjects/[id]",
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}
