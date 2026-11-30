import fs from "node:fs";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { ApiError } from "@/lib/http/errors";
import { parseWorkspaceAssetKey } from "./media-validator";

export type StorageBackendKind = "r2" | "local-dev";

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicBaseUrl: string | null;
  endpoint: string;
}

export interface StoredObjectPayload {
  bytes: Uint8Array;
  contentType: string;
  contentLength: number;
  etag?: string;
  backend: StorageBackendKind;
}

export interface HeadStorageObjectResult {
  exists: true;
  contentType: string;
  contentLength: number;
  etag?: string;
  backend: StorageBackendKind;
}

export const LOCAL_DEV_UPLOADS_ROOT = path.resolve(
  process.cwd(),
  "data",
  "uploads"
);

let cachedR2Client: { signature: string; client: S3Client } | null = null;

export function getR2Config(): R2Config | null {
  const accountId = process.env.R2_ACCOUNT_ID?.trim() || "";
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() || "";
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() || "";
  const bucketName = process.env.R2_BUCKET_NAME?.trim() || "";
  const publicBaseUrl = process.env.R2_PUBLIC_BASE_URL?.trim() || null;

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
    return null;
  }

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    publicBaseUrl,
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
  };
}

export function isR2Configured(): boolean {
  return getR2Config() !== null;
}

export function getActiveStorageBackend(): StorageBackendKind {
  return isR2Configured() ? "r2" : "local-dev";
}

function getOrCreateR2Client(cfg: R2Config): S3Client {
  const signature = `${cfg.accountId}:${cfg.accessKeyId}:${cfg.bucketName}`;
  if (cachedR2Client && cachedR2Client.signature === signature) {
    return cachedR2Client.client;
  }

  const client = new S3Client({
    region: "auto",
    endpoint: cfg.endpoint,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
    // Tương thích 100% với Cloudflare R2 khi dùng @aws-sdk/client-s3 v3.729+
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });

  cachedR2Client = { signature, client };
  return client;
}

function assertLocalFallbackAllowed(): void {
  if (process.env.NODE_ENV === "production") {
    throw new ApiError(
      "INTERNAL_ERROR",
      "Hệ thống lưu trữ Cloudflare R2 chưa được cấu hình trên môi trường production."
    );
  }
}

function resolveLocalDevObjectPath(canonicalKey: string): string {
  const parsed = parseWorkspaceAssetKey(canonicalKey);
  if (!parsed) {
    throw new Error("Invalid workspace asset key.");
  }
  const resolved = path.resolve(LOCAL_DEV_UPLOADS_ROOT, ...parsed.key.split("/"));
  if (!resolved.startsWith(LOCAL_DEV_UPLOADS_ROOT + path.sep)) {
    throw new Error("Path traversal blocked.");
  }
  return resolved;
}

function isS3NotFoundError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as {
    name?: string;
    Code?: string;
    $metadata?: { httpStatusCode?: number };
  };
  return (
    err.name === "NoSuchKey" ||
    err.name === "NotFound" ||
    err.Code === "NoSuchKey" ||
    err.$metadata?.httpStatusCode === 404
  );
}

/**
 * Lưu object theo canonical key `workspaces/{workspaceId}/{category}/{uuid}.{webp|pdf}`.
 * Ưu tiên Cloudflare R2 khi cấu hình đầy đủ `R2_*`; fallback đĩa local trong dev/test (cấm trên production — ADR-004).
 */
export async function putStorageObject(params: {
  key: string;
  body: Uint8Array;
  contentType: string;
  cacheControl?: string;
}): Promise<{ backend: StorageBackendKind; key: string; sizeBytes: number }> {
  const parsed = parseWorkspaceAssetKey(params.key);
  if (!parsed) {
    throw new Error("Refusing to write object with invalid canonical asset key.");
  }

  const cfg = getR2Config();
  if (cfg) {
    const client = getOrCreateR2Client(cfg);
    await client.send(
      new PutObjectCommand({
        Bucket: cfg.bucketName,
        Key: parsed.key,
        Body: params.body,
        ContentType: params.contentType,
        CacheControl: params.cacheControl ?? "private, max-age=3600",
      })
    );
    return {
      backend: "r2",
      key: parsed.key,
      sizeBytes: params.body.byteLength,
    };
  }

  assertLocalFallbackAllowed();
  const diskPath = resolveLocalDevObjectPath(parsed.key);
  fs.mkdirSync(path.dirname(diskPath), { recursive: true });
  fs.writeFileSync(diskPath, params.body);

  return {
    backend: "local-dev",
    key: parsed.key,
    sizeBytes: params.body.byteLength,
  };
}

export async function getStorageObject(
  key: string
): Promise<StoredObjectPayload | null> {
  const parsed = parseWorkspaceAssetKey(key);
  if (!parsed) return null;

  const cfg = getR2Config();
  if (cfg) {
    const client = getOrCreateR2Client(cfg);
    try {
      const res = await client.send(
        new GetObjectCommand({
          Bucket: cfg.bucketName,
          Key: parsed.key,
        })
      );
      if (!res.Body) return null;
      const bytes = await res.Body.transformToByteArray();
      return {
        bytes,
        contentType: res.ContentType || parsed.contentType,
        contentLength: res.ContentLength ?? bytes.byteLength,
        etag: res.ETag,
        backend: "r2",
      };
    } catch (error) {
      if (isS3NotFoundError(error)) {
        return null;
      }
      throw error;
    }
  }

  assertLocalFallbackAllowed();
  const diskPath = resolveLocalDevObjectPath(parsed.key);
  if (!fs.existsSync(diskPath)) return null;
  const buf = fs.readFileSync(diskPath);
  const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);

  return {
    bytes,
    contentType: parsed.contentType,
    contentLength: bytes.byteLength,
    backend: "local-dev",
  };
}

export async function headStorageObject(
  key: string
): Promise<HeadStorageObjectResult | null> {
  const parsed = parseWorkspaceAssetKey(key);
  if (!parsed) return null;

  const cfg = getR2Config();
  if (cfg) {
    const client = getOrCreateR2Client(cfg);
    try {
      const res = await client.send(
        new HeadObjectCommand({
          Bucket: cfg.bucketName,
          Key: parsed.key,
        })
      );
      return {
        exists: true,
        contentType: res.ContentType || parsed.contentType,
        contentLength: res.ContentLength ?? 0,
        etag: res.ETag,
        backend: "r2",
      };
    } catch (error) {
      if (isS3NotFoundError(error)) {
        return null;
      }
      throw error;
    }
  }

  assertLocalFallbackAllowed();
  const diskPath = resolveLocalDevObjectPath(parsed.key);
  if (!fs.existsSync(diskPath)) return null;
  const stat = fs.statSync(diskPath);
  return {
    exists: true,
    contentType: parsed.contentType,
    contentLength: stat.size,
    backend: "local-dev",
  };
}

export async function deleteStorageObject(
  key: string
): Promise<{ deleted: boolean; backend: StorageBackendKind }> {
  const parsed = parseWorkspaceAssetKey(key);
  if (!parsed) {
    return { deleted: false, backend: getActiveStorageBackend() };
  }

  const cfg = getR2Config();
  if (cfg) {
    const client = getOrCreateR2Client(cfg);
    await client.send(
      new DeleteObjectCommand({
        Bucket: cfg.bucketName,
        Key: parsed.key,
      })
    );
    return { deleted: true, backend: "r2" };
  }

  assertLocalFallbackAllowed();
  const diskPath = resolveLocalDevObjectPath(parsed.key);
  if (fs.existsSync(diskPath)) {
    fs.unlinkSync(diskPath);
    return { deleted: true, backend: "local-dev" };
  }
  return { deleted: false, backend: "local-dev" };
}
