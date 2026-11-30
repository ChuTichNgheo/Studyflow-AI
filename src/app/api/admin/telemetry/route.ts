import { z } from "zod";
import { getPgDb } from "@/db/pg";
import { validationError } from "@/lib/http/errors";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { requireAdminContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import { getAdminTelemetrySnapshot } from "@/server/services/admin-telemetry.service";

const ROUTE = "GET /api/admin/telemetry";

const querySchema = z
  .object({
    windowDays: z.coerce.number().int().min(1).max(90).default(30),
  })
  .strict();

export async function GET(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();

  try {
    const ctx = await requireAdminContext(request);
    const url = new URL(request.url);
    const parsed = querySchema.safeParse({
      windowDays: url.searchParams.get("windowDays") ?? undefined,
    });

    if (!parsed.success) {
      throw validationError(
        "Tham số windowDays không hợp lệ (chấp nhận từ 1 đến 90 ngày).",
        parsed.error.flatten()
      );
    }

    const snapshot = await getAdminTelemetrySnapshot(getPgDb(), {
      windowDays: parsed.data.windowDays,
    });

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: ROUTE,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    const response = okResponse(snapshot, { requestId: ctx.requestId });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: ROUTE,
      startedAtMs,
    });
  }
}
