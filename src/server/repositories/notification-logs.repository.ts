import { and, desc, eq } from "drizzle-orm";
import type { PgExecutor } from "@/db/pg";
import { notificationLogs, type NotificationLog } from "@/db/pg/schema";

export type NotificationLogType =
  | "session_reminder"
  | "morning_brief"
  | "evening_checkin"
  | "overload_alert"
  | "class_prep"
  | "event_prep"
  | "demo_test";

export type NotificationChannel = "web_push" | "email" | "in_app";
export type NotificationStatus = "sent" | "failed";

export interface ReserveNotificationLogInput {
  type: NotificationLogType;
  channel?: NotificationChannel;
  referenceKey?: string | null;
  title: string;
  body: string;
  status?: NotificationStatus;
}

export async function listRecentNotificationLogsByWorkspace(
  db: PgExecutor,
  workspaceId: string,
  limit = 10
): Promise<NotificationLog[]> {
  const safeLimit = Math.min(Math.max(1, limit), 100);
  return db
    .select()
    .from(notificationLogs)
    .where(eq(notificationLogs.workspaceId, workspaceId))
    .orderBy(desc(notificationLogs.sentAt))
    .limit(safeLimit);
}

export async function findNotificationLogByReferenceKeyInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  referenceKey: string
): Promise<NotificationLog | null> {
  const rows = await db
    .select()
    .from(notificationLogs)
    .where(
      and(
        eq(notificationLogs.workspaceId, workspaceId),
        eq(notificationLogs.referenceKey, referenceKey)
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

/**
 * Atomic Idempotency Reservation:
 * Uses ON CONFLICT (workspace_id, reference_key) DO NOTHING RETURNING *
 * so concurrent workers/cron ticks can never emit duplicate notifications.
 */
export async function reserveOrInsertNotificationLogInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  userId: string,
  input: ReserveNotificationLogInput
): Promise<{ inserted: boolean; log: NotificationLog | null }> {
  const rows = await db
    .insert(notificationLogs)
    .values({
      userId,
      workspaceId,
      type: input.type,
      channel: input.channel ?? "web_push",
      referenceKey: input.referenceKey ?? null,
      title: input.title,
      body: input.body,
      sentAt: new Date(),
      status: input.status ?? "sent",
    })
    .onConflictDoNothing({
      target: [notificationLogs.workspaceId, notificationLogs.referenceKey],
    })
    .returning();

  if (rows[0]) {
    return { inserted: true, log: rows[0] };
  }

  if (input.referenceKey) {
    const existing = await findNotificationLogByReferenceKeyInWorkspace(
      db,
      workspaceId,
      input.referenceKey
    );
    return { inserted: false, log: existing };
  }

  return { inserted: false, log: null };
}

export async function updateNotificationLogStatusInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  logId: string,
  status: NotificationStatus
): Promise<NotificationLog | null> {
  return updateNotificationLogDeliveryInWorkspace(db, workspaceId, logId, {
    status,
  });
}

export async function updateNotificationLogDeliveryInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  logId: string,
  patch: {
    channel?: NotificationChannel;
    status?: NotificationStatus;
  }
): Promise<NotificationLog | null> {
  const updateSet: Partial<typeof notificationLogs.$inferInsert> = {};
  if (patch.channel !== undefined) {
    updateSet.channel = patch.channel;
  }
  if (patch.status !== undefined) {
    updateSet.status = patch.status;
  }
  if (Object.keys(updateSet).length === 0) {
    return null;
  }

  const rows = await db
    .update(notificationLogs)
    .set(updateSet)
    .where(
      and(
        eq(notificationLogs.id, logId),
        eq(notificationLogs.workspaceId, workspaceId)
      )
    )
    .returning();

  return rows[0] ?? null;
}
