import { generateObject } from "ai";
import { getPgDb } from "@/db/pg";
import { TIMETABLE_OCR_PROMPT } from "@/lib/ai/prompts";
import { withModelFallback } from "@/lib/ai/provider";
import { timetableOcrOutputSchema } from "@/lib/ai/schemas";
import { validationError } from "@/lib/http/errors";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { processAndOptimizeMedia } from "@/lib/storage/media-processor";
import { assertRawUploadSize } from "@/lib/storage/media-validator";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import { runGuardedAiExecution } from "@/server/services/ai-guard.service";

const ROUTE = "/api/timetable/parse";

export async function POST(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      throw validationError("Vui lòng chọn một file ảnh Thời khóa biểu.");
    }
    assertRawUploadSize(file.size);

    const arrayBuffer = await file.arrayBuffer();
    const rawBytes = new Uint8Array(arrayBuffer);
    const processed = await processAndOptimizeMedia(rawBytes, {
      allowedKinds: ["image"],
    });

    const guarded = await runGuardedAiExecution(getPgDb(), ctx, {
      actionType: "ocr_timetable",
      quotaBucket: "ocr_monthly",
      execute: (runtime) =>
        withModelFallback(
          ["vision", "fallback", "primary", "fast"],
          async (model, _modelId, _tier, abortSignal) =>
            generateObject({
              model,
              schema: timetableOcrOutputSchema,
              system: TIMETABLE_OCR_PROMPT,
              messages: [
                {
                  role: "user",
                  content: [
                    {
                      type: "text",
                      text: "Hãy đọc ảnh Thời khóa biểu sau và trích xuất toàn bộ các môn học/khung giờ cố định hàng tuần sang JSON chuẩn.",
                    },
                    {
                      type: "image",
                      image: processed.bytes,
                      mimeType: processed.mimeType,
                    },
                  ],
                },
              ],
              temperature: 0.1,
              maxRetries: 0,
              abortSignal,
            }),
          {
            timeoutMs: 25_000,
            apiKey: runtime.apiKey,
            keySource: runtime.keySource,
          }
        ),
    });

    logEvent({
      level: "info",
      requestId,
      route: `POST ${ROUTE}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 200,
      modelId: guarded.usedModelId,
      fallbackUsed: guarded.fallbackUsed,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse(
      {
        summary: guarded.result.object.summary,
        blocks: guarded.result.object.blocks,
        usedModelId: guarded.usedModelId,
        keySource: guarded.keySource,
      },
      {
        requestId,
        meta: { quota: guarded.quota },
      }
    );
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `POST ${ROUTE}`,
      startedAtMs,
    });
  }
}
