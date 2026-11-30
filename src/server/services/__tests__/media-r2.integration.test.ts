import crypto from "node:crypto";
import { existsSync } from "node:fs";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import {
  STORAGE_QUOTA_PERIOD,
  STORAGE_QUOTA_RESET_AT,
} from "@/config/ai-plans";
import * as schema from "@/db/pg/schema";
import { ApiError } from "@/lib/http/errors";
import {
  MAX_COMPRESSED_IMAGE_BYTES,
  parseWorkspaceAssetKey,
} from "@/lib/storage/media-validator";
import {
  deleteStorageObject,
  getActiveStorageBackend,
  headStorageObject,
  isR2Configured,
} from "@/lib/storage/r2";
import { ensureUserAndDefaultWorkspace } from "@/server/auth/bootstrap";
import { ensureWorkspaceQuotaRowInWorkspace } from "@/server/repositories/quotas.repository";
import {
  deleteWorkspaceAssetsAndReleaseQuota,
  readWorkspaceAssetForUser,
  rollbackUploadedWorkspaceMedia,
  uploadWorkspaceMedia,
} from "../media.service";

if (existsSync(".env.local") && typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // Optional local env
  }
}

const DATABASE_URL = process.env.DATABASE_URL?.trim();
const describeLive = DATABASE_URL ? describe : describe.skip;

async function createSamplePngBytes(
  width = 640,
  height = 480
): Promise<Uint8Array> {
  const buf = await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 37, g: 99, b: 235, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

describeLive(
  `Phase 6: Media Pipeline (${isR2Configured() ? "Live Cloudflare R2" : "Local Dev Fallback"}) & Storage Quota — Live Supabase Postgres`,
  () => {
    let sqlClient: postgres.Sql;
    let db: PostgresJsDatabase<typeof schema>;
    const createdUserIds: string[] = [];
    const trackedAssetKeys = new Set<string>();

    let tenantA: { userId: string; workspaceId: string };
    let tenantB: { userId: string; workspaceId: string };

    beforeAll(async () => {
      sqlClient = postgres(DATABASE_URL!, { prepare: false, max: 6 });
      db = drizzle(sqlClient, { schema });

      const runId = crypto.randomUUID().slice(0, 8);
      const userAId = crypto.randomUUID();
      const userBId = crypto.randomUUID();
      createdUserIds.push(userAId, userBId);

      const bootA = await ensureUserAndDefaultWorkspace(db, {
        id: userAId,
        email: `phase6-media-a-${runId}@test.studyflow.local`,
        fullName: "Phase 6 Media Tenant A",
      });
      const bootB = await ensureUserAndDefaultWorkspace(db, {
        id: userBId,
        email: `phase6-media-b-${runId}@test.studyflow.local`,
        fullName: "Phase 6 Media Tenant B",
      });

      tenantA = { userId: bootA.user.id, workspaceId: bootA.defaultWorkspace.id };
      tenantB = { userId: bootB.user.id, workspaceId: bootB.defaultWorkspace.id };
    }, 30_000);

    afterAll(async () => {
      for (const key of trackedAssetKeys) {
        await deleteStorageObject(key).catch(() => undefined);
      }
      if (createdUserIds.length > 0 && db) {
        await db
          .delete(schema.users)
          .where(inArray(schema.users.id, createdUserIds));
      }
      if (sqlClient) {
        await sqlClient.end({ timeout: 5 });
      }
    }, 30_000);

    it(
      "uploads compressed WebP to R2, enforces Zero-IDOR read isolation, and deletes object + releases storage_kb",
      async () => {
        const samplePng = await createSamplePngBytes(800, 600);
        const uploaded = await uploadWorkspaceMedia(
          db,
          {
            userId: tenantA.userId,
            workspaceId: tenantA.workspaceId,
            plan: "free",
          },
          {
            rawBytes: samplePng,
            category: "subjects",
            allowedKinds: ["image"],
          }
        );
        trackedAssetKeys.add(uploaded.assetKey);

        // Verify backend & canonical key format
        expect(uploaded.backend).toBe(getActiveStorageBackend());
        expect(uploaded.mimeType).toBe("image/webp");
        expect(uploaded.sizeBytes).toBeLessThanOrEqual(
          MAX_COMPRESSED_IMAGE_BYTES
        );
        expect(uploaded.sizeKb).toBeGreaterThanOrEqual(1);
        expect(uploaded.serveUrl).toBe(`/api/uploads/${uploaded.assetKey}`);

        const parsed = parseWorkspaceAssetKey(uploaded.assetKey);
        expect(parsed?.workspaceId).toBe(tenantA.workspaceId);

        // Verify object physically exists in R2 (or local fallback)
        const headBefore = await headStorageObject(uploaded.assetKey);
        expect(headBefore).not.toBeNull();
        expect(headBefore?.contentLength).toBe(uploaded.sizeBytes);

        // Verify storage_kb ledger incremented in Postgres
        const [quotaAfterUpload] = await db
          .select()
          .from(schema.workspaceQuotas)
          .where(
            and(
              eq(schema.workspaceQuotas.workspaceId, tenantA.workspaceId),
              eq(schema.workspaceQuotas.period, STORAGE_QUOTA_PERIOD),
              eq(schema.workspaceQuotas.quotaType, "storage_kb")
            )
          );
        expect(quotaAfterUpload?.used).toBe(uploaded.sizeKb);

        // Owner A reads asset successfully
        const segments = uploaded.assetKey.split("/");
        const ownerRead = await readWorkspaceAssetForUser(
          db,
          { workspaceId: tenantA.workspaceId },
          segments
        );
        expect(ownerRead).not.toBeNull();
        expect(ownerRead?.contentType).toBe("image/webp");
        expect(ownerRead?.bytes.byteLength).toBe(uploaded.sizeBytes);

        // ZERO-IDOR CHECK: Tenant B MUST receive null (404) for Tenant A's asset
        const crossTenantRead = await readWorkspaceAssetForUser(
          db,
          { workspaceId: tenantB.workspaceId },
          segments
        );
        expect(crossTenantRead).toBeNull();

        // ZERO-IDOR DELETE CHECK: Tenant B cannot delete Tenant A's object
        const crossDelete = await deleteWorkspaceAssetsAndReleaseQuota(
          db,
          tenantB.workspaceId,
          [{ assetKey: uploaded.assetKey, assetSizeBytes: uploaded.sizeBytes }]
        );
        expect(crossDelete.deletedCount).toBe(0);
        expect(await headStorageObject(uploaded.assetKey)).not.toBeNull();

        // Owner A deletes object & releases storage_kb back to 0
        const ownerDelete = await deleteWorkspaceAssetsAndReleaseQuota(
          db,
          tenantA.workspaceId,
          [{ assetKey: uploaded.assetKey, assetSizeBytes: uploaded.sizeBytes }]
        );
        expect(ownerDelete.deletedCount).toBe(1);
        expect(ownerDelete.releasedKb).toBe(uploaded.sizeKb);
        trackedAssetKeys.delete(uploaded.assetKey);

        // Verify object physically gone from R2
        const headAfterDelete = await headStorageObject(uploaded.assetKey);
        expect(headAfterDelete).toBeNull();

        const [quotaAfterDelete] = await db
          .select()
          .from(schema.workspaceQuotas)
          .where(
            and(
              eq(schema.workspaceQuotas.workspaceId, tenantA.workspaceId),
              eq(schema.workspaceQuotas.period, STORAGE_QUOTA_PERIOD),
              eq(schema.workspaceQuotas.quotaType, "storage_kb")
            )
          );
        expect(quotaAfterDelete?.used).toBe(0);
      },
      30_000
    );

    it(
      "enforces storage_kb limit (402 QUOTA_EXCEEDED) and cleans up R2 + quota on rollback",
      async () => {
        // 1. Test rollback (simulating Vision 402/429 or DB failure after upload)
        const samplePng = await createSamplePngBytes(320, 240);
        const uploaded = await uploadWorkspaceMedia(
          db,
          {
            userId: tenantA.userId,
            workspaceId: tenantA.workspaceId,
            plan: "free",
          },
          {
            rawBytes: samplePng,
            category: "subjects",
          }
        );
        trackedAssetKeys.add(uploaded.assetKey);
        expect(await headStorageObject(uploaded.assetKey)).not.toBeNull();

        await rollbackUploadedWorkspaceMedia(
          db,
          tenantA.workspaceId,
          uploaded,
          "test-rollback"
        );
        trackedAssetKeys.delete(uploaded.assetKey);

        expect(await headStorageObject(uploaded.assetKey)).toBeNull();

        const [quotaAfterRollback] = await db
          .select()
          .from(schema.workspaceQuotas)
          .where(
            and(
              eq(schema.workspaceQuotas.workspaceId, tenantA.workspaceId),
              eq(schema.workspaceQuotas.period, STORAGE_QUOTA_PERIOD),
              eq(schema.workspaceQuotas.quotaType, "storage_kb")
            )
          );
        expect(quotaAfterRollback?.used).toBe(0);

        // 2. Test 402 QUOTA_EXCEEDED when storage_kb is exhausted on tenantB
        const quotaRow = await ensureWorkspaceQuotaRowInWorkspace(
          db,
          tenantB.workspaceId,
          tenantB.userId,
          {
            period: STORAGE_QUOTA_PERIOD,
            quotaType: "storage_kb",
            quotaLimit: 20_480,
            resetAt: STORAGE_QUOTA_RESET_AT,
          }
        );

        // Fill tenantB storage to its exact limit (20,480 KB)
        await db
          .update(schema.workspaceQuotas)
          .set({ used: quotaRow.quotaLimit })
          .where(eq(schema.workspaceQuotas.id, quotaRow.id));

        let caught: unknown = null;
        try {
          await uploadWorkspaceMedia(
            db,
            {
              userId: tenantB.userId,
              workspaceId: tenantB.workspaceId,
              plan: "free",
            },
            {
              rawBytes: samplePng,
              category: "subjects",
            }
          );
        } catch (err) {
          caught = err;
        }

        expect(caught).toBeInstanceOf(ApiError);
        expect((caught as ApiError).code).toBe("QUOTA_EXCEEDED");
        expect((caught as ApiError).status).toBe(402);
        expect((caught as ApiError).quota).toMatchObject({
          bucket: "storage_kb",
        });
      },
      30_000
    );
  }
);
