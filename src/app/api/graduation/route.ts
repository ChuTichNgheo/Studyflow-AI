import { getPgDb } from "@/db/pg";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import {
  getOrCreateGraduationMilestonesForWorkspace,
  toGraduationMilestoneDTO,
} from "@/server/repositories/graduation.repository";

const ROUTE = "/api/graduation";

export async function GET(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const rows = await getOrCreateGraduationMilestonesForWorkspace(
      getPgDb(),
      ctx.workspaceId,
      ctx.userId,
      ctx.persona
    );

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
      { milestones: rows.map(toGraduationMilestoneDTO) },
      { requestId }
    );
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `GET ${ROUTE}`,
      startedAtMs,
    });
  }
}
