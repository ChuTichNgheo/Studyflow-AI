import { z } from "zod";
import { getPgDb } from "@/db/pg";
import { WORKSPACE_PERSONAS } from "@/db/pg/schema";
import { validationError } from "@/lib/http/errors";
import { parseJsonBody } from "@/lib/http/request";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import { completeOnboardingForUser } from "@/server/services/workspace.service";

const completeOnboardingSchema = z
  .object({
    persona: z.enum(WORKSPACE_PERSONAS).default("student"),
    workspaceName: z.string().trim().min(2).max(80).optional(),
    displayName: z.string().trim().min(1).max(80).optional(),
    timezone: z.string().trim().min(3).max(64).optional(),
    skip: z.boolean().default(false),
  })
  .strict();

export async function POST(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);

  try {
    const ctx = await requireWorkspaceContext(request);
    const body = await parseJsonBody(request);
    const parsed = completeOnboardingSchema.safeParse(body);
    if (!parsed.success) {
      throw validationError(
        "Dữ liệu thiết lập ban đầu không hợp lệ.",
        parsed.error.flatten()
      );
    }

    const result = await completeOnboardingForUser(
      getPgDb(),
      ctx,
      parsed.data
    );

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "POST /api/onboarding/complete",
      userId: ctx.userId,
      workspaceId: result.activeWorkspace.id,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse(result, { requestId: ctx.requestId });
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "POST /api/onboarding/complete",
      startedAtMs,
    });
  }
}
