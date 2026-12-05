import crypto from "node:crypto";
import { validationError } from "@/lib/http/errors";

export const MAX_UPLOAD_RAW_BYTES = 5 * 1024 * 1024; // 5 MB trước nén cho ảnh (SECURITY_TENANCY.md §6)
export const MAX_UPLOAD_PDF_BYTES = 15 * 1024 * 1024; // 15 MB cho tài liệu môn học PDF
export const MAX_COMPRESSED_IMAGE_BYTES = 400 * 1024; // 400 KB sau nén WebP

export const ASSET_CATEGORIES = [
  "subjects",
  "avatars",
  "documents",
  "misc",
] as const;

export type AssetCategory = (typeof ASSET_CATEGORIES)[number];

export type DetectedMediaKind = "image" | "pdf";
export type DetectedMediaFormat = "png" | "jpeg" | "webp" | "pdf";

export interface DetectedFileMagic {
  kind: DetectedMediaKind;
  format: DetectedMediaFormat;
  mimeType: "image/png" | "image/jpeg" | "image/webp" | "application/pdf";
  ext: "png" | "jpg" | "webp" | "pdf";
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const WORKSPACE_ASSET_KEY_REGEX =
  /^workspaces\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(subjects|avatars|documents|misc)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(webp|pdf)$/i;

/**
 * Kiểm tra chữ ký nhị phân (Magic Bytes) thực tế của file.
 * Tuyệt đối không tin `file.type` hay đuôi file từ client (SECURITY_TENANCY.md §6).
 * Chỉ chấp nhận 4 định dạng: PNG, JPEG, WebP, PDF.
 */
export function detectFileMagicBytes(
  bytes: Uint8Array
): DetectedFileMagic | null {
  if (!bytes || bytes.byteLength < 4) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return {
      kind: "image",
      format: "png",
      mimeType: "image/png",
      ext: "png",
    };
  }

  // JPEG: FF D8 FF
  if (
    bytes.byteLength >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return {
      kind: "image",
      format: "jpeg",
      mimeType: "image/jpeg",
      ext: "jpg",
    };
  }

  // WebP: RIFF....WEBP (bytes 0..3 = "RIFF" & bytes 8..11 = "WEBP")
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return {
      kind: "image",
      format: "webp",
      mimeType: "image/webp",
      ext: "webp",
    };
  }

  // PDF: %PDF- (25 50 44 46 2D)
  if (
    bytes.byteLength >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return {
      kind: "pdf",
      format: "pdf",
      mimeType: "application/pdf",
      ext: "pdf",
    };
  }

  return null;
}

export function assertRawUploadSize(
  byteLength: number,
  maxBytes: number = MAX_UPLOAD_RAW_BYTES
): void {
  if (!Number.isFinite(byteLength) || byteLength <= 0) {
    throw validationError("Tệp tải lên bị rỗng hoặc không hợp lệ.");
  }
  if (byteLength > maxBytes) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    throw validationError(
      `Tệp tải lên vượt quá dung lượng cho phép (tối đa ${maxMb}MB).`
    );
  }
}

export function buildWorkspaceAssetKey(
  workspaceId: string,
  category: AssetCategory,
  ext: "webp" | "pdf",
  assetUuid: string = crypto.randomUUID()
): string {
  const cleanWorkspaceId = workspaceId.trim().toLowerCase();
  const cleanUuid = assetUuid.trim().toLowerCase();

  if (!UUID_REGEX.test(cleanWorkspaceId)) {
    throw validationError("Mã workspace không hợp lệ khi tạo khóa tệp.");
  }
  if (!UUID_REGEX.test(cleanUuid)) {
    throw validationError("Mã UUID tệp không hợp lệ.");
  }
  if (!(ASSET_CATEGORIES as readonly string[]).includes(category)) {
    throw validationError("Danh mục lưu trữ tệp không hợp lệ.");
  }

  return `workspaces/${cleanWorkspaceId}/${category}/${cleanUuid}.${ext}`;
}

export interface ParsedWorkspaceAssetKey {
  key: string;
  workspaceId: string;
  category: AssetCategory;
  assetUuid: string;
  ext: "webp" | "pdf";
  contentType: "image/webp" | "application/pdf";
}

/**
 * Kiểm tra nghiêm ngặt định dạng key `workspaces/{workspaceId}/{category}/{uuid}.{webp|pdf}`.
 * Chặn tuyệt đối path traversal (`..`, `\`, ký tự đặc biệt, đuôi file lạ).
 */
export function parseWorkspaceAssetKey(
  rawKey: string | null | undefined
): ParsedWorkspaceAssetKey | null {
  if (!rawKey) return null;
  const trimmed = rawKey.trim();
  if (
    trimmed.includes("..") ||
    trimmed.includes("\\") ||
    trimmed.includes("\0")
  ) {
    return null;
  }

  const match = WORKSPACE_ASSET_KEY_REGEX.exec(trimmed);
  if (!match) return null;

  const workspaceId = match[1].toLowerCase();
  const category = match[2] as AssetCategory;
  const assetUuid = match[3].toLowerCase();
  const ext = match[4].toLowerCase() as "webp" | "pdf";

  return {
    key: `workspaces/${workspaceId}/${category}/${assetUuid}.${ext}`,
    workspaceId,
    category,
    assetUuid,
    ext,
    contentType: ext === "pdf" ? "application/pdf" : "image/webp",
  };
}
