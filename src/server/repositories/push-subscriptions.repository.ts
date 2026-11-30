import { and, eq, sql } from "drizzle-orm";
import type { PgExecutor } from "@/db/pg";
import {
  pushSubscriptions,
  type PushSubscriptionRow,
} from "@/db/pg/schema";

export interface UpsertPushSubscriptionInput {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string | null;
}

export async function listActivePushSubscriptionsByWorkspace(
  db: PgExecutor,
  workspaceId: string
): Promise<PushSubscriptionRow[]> {
  return db
    .select()
    .from(pushSubscriptions)
    .where(
      and(
        eq(pushSubscriptions.workspaceId, workspaceId),
        eq(pushSubscriptions.isActive, true)
      )
    );
}

export async function countActivePushSubscriptionsByWorkspace(
  db: PgExecutor,
  workspaceId: string
): Promise<number> {
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(pushSubscriptions)
    .where(
      and(
        eq(pushSubscriptions.workspaceId, workspaceId),
        eq(pushSubscriptions.isActive, true)
      )
    );

  return rows[0]?.count ?? 0;
}

export async function upsertPushSubscriptionInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  userId: string,
  input: UpsertPushSubscriptionInput
): Promise<PushSubscriptionRow> {
  const now = new Date();
  const [saved] = await db
    .insert(pushSubscriptions)
    .values({
      userId,
      workspaceId,
      endpoint: input.endpoint,
      p256dh: input.p256dh,
      auth: input.auth,
      userAgent: input.userAgent ?? null,
      isActive: true,
      lastErrorAt: null,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [pushSubscriptions.workspaceId, pushSubscriptions.endpoint],
      set: {
        userId,
        p256dh: input.p256dh,
        auth: input.auth,
        userAgent: input.userAgent ?? null,
        isActive: true,
        lastErrorAt: null,
        updatedAt: now,
      },
    })
    .returning();

  return saved;
}

export async function deletePushSubscriptionsInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  endpoint?: string | null
): Promise<{ deletedCount: number }> {
  const condition = endpoint
    ? and(
        eq(pushSubscriptions.workspaceId, workspaceId),
        eq(pushSubscriptions.endpoint, endpoint)
      )
    : eq(pushSubscriptions.workspaceId, workspaceId);

  const deleted = await db
    .delete(pushSubscriptions)
    .where(condition)
    .returning({ id: pushSubscriptions.id });

  return { deletedCount: deleted.length };
}

export async function deletePushSubscriptionByIdInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  subscriptionId: string
): Promise<boolean> {
  const deleted = await db
    .delete(pushSubscriptions)
    .where(
      and(
        eq(pushSubscriptions.id, subscriptionId),
        eq(pushSubscriptions.workspaceId, workspaceId)
      )
    )
    .returning({ id: pushSubscriptions.id });

  return deleted.length > 0;
}
