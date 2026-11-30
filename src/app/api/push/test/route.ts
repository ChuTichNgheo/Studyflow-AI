import { z } from "zod";
import { getPgDb } from "@/db/pg";
import { validationError } from "@/lib/http/errors";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import { sendTestPushForWorkspace } from "@/server/services/push.service";

const ROUTE = "/api/push/test";

const testPushSchema = z
  .object({
    scenario: z
      .enum([
        "session_reminder",
        "morning_brief",
        "evening_checkin",
        "class_prep",
        "event_prep",
        "demo_test",
      ])
      .default("session_reminder"),
  })
  .strict();

export async function POST(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const raw = await request.json().catch(() => ({}));
    const parsed = testPushSchema.safeParse(raw ?? {});
    if (!parsed.success) {
      throw validationError(
        "Kịch bản thông báo thử nghiệm không hợp lệ.",
        parsed.error.flatten()
      );
    }

    const result = await sendTestPushForWorkspace(
      getPgDb(),
      ctx,
      parsed.data.scenario
    );

    logEvent({
      level: "info",
      requestId,
      route: `POST ${ROUTE}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 200,
      modelId: result.usedModelId ?? undefined,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse(result, { requestId });
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `POST ${ROUTE}`,
      startedAtMs,
    });
  }
}
