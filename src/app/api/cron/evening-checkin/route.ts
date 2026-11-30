import { getPgDb } from "@/db/pg";
import { requireCronAuth } from "@/lib/cron/auth";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { logEvent } from "@/server/logger";
import { runEveningCheckinCron } from "@/server/services/cron-notifications.service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ROUTE = "/api/cron/evening-checkin";

async function handleCron(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  const route = `${request.method} ${ROUTE}`;

  try {
    requireCronAuth(request);

    const summary = await runEveningCheckinCron(getPgDb(), { requestId });

    logEvent({
      level: "info",
      requestId,
      route,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
      message: `scanned=${summary.workspacesScanned} push=${summary.sentWebPush} email=${summary.sentEmail} in_app=${summary.sentInApp} dup=${summary.skippedDuplicate} out=${summary.skippedOutOfWindow} err=${summary.workspaceErrors}`,
    });

    return okResponse(summary, { requestId });
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route,
      startedAtMs,
    });
  }
}

export async function GET(request: Request) {
  return handleCron(request);
}

export async function POST(request: Request) {
  return handleCron(request);
}
