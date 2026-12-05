import { generateObject } from "ai";
import { z } from "zod";
import { getPgDb } from "@/db/pg";
import { withModelFallback } from "@/lib/ai/provider";
import { extractCommunityServicePointsFromItems } from "@/lib/graduation/readiness";
import { validationError } from "@/lib/http/errors";
import { parseJsonBody } from "@/lib/http/request";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import {
  MAX_UPLOAD_RAW_BYTES,
  assertRawUploadSize,
} from "@/lib/storage/media-validator";
import { isDrlSubjectName } from "@/lib/subjects/drl";
import { normalizeVietnameseText } from "@/lib/subjects/normalize";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import {
  getOrCreateGraduationMilestonesForWorkspace,
  updateGraduationMilestoneInWorkspace,
} from "@/server/repositories/graduation.repository";
import {
  createSubjectItemInWorkspace,
  listSubjectItemsByWorkspace,
} from "@/server/repositories/subject-items.repository";
import {
  createSubjectInWorkspace,
  findOrCreateSubjectByNameInWorkspace,
  listSubjectsByWorkspace,
  updateSubjectInWorkspace,
} from "@/server/repositories/subjects.repository";
import { runGuardedAiExecution } from "@/server/services/ai-guard.service";

const ROUTE = "/api/lhu/import";

const ocrPvcdSchema = z.object({
  activities: z
    .array(
      z.object({
        title: z.string().min(2).max(120),
        points: z.number().min(1).max(45),
        dateStr: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .optional(),
      })
    )
    .max(40),
});

const ocrGradesSchema = z.object({
  semester: z.string().max(40).optional(),
  subjects: z
    .array(
      z.object({
        code: z.string().max(24).nullable().optional(),
        name: z.string().min(2).max(100),
        credits: z.number().int().min(1).max(12).default(3),
        finalScore10: z.number().min(0).max(10).nullable().optional(),
      })
    )
    .max(40),
});

const commitRequestSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("commit_pvcd"),
      activities: z
        .array(
          z.object({
            title: z.string().trim().min(2).max(120),
            points: z.number().min(1).max(45),
            dateStr: z.string().max(20).nullable().optional(),
            note: z.string().max(400).nullable().optional(),
          })
        )
        .min(1)
        .max(50),
    })
    .strict(),
  z
    .object({
      action: z.literal("commit_grades"),
      semester: z.string().trim().min(2).max(40).default("HK1 2026-2027"),
      subjects: z
        .array(
          z.object({
            code: z.string().trim().max(24).nullable().optional(),
            name: z.string().trim().min(2).max(100),
            credits: z.number().int().min(1).max(12).default(3),
            finalScore10: z.number().min(0).max(10).nullable().optional(),
          })
        )
        .min(1)
        .max(50),
    })
    .strict(),
]);

export async function POST(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const db = getPgDb();
    const contentType = request.headers.get("content-type") || "";

    // =========================================================================
    // NHÁNH 1: OCR ảnh chụp màn hình ME LHU App (Preview-first, chưa ghi DB)
    // =========================================================================
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      const mode = String(formData.get("mode") || "pvcd").trim();

      if (!(file instanceof File)) {
        throw validationError("Vui lòng chọn ảnh chụp màn hình ME LHU.");
      }
      assertRawUploadSize(file.size, MAX_UPLOAD_RAW_BYTES);

      const bytes = new Uint8Array(await file.arrayBuffer());
      const mimeType = file.type.startsWith("image/")
        ? file.type
        : "image/jpeg";

      if (mode === "grades") {
        const guarded = await runGuardedAiExecution(db, ctx, {
          actionType: "ocr_subject_item",
          quotaBucket: "ocr_monthly",
          execute: (runtime) =>
            withModelFallback(
              ["primary", "fast", "vision", "fallback"],
              async (model, _id, _tier, abortSignal) =>
                generateObject({
                  model,
                  schema: ocrGradesSchema,
                  maxRetries: 0,
                  abortSignal,
                  temperature: 0.1,
                  messages: [
                    {
                      role: "user",
                      content: [
                        {
                          type: "text",
                          text: "Đọc ảnh chụp màn hình Bảng điểm từ cổng sinh viên ME LHU (Đại học Lạc Hồng). Trích xuất danh sách học phần gồm: mã môn (nếu có), tên môn tiếng Việt chuẩn, số tín chỉ (1-10), và điểm tổng kết hệ 10 (0-10, null nếu chưa có điểm). Không bịa thêm môn không có trong ảnh.",
                        },
                        {
                          type: "image",
                          image: bytes,
                          mimeType,
                        },
                      ],
                    },
                  ],
                }),
              {
                timeoutMs: 22_000,
                apiKey: runtime.apiKey,
                keySource: runtime.keySource,
              }
            ),
        });

        return okResponse(
          {
            mode: "grades",
            semester: guarded.result.object.semester ?? "HK1 2026-2027",
            subjects: guarded.result.object.subjects,
            usedModelId: guarded.usedModelId,
          },
          { requestId, meta: { quota: guarded.quota } }
        );
      }

      const guarded = await runGuardedAiExecution(db, ctx, {
        actionType: "ocr_subject_item",
        quotaBucket: "ocr_monthly",
        execute: (runtime) =>
          withModelFallback(
            ["primary", "fast", "vision", "fallback"],
            async (model, _id, _tier, abortSignal) =>
              generateObject({
                model,
                schema: ocrPvcdSchema,
                maxRetries: 0,
                abortSignal,
                temperature: 0.1,
                messages: [
                  {
                    role: "user",
                    content: [
                      {
                        type: "text",
                        text: "Đọc ảnh chụp màn hình danh sách hoạt động Kết nối - Phục vụ Cộng đồng (KN-PVCĐ) / Điểm rèn luyện trên ME LHU. Trích xuất từng hoạt động gồm: tên hoạt động, số điểm cộng (1-45; nếu chỉ ghi tham dự không có số lấy 10, hiến máu/khám sức khỏe lấy 20), và ngày diễn ra YYYY-MM-DD nếu có. Không bịa thêm dữ liệu.",
                      },
                      {
                        type: "image",
                        image: bytes,
                        mimeType,
                      },
                    ],
                  },
                ],
              }),
            {
              timeoutMs: 22_000,
              apiKey: runtime.apiKey,
              keySource: runtime.keySource,
            }
          ),
      });

      return okResponse(
        {
          mode: "pvcd",
          activities: guarded.result.object.activities,
          usedModelId: guarded.usedModelId,
        },
        { requestId, meta: { quota: guarded.quota } }
      );
    }

    // =========================================================================
    // NHÁNH 2: Commit dữ liệu đã kiểm tra vào Postgres (chống cộng trùng)
    // =========================================================================
    const body = await parseJsonBody(request);
    const parsed = commitRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw validationError(
        "Dữ liệu đồng bộ ME LHU không hợp lệ.",
        parsed.error.flatten()
      );
    }

    if (parsed.data.action === "commit_pvcd") {
      const allSubjects = await listSubjectsByWorkspace(db, ctx.workspaceId);
      let drlSubject =
        allSubjects.find((s) => isDrlSubjectName(s.name)) ?? null;
      if (!drlSubject) {
        drlSubject = await createSubjectInWorkspace(
          db,
          ctx.workspaceId,
          ctx.userId,
          {
            name: "Hoạt động & Điểm rèn luyện",
            notes:
              "Kho lưu trữ minh chứng hoạt động KN-PVCĐ và Phiếu ĐRL chuẩn Đại học Lạc Hồng (LHU).",
          }
        );
      }

      const existingItems = await listSubjectItemsByWorkspace(
        db,
        ctx.workspaceId,
        { subjectId: drlSubject.id }
      );
      const existingNorms = existingItems.map((i) =>
        normalizeVietnameseText(i.title)
      );

      let insertedCount = 0;
      let skippedDuplicates = 0;

      for (const act of parsed.data.activities) {
        const norm = normalizeVietnameseText(act.title);
        const isDup = existingNorms.some(
          (ex) =>
            ex === norm ||
            (ex.length >= 8 &&
              norm.length >= 8 &&
              (ex.includes(norm) || norm.includes(ex)))
        );
        if (isDup) {
          skippedDuplicates++;
          continue;
        }
        existingNorms.push(norm);

        const capturedAt =
          act.dateStr && /^\d{4}-\d{2}-\d{2}$/.test(act.dateStr)
            ? new Date(`${act.dateStr}T09:00:00+07:00`)
            : new Date();

        await createSubjectItemInWorkspace(db, ctx.workspaceId, ctx.userId, {
          subjectId: drlSubject.id,
          category: "bonus_point",
          title: act.title,
          scoreValue: `+${act.points} KN-PVCĐ`,
          note: act.note ?? "Đã đối chiếu & đồng bộ từ ME LHU",
          aiSummary: act.note ?? `Hoạt động KN-PVCĐ xác nhận trên ME LHU (+${act.points}đ).`,
          tags: ["verified_me", "kn-pvcd"],
          assetKey: null,
          capturedAt,
        });
        insertedCount++;
      }

      // Tự đồng bộ tổng điểm KN-PVCĐ sang mốc tốt nghiệp 4N
      const updatedItems = await listSubjectItemsByWorkspace(
        db,
        ctx.workspaceId,
        { subjectId: drlSubject.id }
      );
      const totalVaultPvcd = extractCommunityServicePointsFromItems(
        updatedItems.map((i) => ({
          title: i.title,
          scoreValue: i.scoreValue,
          aiSummary: i.aiSummary,
          note: i.note,
        }))
      );
      const milestones = await getOrCreateGraduationMilestonesForWorkspace(
        db,
        ctx.workspaceId,
        ctx.userId,
        ctx.persona
      );
      const pvcdMs = milestones.find((m) => m.key === "community_service");
      if (pvcdMs && totalVaultPvcd > pvcdMs.currentValue) {
        await updateGraduationMilestoneInWorkspace(
          db,
          ctx.workspaceId,
          pvcdMs.id,
          { currentValue: totalVaultPvcd }
        );
      }

      return okResponse(
        {
          insertedCount,
          skippedDuplicates,
          totalVaultPvcd,
          message: `Đã đồng bộ ${insertedCount} hoạt động KN-PVCĐ từ ME LHU${
            skippedDuplicates > 0
              ? ` (bỏ qua ${skippedDuplicates} mục đã có)`
              : ""
          }!`,
        },
        { requestId }
      );
    }

    // action === "commit_grades"
    let createdCount = 0;
    let updatedCount = 0;

    for (const s of parsed.data.subjects) {
      const found = await findOrCreateSubjectByNameInWorkspace(
        db,
        ctx.workspaceId,
        ctx.userId,
        s.name,
        { code: s.code ?? null }
      );
      if (found.createdNew) {
        createdCount++;
      } else {
        updatedCount++;
      }

      const hasScore =
        typeof s.finalScore10 === "number" && Number.isFinite(s.finalScore10);
      await updateSubjectInWorkspace(db, ctx.workspaceId, found.subject.id, {
        code: s.code ?? found.subject.code,
        credits: s.credits,
        semester: parsed.data.semester,
        finalScore10: hasScore ? s.finalScore10 : found.subject.finalScore10,
        status: hasScore ? "completed" : found.subject.status,
      });
    }

    return okResponse(
      {
        createdCount,
        updatedCount,
        message: `Đã đồng bộ bảng điểm ME LHU: thêm mới ${createdCount} môn, cập nhật ${updatedCount} môn!`,
      },
      { requestId }
    );
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `POST ${ROUTE}`,
      startedAtMs,
    });
  }
}
