import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import * as webpush from "web-push";
import { db } from "@/db";
import { notificationLogs, pushSubscriptions } from "@/db/schema";

export type NotificationLogType =
  | "session_reminder"
  | "morning_brief"
  | "evening_checkin"
  | "overload_alert"
  | "class_prep"
  | "event_prep"
  | "demo_test";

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
    process.env.VAPID_SUBJECT?.trim() || "mailto:studyflow@lhu.edu.vn";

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

/**
 * Gửi Web Push đến toàn bộ thiết bị đã đăng ký kèm cơ chế chống gửi trùng (Idempotent via referenceKey).
 * Tự động dọn dẹp các subscription hết hạn (HTTP 404/410) và ghi nhật ký vào `notification_logs`.
 */
export async function sendPushToAllSubscribers(
  input: SendPushInput
): Promise<SendPushResult> {
  // 1. Idempotency Guard: tuyệt đối không bắn trùng cùng một referenceKey
  if (input.referenceKey) {
    const existingLog = db
      .select()
      .from(notificationLogs)
      .where(eq(notificationLogs.referenceKey, input.referenceKey))
      .get();

    if (existingLog) {
      return {
        alreadySent: true,
        sentDevices: 0,
        failedDevices: 0,
        totalSubscribers: 0,
        vapidReady: isVapidConfigured(),
        logId: existingLog.id,
      };
    }
  }

  const vapidReady = ensureVapidConfigured();
  const subscribers = db.select().from(pushSubscriptions).all();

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
          // Dọn subscription đã bị trình duyệt thu hồi
          if (statusCode === 404 || statusCode === 410) {
            db.delete(pushSubscriptions)
              .where(eq(pushSubscriptions.id, sub.id))
              .run();
          }
        }
      })
    );
  }

  const logId = crypto.randomUUID();
  const status: "sent" | "failed" =
    subscribers.length === 0 || sentDevices > 0 ? "sent" : "failed";

  db.insert(notificationLogs)
    .values({
      id: logId,
      type: input.type,
      referenceKey: input.referenceKey ?? null,
      title: input.title,
      body: input.body,
      sentAt: new Date(),
      status,
    })
    .onConflictDoNothing()
    .run();

  return {
    alreadySent: false,
    sentDevices,
    failedDevices,
    totalSubscribers: subscribers.length,
    vapidReady,
    logId,
  };
}
