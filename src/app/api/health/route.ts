import { BRAND_CONFIG } from "@/config/brand";
import { getPgDb } from "@/db/pg";
import { getAIRoutingStatus } from "@/lib/ai/provider";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { VN_TIMEZONE } from "@/lib/scheduler";
import { logEvent } from "@/server/logger";
import { checkPostgresConnectivity } from "@/server/repositories/health.repository";

const ROUTE = "/api/health";

export async function GET(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const dbStatus = await checkPostgresConnectivity(getPgDb());
    const aiStatus = getAIRoutingStatus();

    logEvent({
      level: "info",
      requestId,
      route: `GET ${ROUTE}`,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    // Public healthcheck: never expose tenant counts, emails, displayNames, or secrets.
    return okResponse(
      {
        status: "ok",
        app: BRAND_CONFIG.appName,
        version: "v2",
        timezone: VN_TIMEZONE,
        database: {
          engine: "PostgreSQL (Supabase + Drizzle ORM)",
          reachable: dbStatus.reachable,
          latencyMs: dbStatus.latencyMs,
        },
        aiRouting: {
          provider: aiStatus.provider,
          tierMode: aiStatus.tierMode,
          hasApiKey: aiStatus.hasApiKey,
        },
      },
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
