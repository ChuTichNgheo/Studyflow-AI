import { NextResponse } from "next/server";
import { getPgDb } from "@/db/pg";
import { errorResponse, getOrCreateRequestId } from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import { generateIcsForWorkspace } from "@/server/services/schedule.service";

export async function GET(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);
  let userId: string | undefined;
  let workspaceId: string | undefined;

  try {
    const ctx = await requireWorkspaceContext(request);
    userId = ctx.userId;
    workspaceId = ctx.workspaceId;

    const icsContent = await generateIcsForWorkspace(getPgDb(), ctx);

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "GET /api/schedule/export-ics",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 200,
    });

    return new NextResponse(icsContent, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'attachment; filename="studyflow-schedule.ics"',
        "Cache-Control": "no-store",
        "x-request-id": ctx.requestId,
      },
    });
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "GET /api/schedule/export-ics",
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}
