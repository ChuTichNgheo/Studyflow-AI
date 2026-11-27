import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { notificationLogs, pushSubscriptions } from "@/db/schema";
import { getVapidPublicKey, isVapidConfigured } from "@/lib/push/web-push";

const subscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(10),
    auth: z.string().min(6),
  }),
});

export async function GET() {
  const subs = db.select().from(pushSubscriptions).all();
  const recentLogs = db
    .select()
    .from(notificationLogs)
    .orderBy(desc(notificationLogs.sentAt))
    .all()
    .slice(0, 10);

  return NextResponse.json({
    vapidReady: isVapidConfigured(),
    vapidPublicKey: getVapidPublicKey(),
    subscribedCount: subs.length,
    recentLogs: recentLogs.map((l) => ({
      id: l.id,
      type: l.type,
      referenceKey: l.referenceKey,
      title: l.title,
      body: l.body,
      sentAt: l.sentAt.getTime(),
      status: l.status,
    })),
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = subscribeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Subscription không hợp lệ", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const userAgent = request.headers.get("user-agent") || null;
    const existing = db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, parsed.data.endpoint))
      .get();

    if (existing) {
      db.update(pushSubscriptions)
        .set({
          p256dh: parsed.data.keys.p256dh,
          auth: parsed.data.keys.auth,
          userAgent,
        })
        .where(eq(pushSubscriptions.id, existing.id))
        .run();
    } else {
      db.insert(pushSubscriptions)
        .values({
          id: crypto.randomUUID(),
          endpoint: parsed.data.endpoint,
          p256dh: parsed.data.keys.p256dh,
          auth: parsed.data.keys.auth,
          userAgent,
          createdAt: new Date(),
        })
        .run();
    }

    return NextResponse.json({
      subscribed: true,
      subscribedCount: db.select().from(pushSubscriptions).all().length,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể lưu đăng ký Web Push.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const endpoint = typeof body?.endpoint === "string" ? body.endpoint : null;
    if (endpoint) {
      db.delete(pushSubscriptions)
        .where(eq(pushSubscriptions.endpoint, endpoint))
        .run();
    } else {
      db.delete(pushSubscriptions).run();
    }

    return NextResponse.json({
      unsubscribed: true,
      subscribedCount: db.select().from(pushSubscriptions).all().length,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to unsubscribe" },
      { status: 500 }
    );
  }
}
