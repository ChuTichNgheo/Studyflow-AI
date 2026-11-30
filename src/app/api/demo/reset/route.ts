import { getPgDb } from "@/db/pg";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import { seedDemoDatasetForWorkspace } from "@/server/services/demo-seed.service";

const ROUTE = "/api/demo/reset";

export async function POST(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const summary = await seedDemoDatasetForWorkspace(getPgDb(), ctx, {
      reset: true,
    });

    logEvent({
      level: "info",
      requestId,
      route: `POST ${ROUTE}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse(
      {
        message:
          "Đã khôi phục dữ liệu Demo sạch đẹp cho workspace hiện tại (0% trùng lịch)!",
        summary,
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
