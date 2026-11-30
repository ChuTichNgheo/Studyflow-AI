import { z } from "zod";
import { getPgDb } from "@/db/pg";
import { validationError } from "@/lib/http/errors";
import { parseJsonBody } from "@/lib/http/request";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { isResendConfigured } from "@/lib/email/resend";
import { getVapidPublicKey, isVapidConfigured } from "@/lib/push/web-push";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import { listRecentNotificationLogsByWorkspace } from "@/server/repositories/notification-logs.repository";
import {
  countActivePushSubscriptionsByWorkspace,
  deletePushSubscriptionsInWorkspace,
  upsertPushSubscriptionInWorkspace,
} from "@/server/repositories/push-subscriptions.repository";

const ROUTE = "/api/push/subscribe";

const subscribeSchema = z
  .object({
    endpoint: z.string().url(),
    expirationTime: z.number().nullable().optional(),
    keys: z
      .object({
        p256dh: z.string().min(10),
        auth: z.string().min(6),
      })
      .strict(),
  })
  .strict();

const unsubscribeSchema = z
  .object({
    endpoint: z.string().url().optional(),
  })
  .strict();

export async function GET(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const pgDb = getPgDb();

    const [subscribedCount, recentLogs] = await Promise.all([
      countActivePushSubscriptionsByWorkspace(pgDb, ctx.workspaceId),
      listRecentNotificationLogsByWorkspace(pgDb, ctx.workspaceId, 10),
    ]);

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
      {
        vapidReady: isVapidConfigured(),
        vapidPublicKey: getVapidPublicKey(),
        emailFallbackReady: isResendConfigured(),
        subscribedCount,
        recentLogs: recentLogs.map((l) => ({
          id: l.id,
          type: l.type,
          channel: l.channel,
          referenceKey: l.referenceKey,
          title: l.title,
          body: l.body,
          sentAt: l.sentAt.getTime(),
          status: l.status,
        })),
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

export async function POST(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const body = await parseJsonBody(request);
    const parsed = subscribeSchema.safeParse(body);
    if (!parsed.success) {
      throw validationError(
        "Subscription Web Push không hợp lệ.",
        parsed.error.flatten()
      );
    }

    const pgDb = getPgDb();
    const userAgent = request.headers.get("user-agent") || null;

    await upsertPushSubscriptionInWorkspace(pgDb, ctx.workspaceId, ctx.userId, {
      endpoint: parsed.data.endpoint,
      p256dh: parsed.data.keys.p256dh,
      auth: parsed.data.keys.auth,
      userAgent,
    });

    const subscribedCount = await countActivePushSubscriptionsByWorkspace(
      pgDb,
      ctx.workspaceId
    );

    logEvent({
      level: "info",
      requestId,
      route: `POST ${ROUTE}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse({ subscribed: true, subscribedCount }, { requestId });
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `POST ${ROUTE}`,
      startedAtMs,
    });
  }
}

export async function DELETE(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const raw = await request.json().catch(() => ({}));
    const parsed = unsubscribeSchema.safeParse(raw ?? {});
    if (!parsed.success) {
      throw validationError(
        "Dữ liệu hủy đăng ký Web Push không hợp lệ.",
        parsed.error.flatten()
      );
    }

    const pgDb = getPgDb();
    await deletePushSubscriptionsInWorkspace(
      pgDb,
      ctx.workspaceId,
      parsed.data.endpoint ?? null
    );
    const subscribedCount = await countActivePushSubscriptionsByWorkspace(
      pgDb,
      ctx.workspaceId
    );

    logEvent({
      level: "info",
      requestId,
      route: `DELETE ${ROUTE}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse({ unsubscribed: true, subscribedCount }, { requestId });
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `DELETE ${ROUTE}`,
      startedAtMs,
    });
  }
}
