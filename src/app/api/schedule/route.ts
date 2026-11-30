import { getPgDb } from "@/db/pg";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import { getScheduleSnapshotForWorkspace } from "@/server/services/schedule.service";

export async function GET(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);
  let userId: string | undefined;
  let workspaceId: string | undefined;

  try {
    const ctx = await requireWorkspaceContext(request);
    userId = ctx.userId;
    workspaceId = ctx.workspaceId;

    const snapshot = await getScheduleSnapshotForWorkspace(getPgDb(), ctx);

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "GET /api/schedule",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 200,
    });
    return okResponse(snapshot, { requestId: ctx.requestId });
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "GET /api/schedule",
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}
