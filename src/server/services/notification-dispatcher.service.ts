import type { PgExecutor } from "@/db/pg";
import {
  isResendConfigured,
  sendResendEmail,
  type SendResendEmailInput,
  type SendResendEmailResult,
} from "@/lib/email/resend";
import {
  renderNotificationDigestEmail,
  type DigestEmailItem,
} from "@/lib/email/templates";
import {
  deliverWebPushToWorkspaceDevices,
  type DeliverWebPushResult,
} from "@/lib/push/web-push";
import {
  reserveOrInsertNotificationLogInWorkspace,
  updateNotificationLogDeliveryInWorkspace,
  type NotificationChannel,
  type NotificationLogType,
  type NotificationStatus,
} from "@/server/repositories/notification-logs.repository";

export interface DispatchTarget {
  workspaceId: string;
  userId: string;
  workspaceName?: string | null;
  ownerEmail?: string | null;
  ownerFullName?: string | null;
}

export interface DispatchNotificationPayload {
  type: NotificationLogType;
  referenceKey: string;
  title: string;
  body: string;
  url?: string;
  tag?: string;
  digestItems?: DigestEmailItem[];
  ctaLabel?: string;
  allowEmailFallback?: boolean;
}

export interface NotificationDispatcherDeps {
  webPushSender?: (
    db: PgExecutor,
    workspaceId: string,
    input: Pick<
      DispatchNotificationPayload,
      "type" | "title" | "body" | "url" | "tag"
    >
  ) => Promise<DeliverWebPushResult>;
  emailSender?: (input: SendResendEmailInput) => Promise<SendResendEmailResult>;
  isEmailConfigured?: () => boolean;
}

export interface DispatchNotificationResult {
  alreadySent: boolean;
  channel: NotificationChannel | null;
  status: NotificationStatus | null;
  sentDevices: number;
  failedDevices: number;
  totalSubscribers: number;
  emailFallbackAttempted: boolean;
  emailSent: boolean;
  emailErrorReason: string | null;
  logId: string | null;
}

/**
 * Unified Multi-Tenant Notification Dispatcher:
 * 1) Reserves an atomic idempotency lock in Postgres via
 *    `INSERT INTO notification_logs (...) ON CONFLICT (workspace_id, reference_key) DO NOTHING RETURNING *`.
 * 2) Primary delivery via PWA Web Push (VAPID).
 * 3) Automatic fallback to Resend Email Digest when workspace has 0 delivered Web Push devices.
 * 4) Graceful degradation to `in_app` log when neither Push nor Resend is configured.
 */
export async function dispatchWorkspaceNotification(
  db: PgExecutor,
  target: DispatchTarget,
  payload: DispatchNotificationPayload,
  deps?: NotificationDispatcherDeps
): Promise<DispatchNotificationResult> {
  const reservation = await reserveOrInsertNotificationLogInWorkspace(
    db,
    target.workspaceId,
    target.userId,
    {
      type: payload.type,
      channel: "web_push",
      referenceKey: payload.referenceKey,
      title: payload.title,
      body: payload.body,
      status: "sent",
    }
  );

  if (!reservation.inserted) {
    return {
      alreadySent: true,
      channel: null,
      status: null,
      sentDevices: 0,
      failedDevices: 0,
      totalSubscribers: 0,
      emailFallbackAttempted: false,
      emailSent: false,
      emailErrorReason: null,
      logId: reservation.log?.id ?? null,
    };
  }

  const webPushSender = deps?.webPushSender ?? deliverWebPushToWorkspaceDevices;
  const emailSender = deps?.emailSender ?? sendResendEmail;
  const checkEmailReady =
    deps?.isEmailConfigured ?? (() => Boolean(deps?.emailSender) || isResendConfigured());

  const pushResult = await webPushSender(db, target.workspaceId, {
    type: payload.type,
    title: payload.title,
    body: payload.body,
    url: payload.url,
    tag: payload.tag,
  });

  if (pushResult.sentDevices > 0) {
    return {
      alreadySent: false,
      channel: "web_push",
      status: "sent",
      sentDevices: pushResult.sentDevices,
      failedDevices: pushResult.failedDevices,
      totalSubscribers: pushResult.totalSubscribers,
      emailFallbackAttempted: false,
      emailSent: false,
      emailErrorReason: null,
      logId: reservation.log?.id ?? null,
    };
  }

  // Fallback to Resend Email Digest when 0 Web Push devices received the notification
  const shouldFallbackEmail =
    payload.allowEmailFallback !== false &&
    Boolean(target.ownerEmail?.trim()) &&
    checkEmailReady();

  if (shouldFallbackEmail && target.ownerEmail) {
    const rendered = renderNotificationDigestEmail({
      type: payload.type,
      title: payload.title,
      body: payload.body,
      url: payload.url,
      workspaceName: target.workspaceName,
      recipientName: target.ownerFullName,
      digestItems: payload.digestItems,
      ctaLabel: payload.ctaLabel,
    });

    const emailResult = await emailSender({
      to: target.ownerEmail.trim(),
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      idempotencyKey: `${target.workspaceId}:${payload.referenceKey}`,
    });

    const finalStatus: NotificationStatus = emailResult.sent ? "sent" : "failed";

    if (reservation.log) {
      await updateNotificationLogDeliveryInWorkspace(
        db,
        target.workspaceId,
        reservation.log.id,
        {
          channel: "email",
          status: finalStatus,
        }
      );
    }

    return {
      alreadySent: false,
      channel: "email",
      status: finalStatus,
      sentDevices: 0,
      failedDevices: pushResult.failedDevices,
      totalSubscribers: pushResult.totalSubscribers,
      emailFallbackAttempted: true,
      emailSent: emailResult.sent,
      emailErrorReason: emailResult.errorReason,
      logId: reservation.log?.id ?? null,
    };
  }

  // Neither Web Push succeeded nor Email fallback is configured/available.
  // If push had active subscribers and all failed while email is unavailable -> failed on web_push.
  // Otherwise degrade cleanly to in_app notification log.
  const finalChannel: NotificationChannel =
    pushResult.totalSubscribers > 0 && pushResult.failedDevices > 0
      ? "web_push"
      : "in_app";
  const finalStatus: NotificationStatus =
    finalChannel === "web_push" ? "failed" : "sent";

  if (reservation.log) {
    await updateNotificationLogDeliveryInWorkspace(
      db,
      target.workspaceId,
      reservation.log.id,
      {
        channel: finalChannel,
        status: finalStatus,
      }
    );
  }

  return {
    alreadySent: false,
    channel: finalChannel,
    status: finalStatus,
    sentDevices: 0,
    failedDevices: pushResult.failedDevices,
    totalSubscribers: pushResult.totalSubscribers,
    emailFallbackAttempted: false,
    emailSent: false,
    emailErrorReason: null,
    logId: reservation.log?.id ?? null,
  };
}
