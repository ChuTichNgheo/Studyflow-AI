import { z } from "zod";
import { getPgDb } from "@/db/pg";
import {
  analyzeAndSaveSubjectImage,
  type SubjectItemCategory,
} from "@/lib/ai/subject-vault";
import { notFoundError, validationError } from "@/lib/http/errors";
import { assertUuidParam, parseJsonBody } from "@/lib/http/request";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import {
  MAX_UPLOAD_PDF_BYTES,
  MAX_UPLOAD_RAW_BYTES,
  assertRawUploadSize,
} from "@/lib/storage/media-validator";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import {
  createSubjectItemInWorkspace,
  listSubjectItemsByWorkspace,
  toSubjectItemDTO,
} from "@/server/repositories/subject-items.repository";
import { getSubjectByIdInWorkspace } from "@/server/repositories/subjects.repository";

const ROUTE = "/api/subjects/items";
const VALID_CATEGORIES = [
  "bonus_point",
  "board_note",
  "homework",
  "exam_score",
  "resource",
] as const;

const listQuerySchema = z.object({
  subjectId: z.string().uuid().optional(),
  category: z.enum(VALID_CATEGORIES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

const createManualItemSchema = z
  .object({
    subjectId: z.string().uuid("Mã môn học không hợp lệ."),
    category: z.enum(VALID_CATEGORIES).default("resource"),
    title: z.string().trim().min(1).max(140),
    note: z.string().max(600).nullable().optional(),
    scoreValue: z.string().max(30).nullable().optional(),
    tags: z.array(z.string().max(40)).max(8).optional(),
  })
  .strict();

export async function GET(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const { searchParams } = new URL(request.url);
    const parsed = listQuerySchema.safeParse({
      subjectId: searchParams.get("subjectId") || undefined,
      category: searchParams.get("category") || undefined,
      limit: searchParams.get("limit") || undefined,
      offset: searchParams.get("offset") || undefined,
    });
    if (!parsed.success) {
      throw validationError(
        "Tham số truy vấn danh sách minh chứng không hợp lệ.",
        parsed.error.flatten()
      );
    }

    const pgDb = getPgDb();
    const rows = await listSubjectItemsByWorkspace(pgDb, ctx.workspaceId, {
      subjectId: parsed.data.subjectId,
      category: parsed.data.category,
      limit: parsed.data.limit,
      offset: parsed.data.offset,
    });

    logEvent({
      level: "info",
      requestId,
      route: `GET ${ROUTE}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse(
      { items: rows.map(toSubjectItemDTO) },
      {
        requestId,
        meta: {
          pagination: {
            limit: parsed.data.limit,
            offset: parsed.data.offset,
            count: rows.length,
          },
        },
      }
    );
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `GET ${ROUTE}`,
      startedAtMs,
    });
  }
}

export async function POST(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const pgDb = getPgDb();
    const contentType = request.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      const rawSubjectId =
        String(formData.get("subjectId") || "").trim() || null;
      const rawCategory = String(formData.get("category") || "").trim();
      const title = String(formData.get("title") || "").trim() || null;
      const note = String(formData.get("note") || "").trim();
      const scoreValue =
        String(formData.get("scoreValue") || "").trim() || null;

      if (!(file instanceof File)) {
        throw validationError(
          "Vui lòng chọn tệp ảnh (PNG, JPG, WEBP) hoặc tài liệu PDF hợp lệ."
        );
      }
      const isLikelyPdf =
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf");
      assertRawUploadSize(
        file.size,
        isLikelyPdf ? MAX_UPLOAD_PDF_BYTES : MAX_UPLOAD_RAW_BYTES
      );
      if (rawSubjectId) {
        assertUuidParam(rawSubjectId, "Không tìm thấy môn học tương ứng.");
      }

      const explicitCategory = (
        VALID_CATEGORIES as readonly string[]
      ).includes(rawCategory)
        ? (rawCategory as SubjectItemCategory)
        : null;

      const saved = await analyzeAndSaveSubjectImage(pgDb, ctx, {
        file,
        userInstruction:
          note ||
          title ||
          (isLikelyPdf
            ? "Lưu tài liệu PDF môn học"
            : "Lưu ảnh minh chứng môn học"),
        explicitSubjectId: rawSubjectId,
        explicitCategory,
        explicitTitle: title,
        explicitScoreValue: scoreValue,
      });

      logEvent({
        level: "info",
        requestId,
        route: `POST ${ROUTE}`,
        userId: ctx.userId,
        workspaceId: ctx.workspaceId,
        status: 201,
        modelId: saved.usedModelId ?? undefined,
        fallbackUsed: saved.fallbackUsed,
        latencyMs: Date.now() - startedAtMs,
      });

      return okResponse(saved, {
        requestId,
        status: 201,
        meta: { quota: saved.quota ?? null },
      });
    }

    const body = await parseJsonBody(request);
    const parsed = createManualItemSchema.safeParse(body);
    if (!parsed.success) {
      throw validationError(
        "Dữ liệu mục lưu không hợp lệ.",
        parsed.error.flatten()
      );
    }

    const subj = await getSubjectByIdInWorkspace(
      pgDb,
      ctx.workspaceId,
      parsed.data.subjectId
    );
    if (!subj) {
      throw notFoundError("Không tìm thấy môn học tương ứng.");
    }

    const created = await createSubjectItemInWorkspace(
      pgDb,
      ctx.workspaceId,
      ctx.userId,
      {
        subjectId: subj.id,
        category: parsed.data.category,
        title: parsed.data.title,
        note: parsed.data.note ?? null,
        aiSummary: parsed.data.note || parsed.data.title,
        scoreValue: parsed.data.scoreValue ?? null,
        tags: parsed.data.tags ?? [],
        assetKey: null,
      }
    );

    logEvent({
      level: "info",
      requestId,
      route: `POST ${ROUTE}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 201,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse(
      {
        subject: subj,
        item: toSubjectItemDTO(created),
      },
      { requestId, status: 201 }
    );
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `POST ${ROUTE}`,
      startedAtMs,
    });
  }
}
