import { existsSync } from "node:fs";
import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inArray } from "drizzle-orm";
import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "@/db/pg/schema";
import { ApiError } from "@/lib/http/errors";
import { ensureUserAndDefaultWorkspace } from "@/server/auth/bootstrap";
import { seedDemoDatasetForWorkspace } from "@/server/services/demo-seed.service";
import {
  clearChatMessagesInWorkspace,
  insertChatMessageInWorkspace,
  listChatMessagesByWorkspace,
} from "../chat-messages.repository";
import {
  getOrCreateGraduationMilestonesForWorkspace,
  updateGraduationMilestoneInWorkspace,
} from "../graduation.repository";
import { checkPostgresConnectivity } from "../health.repository";
import {
  listRecentNotificationLogsByWorkspace,
  reserveOrInsertNotificationLogInWorkspace,
} from "../notification-logs.repository";
import {
  countActivePushSubscriptionsByWorkspace,
  deletePushSubscriptionsInWorkspace,
  upsertPushSubscriptionInWorkspace,
} from "../push-subscriptions.repository";
import {
  createSubjectItemInWorkspace,
  deleteSubjectItemInWorkspace,
  getSubjectItemByIdInWorkspace,
  listSubjectItemsByWorkspace,
  updateSubjectItemInWorkspace,
} from "../subject-items.repository";
import { createSubjectInWorkspace } from "../subjects.repository";

if (existsSync(".env.local") && typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // Optional local env
  }
}

const DATABASE_URL = process.env.DATABASE_URL?.trim();
const describeLive = DATABASE_URL ? describe : describe.skip;

describeLive("Extended Multi-Tenant DAL (Batch 2) — Live Supabase Postgres", () => {
  let sqlClient: postgres.Sql;
  let db: PostgresJsDatabase<typeof schema>;
  const createdUserIds: string[] = [];

  let userA: { id: string; workspaceId: string };
  let userB: { id: string; workspaceId: string };

  beforeAll(async () => {
    sqlClient = postgres(DATABASE_URL!, { prepare: false, max: 3 });
    db = drizzle(sqlClient, { schema });

    const runId = crypto.randomUUID().slice(0, 8);
    const bootA = await ensureUserAndDefaultWorkspace(db, {
      id: crypto.randomUUID(),
      email: `phase4-a-${runId}@studyflow.test`,
      fullName: "Phase 4 Tenant A",
    });
    const bootB = await ensureUserAndDefaultWorkspace(db, {
      id: crypto.randomUUID(),
      email: `phase4-b-${runId}@studyflow.test`,
      fullName: "Phase 4 Tenant B",
    });

    userA = { id: bootA.user.id, workspaceId: bootA.defaultWorkspace.id };
    userB = { id: bootB.user.id, workspaceId: bootB.defaultWorkspace.id };
    createdUserIds.push(userA.id, userB.id);
  });

  afterAll(async () => {
    if (createdUserIds.length > 0 && db) {
      await db
        .delete(schema.users)
        .where(inArray(schema.users.id, createdUserIds));
    }
    if (sqlClient) {
      await sqlClient.end({ timeout: 5 });
    }
  });

  it("1. Subject Items CRUD & Cross-Workspace Composite FK guard (IDOR -> 404)", async () => {
    const subjA = await createSubjectInWorkspace(db, userA.workspaceId, userA.id, {
      name: "Mạng máy tính",
      code: "NET201",
    });

    const itemA = await createSubjectItemInWorkspace(
      db,
      userA.workspaceId,
      userA.id,
      {
        subjectId: subjA.id,
        category: "bonus_point",
        title: "Lên bảng giải bài tập chia Subnet",
        scoreValue: "+1.0",
        tags: ["subnet", "điểm cộng"],
      }
    );

    expect(itemA.workspaceId).toBe(userA.workspaceId);

    // Tenant B cannot read, update, or delete Tenant A's item
    expect(
      await getSubjectItemByIdInWorkspace(db, userB.workspaceId, itemA.id)
    ).toBeNull();
    expect(
      await updateSubjectItemInWorkspace(db, userB.workspaceId, itemA.id, {
        title: "Hacked",
      })
    ).toBeNull();
    expect(
      await deleteSubjectItemInWorkspace(db, userB.workspaceId, itemA.id)
    ).toBeNull();

    // Tenant B cannot attach a new item to Tenant A's subjectId (Composite FK 23503 -> 404)
    let caughtError: unknown = null;
    try {
      await createSubjectItemInWorkspace(db, userB.workspaceId, userB.id, {
        subjectId: subjA.id,
        category: "resource",
        title: "Cross-tenant attach attempt",
      });
    } catch (err) {
      caughtError = err;
    }
    expect(caughtError).toBeInstanceOf(ApiError);
    expect((caughtError as ApiError).status).toBe(404);
    expect((caughtError as ApiError).code).toBe("NOT_FOUND");

    // Tenant A can update and delete cleanly
    const updatedA = await updateSubjectItemInWorkspace(
      db,
      userA.workspaceId,
      itemA.id,
      { scoreValue: "+1.5" }
    );
    expect(updatedA?.scoreValue).toBe("+1.5");

    const deletedA = await deleteSubjectItemInWorkspace(
      db,
      userA.workspaceId,
      itemA.id
    );
    expect(deletedA?.deletedId).toBe(itemA.id);
    expect(
      await listSubjectItemsByWorkspace(db, userA.workspaceId, {
        subjectId: subjA.id,
      })
    ).toHaveLength(0);
  });

  it("2. Graduation Milestones auto-provision (7 mốc), auto-status sync & workspace isolation", async () => {
    const first = await getOrCreateGraduationMilestonesForWorkspace(
      db,
      userA.workspaceId,
      userA.id
    );
    expect(first).toHaveLength(7);

    // Idempotent second call creates no duplicates
    const second = await getOrCreateGraduationMilestonesForWorkspace(
      db,
      userA.workspaceId,
      userA.id
    );
    expect(second).toHaveLength(7);

    const toeic = first.find((m) => m.key === "english_cert");
    expect(toeic).toBeDefined();

    // Tenant B cannot modify Tenant A's milestone
    expect(
      await updateGraduationMilestoneInWorkspace(db, userB.workspaceId, toeic!.id, {
        currentValue: 990,
      })
    ).toBeNull();

    // Tenant A updates currentValue -> status transitions automatically
    const inProgress = await updateGraduationMilestoneInWorkspace(
      db,
      userA.workspaceId,
      toeic!.id,
      { currentValue: 450 }
    );
    expect(inProgress?.status).toBe("in_progress");

    const completed = await updateGraduationMilestoneInWorkspace(
      db,
      userA.workspaceId,
      toeic!.id,
      { currentValue: toeic!.targetValue }
    );
    expect(completed?.status).toBe("completed");
  });

  it("3. Chat Messages pagination & scoped clear (không xóa tin của workspace khác)", async () => {
    const baseMs = Date.now() - 10_000;
    for (let i = 0; i < 4; i++) {
      await insertChatMessageInWorkspace(db, userA.workspaceId, userA.id, {
        role: i % 2 === 0 ? "user" : "assistant",
        content: `Msg A #${i + 1}`,
        toolCalls: i === 1 ? { usedModelId: "gemini-3.5-flash-lite", toolResults: [] } : null,
        createdAt: new Date(baseMs + i * 1000),
      });
    }
    await insertChatMessageInWorkspace(db, userB.workspaceId, userB.id, {
      role: "user",
      content: "Private Msg B",
      createdAt: new Date(baseMs + 5000),
    });

    const page1 = await listChatMessagesByWorkspace(db, userA.workspaceId, {
      limit: 2,
    });
    expect(page1.rows).toHaveLength(2);
    expect(page1.hasMore).toBe(true);
    expect(page1.rows.map((r) => r.content)).toEqual(["Msg A #3", "Msg A #4"]);

    const page2 = await listChatMessagesByWorkspace(db, userA.workspaceId, {
      limit: 2,
      beforeCreatedAt: new Date(page1.nextCursor!),
    });
    expect(page2.rows.map((r) => r.content)).toEqual(["Msg A #1", "Msg A #2"]);

    // Clear A must NOT delete B
    const cleared = await clearChatMessagesInWorkspace(db, userA.workspaceId);
    expect(cleared.deletedCount).toBe(4);
    expect(
      (await listChatMessagesByWorkspace(db, userA.workspaceId)).rows
    ).toHaveLength(0);
    expect(
      (await listChatMessagesByWorkspace(db, userB.workspaceId)).rows
    ).toHaveLength(1);
  });

  it("4. Push Subscriptions upsert isolation & Notification Log atomic idempotency", async () => {
    const sharedEndpoint = `https://push.studyflow.test/ep/${crypto.randomUUID()}`;

    await upsertPushSubscriptionInWorkspace(db, userA.workspaceId, userA.id, {
      endpoint: sharedEndpoint,
      p256dh: "p256dh-key-v1-aaaaaaaaaa",
      auth: "auth-v1-aaaa",
    });
    // Upsert same endpoint in same workspace updates instead of duplicating
    await upsertPushSubscriptionInWorkspace(db, userA.workspaceId, userA.id, {
      endpoint: sharedEndpoint,
      p256dh: "p256dh-key-v2-bbbbbbbbbb",
      auth: "auth-v2-bbbb",
    });
    // Same endpoint in Workspace B is isolated
    await upsertPushSubscriptionInWorkspace(db, userB.workspaceId, userB.id, {
      endpoint: sharedEndpoint,
      p256dh: "p256dh-key-b-cccccccccc",
      auth: "auth-b-cccc",
    });

    expect(
      await countActivePushSubscriptionsByWorkspace(db, userA.workspaceId)
    ).toBe(1);
    expect(
      await countActivePushSubscriptionsByWorkspace(db, userB.workspaceId)
    ).toBe(1);

    await deletePushSubscriptionsInWorkspace(
      db,
      userA.workspaceId,
      sharedEndpoint
    );
    expect(
      await countActivePushSubscriptionsByWorkspace(db, userA.workspaceId)
    ).toBe(0);
    expect(
      await countActivePushSubscriptionsByWorkspace(db, userB.workspaceId)
    ).toBe(1);

    // Atomic notification idempotency via ON CONFLICT (workspace_id, reference_key) DO NOTHING
    const refKey = `morning:2026-11-29:${crypto.randomUUID().slice(0, 6)}`;
    const r1 = await reserveOrInsertNotificationLogInWorkspace(
      db,
      userA.workspaceId,
      userA.id,
      {
        type: "morning_brief",
        referenceKey: refKey,
        title: "Bản tin sáng",
        body: "Hôm nay bạn có 2 phiên tự học.",
      }
    );
    const r2 = await reserveOrInsertNotificationLogInWorkspace(
      db,
      userA.workspaceId,
      userA.id,
      {
        type: "morning_brief",
        referenceKey: refKey,
        title: "Bản tin sáng (duplicate)",
        body: "Không được chèn trùng.",
      }
    );
    // Workspace B can still use the same referenceKey independently
    const rB = await reserveOrInsertNotificationLogInWorkspace(
      db,
      userB.workspaceId,
      userB.id,
      {
        type: "morning_brief",
        referenceKey: refKey,
        title: "Bản tin sáng B",
        body: "Workspace B độc lập.",
      }
    );

    expect(r1.inserted).toBe(true);
    expect(r2.inserted).toBe(false);
    expect(rB.inserted).toBe(true);

    const logsA = await listRecentNotificationLogsByWorkspace(
      db,
      userA.workspaceId,
      10
    );
    expect(logsA.filter((l) => l.referenceKey === refKey)).toHaveLength(1);
  });

  it("5. Scoped Demo Seed Reset (0% trùng lịch, cô lập workspace) & Postgres Health", async () => {
    const health = await checkPostgresConnectivity(db);
    expect(health.reachable).toBe(true);

    // Create a subject in Workspace B before resetting Workspace A
    const subjB = await createSubjectInWorkspace(db, userB.workspaceId, userB.id, {
      name: "Môn riêng của Tenant B",
    });

    const summary = await seedDemoDatasetForWorkspace(
      db,
      {
        workspaceId: userA.workspaceId,
        userId: userA.id,
        timezone: "Asia/Ho_Chi_Minh",
      },
      { reset: true }
    );

    expect(summary.invariantValid).toBe(true);
    expect(summary.fixedBlocksCount).toBe(4);
    expect(summary.goalsCount).toBe(1);
    expect(summary.tasksCount).toBe(4);
    expect(summary.sessionsCount).toBeGreaterThan(0);

    // Workspace B data remains completely untouched
    const subjectsB = await db
      .select()
      .from(schema.subjects)
      .where(inArray(schema.subjects.id, [subjB.id]));
    expect(subjectsB).toHaveLength(1);
    expect(subjectsB[0].name).toBe("Môn riêng của Tenant B");
  }, 20_000);
});
