import { z } from "zod";
import { getPgDb } from "@/db/pg";
import { generateCramSheetForSubject } from "@/lib/ai/cram-sheet";
import { validationError } from "@/lib/http/errors";
import { assertUuidParam } from "@/lib/http/request";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";

const ROUTE = "/api/subjects/[id]/cram-sheet";

const bodySchema = z
  .object({
    saveToVault: z.boolean().default(false),
  })
  .strict();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const { id } = await context.params;
    assertUuidParam(id, "Không tìm thấy môn học để tổng hợp đề cương.");

    const raw = await request.json().catch(() => ({}));
    const parsed = bodySchema.safeParse(raw ?? {});
    if (!parsed.success) {
      throw validationError(
        "Tham số tạo đề cương không hợp lệ.",
        parsed.error.flatten()
      );
    }

    const result = await generateCramSheetForSubject(getPgDb(), ctx, {
      subjectId: id,
      saveToVault: parsed.data.saveToVault,
    });

    logEvent({
      level: "info",
      requestId,
      route: `POST ${ROUTE}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 200,
      modelId: result.usedModelId ?? undefined,
      fallbackUsed: result.fallbackUsed,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse(result, {
      requestId,
      meta: { quota: result.quota ?? null },
    });
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `POST ${ROUTE}`,
      startedAtMs,
    });
  }
}
