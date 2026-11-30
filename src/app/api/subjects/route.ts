import { z } from "zod";
import { getPgDb } from "@/db/pg";
import { validationError } from "@/lib/http/errors";
import { parseJsonBody } from "@/lib/http/request";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import {
  archiveSemesterInWorkspace,
  createSubjectInWorkspace,
  listSubjectsWithItemsByWorkspace,
  syncSubjectsFromTimetableInWorkspace,
} from "@/server/repositories/subjects.repository";

const createSubjectSchema = z
  .object({
    action: z
      .enum(["create", "sync_from_timetable", "archive_semester"])
      .default("create"),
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

export async function GET(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);
  let userId: string | undefined;
  let workspaceId: string | undefined;

  try {
    const ctx = await requireWorkspaceContext(request);
    userId = ctx.userId;
    workspaceId = ctx.workspaceId;

    const subjects = await listSubjectsWithItemsByWorkspace(
      getPgDb(),
      ctx.workspaceId
    );
    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "GET /api/subjects",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 200,
    });
    return okResponse({ subjects }, { requestId: ctx.requestId });
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "GET /api/subjects",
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

    const parsed = createSubjectSchema.parse(await parseJsonBody(request));
    const db = getPgDb();

    if (parsed.action === "sync_from_timetable") {
      const { createdCount } = await syncSubjectsFromTimetableInWorkspace(
        db,
        ctx.workspaceId,
        ctx.userId
      );
      logEvent({
        level: "info",
        requestId: ctx.requestId,
        route: "POST /api/subjects (sync_from_timetable)",
        userId,
        workspaceId,
        latencyMs: Date.now() - startedAtMs,
        status: 200,
      });
      return okResponse(
        {
          synced: true,
          createdCount,
          message:
            createdCount > 0
              ? `Đã đồng bộ thêm ${createdCount} môn học mới từ Thời khóa biểu!`
              : "Toàn bộ các môn trong Thời khóa biểu đã có sẵn trong danh sách.",
        },
        { requestId: ctx.requestId }
      );
    }

    if (parsed.action === "archive_semester") {
      const targetSemester = parsed.semester?.trim();
      if (!targetSemester) {
        throw validationError("Vui lòng chọn học kỳ cần kết thúc.");
      }

      const { updatedCount } = await archiveSemesterInWorkspace(
        db,
        ctx.workspaceId,
        targetSemester
      );
      logEvent({
        level: "info",
        requestId: ctx.requestId,
        route: "POST /api/subjects (archive_semester)",
        userId,
        workspaceId,
        latencyMs: Date.now() - startedAtMs,
        status: 200,
      });
      return okResponse(
        {
          archived: true,
          semester: targetSemester,
          updatedCount,
          message:
            updatedCount > 0
              ? `Đã kết thúc ${targetSemester} (${updatedCount} môn chuyển sang Đã hoàn thành — dữ liệu & điểm vẫn được lưu giữ nguyên vẹn!).`
              : `Tất cả môn trong ${targetSemester} đã được đóng gói trước đó.`,
        },
        { requestId: ctx.requestId }
      );
    }

    if (!parsed.name) {
      throw validationError("Vui lòng nhập tên môn học.");
    }

    const created = await createSubjectInWorkspace(
      db,
      ctx.workspaceId,
      ctx.userId,
      {
        name: parsed.name,
        code: parsed.code ?? null,
        lecturer: parsed.lecturer ?? null,
        room: parsed.room ?? null,
        credits: parsed.credits ?? 3,
        semester: parsed.semester,
        status: parsed.status,
        finalScore10: parsed.finalScore10 ?? null,
        categoryGroup: parsed.categoryGroup,
        color: parsed.color,
        notes: parsed.notes ?? null,
        isPublic: parsed.isPublic,
      }
    );

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "POST /api/subjects",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 201,
    });
    return okResponse(
      { subject: { ...created, createdAt: created.createdAt.getTime() } },
      { status: 201, requestId: ctx.requestId }
    );
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "POST /api/subjects",
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}
