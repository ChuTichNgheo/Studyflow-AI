import fs from "node:fs";
import { bytesToStorageKb, type UserPlan } from "@/config/ai-plans";
import type { PgExecutor } from "@/db/pg";
import { quotaExceededError } from "@/lib/http/errors";
import { resolveAssetServeUrl } from "@/lib/storage/asset-url";
import {
  processAndOptimizeMedia,
  type ProcessedMediaResult,
} from "@/lib/storage/media-processor";
import {
  MAX_UPLOAD_PDF_BYTES,
  MAX_UPLOAD_RAW_BYTES,
  assertRawUploadSize,
  buildWorkspaceAssetKey,
  parseWorkspaceAssetKey,
  type AssetCategory,
  type DetectedMediaKind,
} from "@/lib/storage/media-validator";
import {
  deleteStorageObject,
  getStorageObject,
  putStorageObject,
  type StorageBackendKind,
} from "@/lib/storage/r2";
import {
  deleteLegacyLocalUploadByUrl,
  getLegacyMimeFromFilename,
  resolveLegacyLocalUploadPath,
} from "@/lib/storage/uploads";
import { logEvent } from "@/server/logger";
import {
  releaseStorageQuotaAtomic,
  reserveStorageQuotaAtomic,
  type QuotaSnapshotDTO,
} from "@/server/repositories/quotas.repository";
import { hasSubjectItemWithAssetKeyInWorkspace } from "@/server/repositories/subject-items.repository";

export interface MediaWorkspaceContext {
  userId: string;
  workspaceId: string;
  plan: UserPlan;
  requestId?: string;
}

export interface UploadedWorkspaceMedia {
  assetKey: string;
  serveUrl: string;
  bytes: Uint8Array;
  mimeType: "image/webp" | "application/pdf";
  ext: "webp" | "pdf";
  sizeBytes: number;
  originalBytes: number;
  sizeKb: number;
  width: number | null;
  height: number | null;
  backend: StorageBackendKind;
  storageQuota: QuotaSnapshotDTO;
}

export interface DeletableWorkspaceAsset {
  assetKey: string | null | undefined;
  assetSizeBytes?: number | null;
}

export interface ReadableWorkspaceAsset {
  bytes: Uint8Array;
  contentType: string;
  contentLength: number;
  etag?: string;
  backend: StorageBackendKind | "legacy-local";
}

function formatMbLabel(kb: number): string {
  if (kb >= 1024) {
    return `${(kb / 1024).toFixed(1)} MB`;
  }
  return `${kb} KB`;
}

/**
 * Pipeline upload media chuẩn v2:
 * 1. Validate size <= 5MB & Magic Bytes (PNG/JPEG/WebP/PDF)
 * 2. Nén ảnh sang WebP <= 400KB + strip EXIF PII bằng `sharp`
 * 3. Khấu trừ nguyên tử `storage_kb` trong Postgres (`workspace_quotas`)
 * 4. Put object lên Cloudflare R2 với UUID key `workspaces/{workspaceId}/{category}/{uuid}.{ext}`
 *    (rollback `storage_kb` ngay lập tức nếu R2 lỗi)
 */
export async function uploadWorkspaceMedia(
  db: PgExecutor,
  ctx: MediaWorkspaceContext,
  params: {
    file?: File;
    rawBytes?: Uint8Array;
    category: AssetCategory;
    allowedKinds?: readonly DetectedMediaKind[];
  }
): Promise<UploadedWorkspaceMedia> {
  let rawBytes: Uint8Array;
  const allowedKinds = params.allowedKinds ?? ["image"];
  const rawLimit = allowedKinds.includes("pdf")
    ? MAX_UPLOAD_PDF_BYTES
    : MAX_UPLOAD_RAW_BYTES;

  if (params.rawBytes) {
    assertRawUploadSize(params.rawBytes.byteLength, rawLimit);
    rawBytes = params.rawBytes;
  } else if (params.file) {
    assertRawUploadSize(params.file.size, rawLimit);
    const arrayBuffer = await params.file.arrayBuffer();
    rawBytes = new Uint8Array(arrayBuffer);
  } else {
    assertRawUploadSize(0);
    throw new Error("Unreachable");
  }

  const processed: ProcessedMediaResult = await processAndOptimizeMedia(
    rawBytes,
    {
      allowedKinds,
    }
  );

  const sizeKb = bytesToStorageKb(processed.sizeBytes);
  const reservation = await reserveStorageQuotaAtomic(
    db,
    ctx.workspaceId,
    ctx.userId,
    ctx.plan,
    sizeKb
  );

  if (!reservation.allowed) {
    throw quotaExceededError(
      `Bạn đã dùng hết dung lượng lưu trữ (${formatMbLabel(
        reservation.snapshot.used
      )} / ${formatMbLabel(
        reservation.snapshot.limit
      )}). Hãy xóa bớt ảnh cũ hoặc nâng cấp gói để tiếp tục tải lên.`,
      {
        bucket: "storage_kb",
        storageKb: reservation.snapshot,
      }
    );
  }

  const effectiveCategory: AssetCategory =
    processed.kind === "pdf" && params.category === "subjects"
      ? "documents"
      : params.category;

  const assetKey = buildWorkspaceAssetKey(
    ctx.workspaceId,
    effectiveCategory,
    processed.ext
  );

  try {
    const stored = await putStorageObject({
      key: assetKey,
      body: processed.bytes,
      contentType: processed.mimeType,
      cacheControl: "private, max-age=3600",
    });

    const serveUrl = resolveAssetServeUrl(stored.key) ?? `/api/uploads/${stored.key}`;

    return {
      assetKey: stored.key,
      serveUrl,
      bytes: processed.bytes,
      mimeType: processed.mimeType,
      ext: processed.ext,
      sizeBytes: processed.sizeBytes,
      originalBytes: processed.originalBytes,
      sizeKb,
      width: processed.width,
      height: processed.height,
      backend: stored.backend,
      storageQuota: reservation.snapshot,
    };
  } catch (error) {
    // Hoàn trả `storage_kb` ngay nếu put R2 thất bại
    await releaseStorageQuotaAtomic(db, ctx.workspaceId, sizeKb).catch(
      () => undefined
    );
    throw error;
  }
}

/**
 * Dọn sạch object vừa upload và hoàn trả `storage_kb` khi bước Vision/DB phía sau thất bại
 * (VD: AI trả 402 QUOTA_EXCEEDED hoặc 429 RATE_LIMITED, đảm bảo 0% file mồ côi).
 */
export async function rollbackUploadedWorkspaceMedia(
  db: PgExecutor,
  workspaceId: string,
  uploaded: Pick<UploadedWorkspaceMedia, "assetKey" | "sizeKb">,
  requestId = "media-rollback"
): Promise<void> {
  try {
    await deleteStorageObject(uploaded.assetKey);
  } catch (err) {
    logEvent({
      level: "warn",
      requestId,
      route: "media.rollback",
      workspaceId,
      errorCode: "R2_ROLLBACK_DELETE_FAILED",
      message: err instanceof Error ? err.message : "Failed to rollback object",
    });
  }

  try {
    await releaseStorageQuotaAtomic(db, workspaceId, uploaded.sizeKb);
  } catch (err) {
    logEvent({
      level: "warn",
      requestId,
      route: "media.rollback",
      workspaceId,
      errorCode: "STORAGE_QUOTA_ROLLBACK_FAILED",
      message:
        err instanceof Error ? err.message : "Failed to rollback storage quota",
    });
  }
}

/**
 * Xóa đồng bộ danh sách object thuộc `workspaceId` trên Cloudflare R2 (hoặc legacy local)
 * và giải phóng dung lượng `storage_kb` tương ứng trong `workspace_quotas`.
 * Chặn tuyệt đối xóa chéo tenant nếu `assetKey` thuộc workspace khác.
 */
export async function deleteWorkspaceAssetsAndReleaseQuota(
  db: PgExecutor,
  workspaceId: string,
  assets: readonly DeletableWorkspaceAsset[],
  requestId = "media-cleanup"
): Promise<{ deletedCount: number; releasedKb: number }> {
  const cleanWorkspaceId = workspaceId.trim().toLowerCase();
  let totalKbToRelease = 0;
  let deletedCount = 0;

  const r2KeysToDelete: string[] = [];
  const legacyUrlsToDelete: string[] = [];

  for (const asset of assets) {
    if (!asset.assetKey) continue;
    const parsed = parseWorkspaceAssetKey(asset.assetKey);
    if (parsed) {
      // Zero-IDOR guard: chỉ cho phép xóa object thuộc chính workspaceId hiện tại
      if (parsed.workspaceId !== cleanWorkspaceId) {
        continue;
      }
      r2KeysToDelete.push(parsed.key);
      totalKbToRelease += bytesToStorageKb(asset.assetSizeBytes);
      continue;
    }

    if (asset.assetKey.startsWith("/api/uploads/subjects/")) {
      legacyUrlsToDelete.push(asset.assetKey);
      totalKbToRelease += bytesToStorageKb(asset.assetSizeBytes);
    }
  }

  if (r2KeysToDelete.length > 0) {
    const settled = await Promise.allSettled(
      r2KeysToDelete.map((key) => deleteStorageObject(key))
    );
    for (const outcome of settled) {
      if (outcome.status === "fulfilled") {
        deletedCount += 1;
      } else {
        logEvent({
          level: "warn",
          requestId,
          route: "media.delete",
          workspaceId,
          errorCode: "R2_DELETE_FAILED",
          message:
            outcome.reason instanceof Error
              ? outcome.reason.message
              : "R2 delete object failed",
        });
      }
    }
  }

  for (const legacyUrl of legacyUrlsToDelete) {
    deleteLegacyLocalUploadByUrl(legacyUrl);
    deletedCount += 1;
  }

  if (totalKbToRelease > 0) {
    try {
      await releaseStorageQuotaAtomic(db, workspaceId, totalKbToRelease);
    } catch (err) {
      logEvent({
        level: "warn",
        requestId,
        route: "media.delete",
        workspaceId,
        errorCode: "STORAGE_QUOTA_RELEASE_FAILED",
        message:
          err instanceof Error
            ? err.message
            : "Failed to release storage quota",
      });
    }
  }

  return {
    deletedCount,
    releasedKb: totalKbToRelease,
  };
}

/**
 * Đọc media an toàn cho proxy `GET /api/uploads/[...path]`.
 * - Chuẩn v2 (`workspaces/{wsId}/{category}/{uuid}.{webp|pdf}`):
 *   BẮT BUỘC `wsId === ctx.workspaceId`, sai trả `null` (route trả 404 chống IDOR & enumeration).
 * - Legacy v1.0 (`subjects/{filename}`, chỉ non-production):
 *   Xác minh DB `subject_items` thuộc `ctx.workspaceId` trước khi trả file local.
 */
export async function readWorkspaceAssetForUser(
  db: PgExecutor,
  ctx: Pick<MediaWorkspaceContext, "workspaceId">,
  segments: string[]
): Promise<ReadableWorkspaceAsset | null> {
  if (!Array.isArray(segments) || segments.length === 0) {
    return null;
  }

  if (
    segments.some(
      (s) => !s || s.includes("..") || s.includes("\\") || s.includes("\0")
    )
  ) {
    return null;
  }

  // Nhánh 1: Canonical v2 key `workspaces/{workspaceId}/{category}/{uuid}.{webp|pdf}`
  if (segments.length === 4 && segments[0] === "workspaces") {
    const candidateKey = segments.join("/");
    const parsed = parseWorkspaceAssetKey(candidateKey);
    if (!parsed) return null;

    if (parsed.workspaceId !== ctx.workspaceId.trim().toLowerCase()) {
      return null;
    }

    const stored = await getStorageObject(parsed.key);
    if (!stored) return null;

    return {
      bytes: stored.bytes,
      contentType: stored.contentType,
      contentLength: stored.contentLength,
      etag: stored.etag,
      backend: stored.backend,
    };
  }

  // Nhánh 2: Legacy v1.0 dev local (`subjects/{filename}`) có kiểm tra sở hữu trong DB
  if (
    process.env.NODE_ENV !== "production" &&
    segments.length === 2 &&
    segments[0] === "subjects"
  ) {
    const legacyAssetKey = `/api/uploads/subjects/${segments[1]}`;
    const owned = await hasSubjectItemWithAssetKeyInWorkspace(
      db,
      ctx.workspaceId,
      legacyAssetKey
    );
    if (!owned) return null;

    const diskPath = resolveLegacyLocalUploadPath(segments);
    if (!diskPath) return null;

    const buf = fs.readFileSync(diskPath);
    const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);

    return {
      bytes,
      contentType: getLegacyMimeFromFilename(diskPath),
      contentLength: bytes.byteLength,
      backend: "legacy-local",
    };
  }

  return null;
}
