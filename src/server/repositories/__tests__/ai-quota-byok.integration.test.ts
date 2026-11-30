import crypto from "node:crypto";
import { existsSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "@/db/pg/schema";
import {
  buildByokAad,
  ByokCryptoError,
  decryptByokKey,
  encryptByokKey,
} from "@/lib/crypto/byok";
import { ApiError } from "@/lib/http/errors";
import { ensureUserAndDefaultWorkspace } from "@/server/auth/bootstrap";
import { listAiUsageLogsByWorkspace } from "../ai-usage-logs.repository";
import {
  ensureWorkspaceQuotaRowInWorkspace,
  refundWorkspaceQuotaAtomic,
  reserveManagedQuotaBundleAtomic,
  reserveWorkspaceQuotaAtomic,
} from "../quotas.repository";
import {
  deleteWorkspaceAiKey,
  getActiveWorkspaceAiKeySecret,
  listWorkspaceAiKeys,
  updateWorkspaceAiKeyState,
  upsertWorkspaceAiKey,
} from "../user-ai-keys.repository";
import { runGuardedAiExecution } from "@/server/services/ai-guard.service";
import { resetRateLimitStore } from "@/server/services/rate-limit.service";

if (existsSync(".env.local") && typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // Optional local env
  }
}

const DATABASE_URL = process.env.DATABASE_URL?.trim();
const describeLive = DATABASE_URL ? describe : describe.skip;

describeLive("Phase 5: Atomic Quota Concurrency & Encrypted BYOK — Live Supabase Postgres", () => {
  let sqlClient: postgres.Sql;
  let db: PostgresJsDatabase<typeof schema>;
  const createdUserIds: string[] = [];

  let tenantA: { userId: string; workspaceId: string };
  let tenantB: { userId: string; workspaceId: string };

  beforeAll(async () => {
    if (!process.env.BYOK_ENCRYPTION_KEY?.trim()) {
      process.env.BYOK_ENCRYPTION_KEY = crypto.randomBytes(32).toString("hex");
    }

    sqlClient = postgres(DATABASE_URL!, { prepare: false, max: 12 });
    db = drizzle(sqlClient, { schema });

    const runId = crypto.randomUUID().slice(0, 8);
    const bootA = await ensureUserAndDefaultWorkspace(db, {
      id: crypto.randomUUID(),
      email: `phase5-a-${runId}@studyflow.test`,
      fullName: "Phase 5 Tenant A",
    });
    const bootB = await ensureUserAndDefaultWorkspace(db, {
      id: crypto.randomUUID(),
      email: `phase5-b-${runId}@studyflow.test`,
      fullName: "Phase 5 Tenant B",
    });

    tenantA = { userId: bootA.user.id, workspaceId: bootA.defaultWorkspace.id };
    tenantB = { userId: bootB.user.id, workspaceId: bootB.defaultWorkspace.id };
    createdUserIds.push(tenantA.userId, tenantB.userId);
  });

  afterAll(async () => {
    resetRateLimitStore();
    if (createdUserIds.length > 0 && db) {
      await db
        .delete(schema.users)
        .where(inArray(schema.users.id, createdUserIds));
    }
    if (sqlClient) {
      await sqlClient.end({ timeout: 5 });
    }
  });

  it("EXIT GATE: 10 parallel atomic quota reservations against limit=5 allow EXACTLY 5 and never exceed limit", async () => {
    const stressPeriod = `2099-05-${crypto.randomUUID().slice(0, 4)}`;
    const resetAt = new Date("2099-06-01T00:00:00.000Z");

    await ensureWorkspaceQuotaRowInWorkspace(
      db,
      tenantA.workspaceId,
      tenantA.userId,
      {
        period: stressPeriod,
        quotaType: "ai_credits_monthly",
        quotaLimit: 5,
        resetAt,
      }
    );

    // Fire 10 concurrent reservations simultaneously
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        reserveWorkspaceQuotaAtomic(db, tenantA.workspaceId, tenantA.userId, {
          period: stressPeriod,
          quotaType: "ai_credits_monthly",
          quotaLimit: 5,
          resetAt,
          cost: 1,
        })
      )
    );

    const allowedCount = results.filter((r) => r.allowed).length;
    const deniedCount = results.filter((r) => !r.allowed).length;

    expect(allowedCount).toBe(5);
    expect(deniedCount).toBe(5);

    const [row] = await db
      .select()
      .from(schema.workspaceQuotas)
      .where(
        and(
          eq(schema.workspaceQuotas.workspaceId, tenantA.workspaceId),
          eq(schema.workspaceQuotas.period, stressPeriod),
          eq(schema.workspaceQuotas.quotaType, "ai_credits_monthly")
        )
      );
    expect(row.used).toBe(5);
    expect(row.quotaLimit).toBe(5);

    // Atomic refund restores quota cleanly
    const refunded = await refundWorkspaceQuotaAtomic(db, tenantA.workspaceId, {
      period: stressPeriod,
      quotaType: "ai_credits_monthly",
      cost: 2,
    });
    expect(refunded?.used).toBe(3);
    expect(refunded?.remaining).toBe(2);
  }, 20_000);

  it("rolls back primary monthly reservation atomically when daily quota rejects inside bundle transaction", async () => {
    const monthlyPeriod = `2098-10-${crypto.randomUUID().slice(0, 4)}`;
    const dailyPeriod = `2098-10-01-${crypto.randomUUID().slice(0, 4)}`;
    const resetAt = new Date("2098-11-01T00:00:00.000Z");

    // Pre-fill daily quota to 1/1 (exhausted)
    await reserveWorkspaceQuotaAtomic(db, tenantA.workspaceId, tenantA.userId, {
      period: dailyPeriod,
      quotaType: "ai_requests_daily",
      quotaLimit: 1,
      resetAt,
      cost: 1,
    });

    const bundleRes = await reserveManagedQuotaBundleAtomic(
      db,
      tenantA.workspaceId,
      tenantA.userId,
      {
        primary: {
          period: monthlyPeriod,
          quotaType: "ocr_monthly",
          quotaLimit: 3,
          resetAt,
          cost: 1,
        },
        daily: {
          period: dailyPeriod,
          quotaType: "ai_requests_daily",
          quotaLimit: 1,
          resetAt,
          cost: 1,
        },
      }
    );

    expect(bundleRes.allowed).toBe(false);
    expect(bundleRes.deniedBucket).toBe("ai_requests_daily");

    // Monthly bucket MUST remain 0 (transaction rolled back cleanly)
    const [monthlyRow] = await db
      .select()
      .from(schema.workspaceQuotas)
      .where(
        and(
          eq(schema.workspaceQuotas.workspaceId, tenantA.workspaceId),
          eq(schema.workspaceQuotas.period, monthlyPeriod),
          eq(schema.workspaceQuotas.quotaType, "ocr_monthly")
        )
      );
    expect(monthlyRow.used).toBe(0);
  }, 20_000);

  it("stores encrypted BYOK isolated per workspace (Zero-IDOR + AAD binding) and never exposes ciphertext in DTO", async () => {
    const secretKeyA = "AIzaSyTenantASecretKeyLiveTest_7788";
    const encryptedA = encryptByokKey(secretKeyA, {
      aad: buildByokAad(tenantA.workspaceId, "google_gemini"),
    });

    const savedA = await upsertWorkspaceAiKey(
      db,
      tenantA.workspaceId,
      tenantA.userId,
      {
        provider: "google_gemini",
        label: "Key cá nhân A",
        encryptedKey: encryptedA.encryptedKey,
        iv: encryptedA.iv,
        authTag: encryptedA.authTag,
        keyVersion: encryptedA.keyVersion,
        maskedLast4: encryptedA.maskedLast4,
        isActive: true,
        lastVerifiedAt: new Date(),
      }
    );

    // Safe DTO never exposes encryptedKey / iv / authTag / plaintext
    expect(savedA.maskedLast4).toBe("…7788");
    expect("encryptedKey" in savedA).toBe(false);
    expect(JSON.stringify(savedA)).not.toContain(secretKeyA);

    // Raw DB row does NOT store plaintext
    const secretRecordA = await getActiveWorkspaceAiKeySecret(
      db,
      tenantA.workspaceId,
      "google_gemini"
    );
    expect(secretRecordA).not.toBeNull();
    expect(secretRecordA!.encryptedKey).not.toContain(secretKeyA);

    // Tenant B cannot list, read, toggle, or delete Tenant A's BYOK key
    expect(await listWorkspaceAiKeys(db, tenantB.workspaceId)).toHaveLength(0);
    expect(
      await getActiveWorkspaceAiKeySecret(db, tenantB.workspaceId, "google_gemini")
    ).toBeNull();
    expect(
      await updateWorkspaceAiKeyState(db, tenantB.workspaceId, "google_gemini", {
        isActive: false,
      })
    ).toBeNull();
    expect(
      await deleteWorkspaceAiKey(db, tenantB.workspaceId, "google_gemini")
    ).toBe(false);

    // Cross-workspace AAD tamper check fails closed
    expect(() =>
      decryptByokKey(secretRecordA!, {
        aad: buildByokAad(tenantB.workspaceId, "google_gemini"),
      })
    ).toThrow(ByokCryptoError);
  });

  it("orchestrates runGuardedAiExecution end-to-end: Managed success, 5xx refund, 402 quota exceeded, and BYOK bypass", async () => {
    resetRateLimitStore();

    // Ensure Managed mode for Tenant B (no BYOK)
    const originalApiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    if (!originalApiKey || originalApiKey.length <= 10) {
      process.env.GOOGLE_GENERATIVE_AI_API_KEY = "AIzaSyManagedPlaceholderForTest_0000";
    }

    try {
      const ctxB = {
        userId: tenantB.userId,
        workspaceId: tenantB.workspaceId,
        plan: "free" as const,
        timezone: "Asia/Ho_Chi_Minh",
        requestId: `req-managed-ok-${crypto.randomUUID().slice(0, 8)}`,
      };

      // 1. Managed AI success: deducts 1 quota & logs tokens + estimatedUsd
      const okRes = await runGuardedAiExecution(db, ctxB, {
        actionType: "chat",
        quotaBucket: "ai_credits_monthly",
        skipRateLimit: true,
        execute: async (runtime) => {
          expect(runtime.keySource).toBe("managed");
          expect(runtime.apiKey).toBeUndefined();
          return {
            result: {
              text: "Xin chào!",
              usage: { promptTokens: 400, completionTokens: 100, totalTokens: 500 },
            },
            usedModelId: "gemini-3.5-flash-lite",
            fallbackUsed: false,
          };
        },
      });

      expect(okRes.keySource).toBe("managed");
      expect(okRes.quota?.primary?.used).toBe(1);
      expect(okRes.usage.totalTokens).toBe(500);
      expect(Number(okRes.estimatedUsd)).toBeGreaterThan(0);

      // 2. Managed AI upstream 503 failure: automatically refunds quota & logs status='refunded'
      const failReqId = `req-managed-503-${crypto.randomUUID().slice(0, 8)}`;
      await expect(
        runGuardedAiExecution(
          db,
          { ...ctxB, requestId: failReqId },
          {
            actionType: "chat",
            quotaBucket: "ai_credits_monthly",
            skipRateLimit: true,
            execute: async () => {
              throw new Error("503 High Demand");
            },
          }
        )
      ).rejects.toMatchObject({ code: "AI_UPSTREAM_UNAVAILABLE", status: 503 });

      const logsAfterRefund = await listAiUsageLogsByWorkspace(
        db,
        tenantB.workspaceId,
        { limit: 10 }
      );
      const refundLog = logsAfterRefund.find((l) => l.requestId === failReqId);
      expect(refundLog?.status).toBe("refunded");
      expect(refundLog?.quotaCost).toBe(0);

      // 3. Managed AI quota exceeded -> 402 QUOTA_EXCEEDED + meta.quota
      await expect(
        runGuardedAiExecution(
          db,
          { ...ctxB, requestId: `req-402-${crypto.randomUUID().slice(0, 8)}` },
          {
            actionType: "ocr_timetable",
            quotaBucket: "ocr_monthly",
            quotaCost: 10, // Free plan OCR limit is 3
            skipRateLimit: true,
            execute: async () => ({
              result: { ok: true },
              usedModelId: "gemini-3.8-flash",
            }),
          }
        )
      ).rejects.toSatisfy((err: unknown) => {
        return (
          err instanceof ApiError &&
          err.code === "QUOTA_EXCEEDED" &&
          err.status === 402 &&
          err.quota !== null
        );
      });

      // 4. BYOK execution on Tenant A bypasses Managed quota and passes decrypted key
      const byokReqId = `req-byok-${crypto.randomUUID().slice(0, 8)}`;
      const byokRes = await runGuardedAiExecution(
        db,
        {
          userId: tenantA.userId,
          workspaceId: tenantA.workspaceId,
          plan: "free",
          timezone: "Asia/Ho_Chi_Minh",
          requestId: byokReqId,
        },
        {
          actionType: "chat",
          quotaBucket: "ai_credits_monthly",
          skipRateLimit: true,
          execute: async (runtime) => {
            expect(runtime.keySource).toBe("byok");
            expect(runtime.apiKey).toBe("AIzaSyTenantASecretKeyLiveTest_7788");
            return {
              result: {
                text: "BYOK OK",
                usage: { promptTokens: 200, completionTokens: 50, totalTokens: 250 },
              },
              usedModelId: "gemini-3.5-flash-lite",
            };
          },
        }
      );

      expect(byokRes.keySource).toBe("byok");
      expect(byokRes.quota?.quotaBypassedByok).toBe(true);

      const logsA = await listAiUsageLogsByWorkspace(db, tenantA.workspaceId, {
        limit: 10,
      });
      const byokLog = logsA.find((l) => l.requestId === byokReqId);
      expect(byokLog?.keySource).toBe("byok");
      expect(byokLog?.quotaCost).toBe(0);
      expect(byokLog?.status).toBe("success");
    } finally {
      if (originalApiKey === undefined) {
        delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
      } else {
        process.env.GOOGLE_GENERATIVE_AI_API_KEY = originalApiKey;
      }
    }
  }, 20_000);
});
