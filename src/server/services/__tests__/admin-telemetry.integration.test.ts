import crypto from "node:crypto";
import { existsSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "@/db/pg/schema";
import { ApiError } from "@/lib/http/errors";
import {
  ensureUserAndDefaultWorkspace,
  isBootstrapAdminEmail,
  parseAdminBootstrapEmails,
} from "@/server/auth/bootstrap";
import {
  assertAdminRole,
  type WorkspaceContext,
} from "@/server/auth/workspace-context";
import { insertAiUsageLogInWorkspace } from "@/server/repositories/ai-usage-logs.repository";
import { reserveOrInsertNotificationLogInWorkspace } from "@/server/repositories/notification-logs.repository";
import {
  deriveCronHealthStatus,
  getAdminTelemetrySnapshot,
} from "@/server/services/admin-telemetry.service";

if (existsSync(".env.local") && typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // Optional local env
  }
}

const DATABASE_URL = process.env.DATABASE_URL?.trim();
const describeLive = DATABASE_URL ? describe : describe.skip;

describe("Phase 10: Admin Guard & Bootstrap Unit Contracts", () => {
  const baseCtx: WorkspaceContext = {
    userId: "00000000-0000-4000-8000-000000000001",
    workspaceId: "00000000-0000-4000-8000-000000000002",
    role: "user",
    persona: "student",
    plan: "free",
    timezone: "Asia/Ho_Chi_Minh",
    requestId: "req-test-1",
  };

  it("rejects non-admin users with 403 FORBIDDEN", () => {
    try {
      assertAdminRole(baseCtx);
      expect.unreachable("Expected non-admin user to throw 403");
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      const apiErr = error as ApiError;
      expect(apiErr.code).toBe("FORBIDDEN");
      expect(apiErr.status).toBe(403);
    }
  });

  it("allows admin role to pass guard", () => {
    const adminCtx: WorkspaceContext = { ...baseCtx, role: "admin" };
    expect(assertAdminRole(adminCtx)).toEqual(adminCtx);
  });

  it("parses ADMIN_BOOTSTRAP_EMAILS safely (case-insensitive, trimmed)", () => {
    const raw = " Admin@StudyFlow.vn , ops@example.com, invalid-entry ";
    const set = parseAdminBootstrapEmails(raw);
    expect(set.size).toBe(2);
    expect(isBootstrapAdminEmail("admin@studyflow.vn", raw)).toBe(true);
    expect(isBootstrapAdminEmail("OPS@example.com", raw)).toBe(true);
    expect(isBootstrapAdminEmail("regular@student.edu.vn", raw)).toBe(false);
  });

  it("derives cron health status accurately", () => {
    expect(
      deriveCronHealthStatus({
        last24hSent: 0,
        last24hFailed: 0,
        windowSent: 0,
        windowFailed: 0,
        byChannel: { web_push: 0, email: 0, in_app: 0 },
        heartbeats: [],
        activePushSubscriptions: 0,
      })
    ).toBe("idle");

    expect(
      deriveCronHealthStatus({
        last24hSent: 9,
        last24hFailed: 1,
        windowSent: 9,
        windowFailed: 1,
        byChannel: { web_push: 9, email: 1, in_app: 0 },
        heartbeats: [],
        activePushSubscriptions: 2,
      })
    ).toBe("healthy");

    expect(
      deriveCronHealthStatus({
        last24hSent: 5,
        last24hFailed: 5,
        windowSent: 5,
        windowFailed: 5,
        byChannel: { web_push: 5, email: 5, in_app: 0 },
        heartbeats: [],
        activePushSubscriptions: 2,
      })
    ).toBe("degraded");
  });
});

describeLive(
  "Phase 10: Admin Telemetry Live Postgres Aggregation & Zero-PII",
  () => {
    let sqlClient: postgres.Sql;
    let db: PostgresJsDatabase<typeof schema>;
    const createdUserIds: string[] = [];

    const runId = crypto.randomUUID().slice(0, 8);
    const secretEmail = `admin-telemetry-secret-${runId}@example.com`;
    const secretPinHash = `scrypt$deadbeef${runId}$cafebabe${runId}`;
    const publicSlug = `admin-cv-${runId}`;

    beforeAll(async () => {
      sqlClient = postgres(DATABASE_URL!, {
        max: 4,
        prepare: false,
        max_pipeline: 1,
      });
      db = drizzle(sqlClient, { schema });

      const userId = crypto.randomUUID();
      createdUserIds.push(userId);

      const { defaultWorkspace } = await ensureUserAndDefaultWorkspace(db, {
        id: userId,
        email: secretEmail,
        fullName: `Telemetry Test ${runId}`,
      });

      await db
        .update(schema.users)
        .set({ role: "admin", onboardingCompletedAt: new Date() })
        .where(eq(schema.users.id, userId));

      await insertAiUsageLogInWorkspace(db, defaultWorkspace.id, userId, {
        requestId: `telemetry-req-1-${runId}`,
        actionType: "chat",
        modelId: "gemini-3.5-flash-lite",
        keySource: "managed",
        promptTokens: 300,
        completionTokens: 200,
        totalTokens: 500,
        quotaCost: 1,
        estimatedUsd: "0.001250",
        status: "success",
        latencyMs: 850,
      });

      await insertAiUsageLogInWorkspace(db, defaultWorkspace.id, userId, {
        requestId: `telemetry-req-2-${runId}`,
        actionType: "ocr_timetable",
        modelId: "gemini-3.8-flash",
        keySource: "byok",
        promptTokens: 1200,
        completionTokens: 400,
        totalTokens: 1600,
        quotaCost: 0,
        estimatedUsd: "0.004000",
        status: "success",
        latencyMs: 2400,
      });

      await db.insert(schema.publicProfiles).values({
        userId,
        workspaceId: defaultWorkspace.id,
        slug: publicSlug,
        visibility: "public",
        displayName: `Showcase ${runId}`,
        headline: "Verified Proof Telemetry Test",
        pinEnabled: true,
        pinHash: secretPinHash,
        viewCount: 42,
        publishedAt: new Date(),
      });

      await reserveOrInsertNotificationLogInWorkspace(
        db,
        defaultWorkspace.id,
        userId,
        {
          type: "session_reminder",
          channel: "email",
          referenceKey: `telemetry-notif-${runId}`,
          title: "Reminder Test",
          body: "Body Test",
          status: "sent",
        }
      );
    });

    afterAll(async () => {
      if (createdUserIds.length > 0) {
        await db
          .delete(schema.users)
          .where(inArray(schema.users.id, createdUserIds));
      }
      await sqlClient.end({ timeout: 5 });
    });

    it("aggregates MAU, AI economics, CV views, cron health and leaks zero PII", async () => {
      const snapshot = await getAdminTelemetrySnapshot(db, { windowDays: 30 });

      expect(snapshot.windowDays).toBe(30);
      expect(snapshot.system.postgresReachable).toBe(true);
      expect(snapshot.users.totalUsers).toBeGreaterThanOrEqual(1);
      expect(snapshot.users.mau30d).toBeGreaterThanOrEqual(1);
      expect(snapshot.ai.totalCalls).toBeGreaterThanOrEqual(2);
      expect(snapshot.ai.managedCalls).toBeGreaterThanOrEqual(1);
      expect(snapshot.ai.byokCalls).toBeGreaterThanOrEqual(1);
      expect(snapshot.ai.p95LatencyMs).toBeGreaterThanOrEqual(850);
      expect(snapshot.publicCv.totalCvViews).toBeGreaterThanOrEqual(42);
      expect(snapshot.cron.last24hSent).toBeGreaterThanOrEqual(1);
      expect(snapshot.cron.byChannel.email).toBeGreaterThanOrEqual(1);

      // Strict Zero-PII Firewall check on serialized telemetry payload
      const serialized = JSON.stringify(snapshot);
      expect(serialized).not.toContain(secretEmail);
      expect(serialized).not.toContain(secretPinHash);
      expect(serialized).not.toContain("encryptedKey");
    });
  }
);
