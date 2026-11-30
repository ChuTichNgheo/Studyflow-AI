import * as webpush from "web-push";
import type { PgExecutor } from "@/db/pg";
import { BRAND_CONFIG } from "@/config/brand";
import {
  reserveOrInsertNotificationLogInWorkspace,
  updateNotificationLogStatusInWorkspace,
  type NotificationLogType,
} from "@/server/repositories/notification-logs.repository";
import {
  deletePushSubscriptionByIdInWorkspace,
  listActivePushSubscriptionsByWorkspace,
} from "@/server/repositories/push-subscriptions.repository";

export type { NotificationLogType };

let vapidConfigured = false;

export function getVapidPublicKey(): string {
  return process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || "";
}

export function isVapidConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() &&
      process.env.VAPID_PRIVATE_KEY?.trim()
  );
}

function ensureVapidConfigured(): boolean {
  if (vapidConfigured) return true;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject =
    process.env.VAPID_SUBJECT?.trim() || `mailto:${BRAND_CONFIG.supportEmail}`;

  if (!pub || !priv) return false;
  webpush.setVapidDetails(subject, pub, priv);
  vapidConfigured = true;
  return true;
}

export interface SendPushInput {
  type: NotificationLogType;
  referenceKey?: string;
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export interface SendPushResult {
  alreadySent: boolean;
  sentDevices: number;
  failedDevices: number;
  totalSubscribers: number;
  vapidReady: boolean;
  logId?: string;
}

export interface DeliverWebPushResult {
  sentDevices: number;
  failedDevices: number;
  totalSubscribers: number;
  vapidReady: boolean;
}

/**
 * Thực thi gửi Web Push tới các thiết bị active trong `workspaceId`,
 * tự động dọn subscription 404/410 (không ghi notification_logs).
 */
export async function deliverWebPushToWorkspaceDevices(
  db: PgExecutor,
  workspaceId: string,
  input: Pick<SendPushInput, "type" | "title" | "body" | "url" | "tag">
): Promise<DeliverWebPushResult> {
  const vapidReady = ensureVapidConfigured();
  const subscribers = await listActivePushSubscriptionsByWorkspace(
    db,
    workspaceId
  );

  let sentDevices = 0;
  let failedDevices = 0;

  if (vapidReady && subscribers.length > 0) {
    const payload = JSON.stringify({
      title: input.title,
      body: input.body,
      url: input.url || "/",
      tag: input.tag || `studyflow-${input.type}`,
    });

    await Promise.all(
      subscribers.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.p256dh,
                auth: sub.auth,
              },
            },
            payload
          );
          sentDevices++;
        } catch (err: unknown) {
          failedDevices++;
          const statusCode =
            typeof err === "object" && err !== null && "statusCode" in err
              ? Number((err as { statusCode?: number }).statusCode)
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            await deletePushSubscriptionByIdInWorkspace(db, workspaceId, sub.id);
          }
        }
      })
    );
  }

  return {
    sentDevices,
    failedDevices,
    totalSubscribers: subscribers.length,
    vapidReady,
  };
}

/**
 * Gửi Web Push đến toàn bộ thiết bị đã đăng ký trong đúng `workspaceId`,
 * kèm cơ chế Idempotency nguyên tử qua Postgres `ON CONFLICT (workspace_id, reference_key) DO NOTHING`.
 * Tự động dọn các subscription hết hạn (HTTP 404/410).
 */
export async function sendPushToWorkspaceSubscribers(
  db: PgExecutor,
  workspaceId: string,
  userId: string,
  input: SendPushInput
): Promise<SendPushResult> {
  const reservation = await reserveOrInsertNotificationLogInWorkspace(
    db,
    workspaceId,
    userId,
    {
      type: input.type,
      channel: "web_push",
      referenceKey: input.referenceKey ?? null,
      title: input.title,
      body: input.body,
      status: "sent",
    }
  );

  if (!reservation.inserted) {
    return {
      alreadySent: true,
      sentDevices: 0,
      failedDevices: 0,
      totalSubscribers: 0,
      vapidReady: isVapidConfigured(),
      logId: reservation.log?.id,
    };
  }

  const delivery = await deliverWebPushToWorkspaceDevices(
    db,
    workspaceId,
    input
  );

  const finalStatus: "sent" | "failed" =
    delivery.totalSubscribers === 0 || delivery.sentDevices > 0
      ? "sent"
      : "failed";

  if (reservation.log && finalStatus !== "sent") {
    await updateNotificationLogStatusInWorkspace(
      db,
      workspaceId,
      reservation.log.id,
      finalStatus
    );
  }

  return {
    alreadySent: false,
    sentDevices: delivery.sentDevices,
    failedDevices: delivery.failedDevices,
    totalSubscribers: delivery.totalSubscribers,
    vapidReady: delivery.vapidReady,
    logId: reservation.log?.id,
  };
}
