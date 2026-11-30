import fs from "node:fs";
import path from "node:path";

export { resolveAssetServeUrl, isWorkspaceR2AssetKey } from "./asset-url";

/**
 * Thư mục tương thích ngược cho ảnh cũ v1.0 (`data/uploads/subjects/...`) ở môi trường dev local.
 * Mọi upload mới v2 BẮT BUỘC đi qua `src/server/services/media.service.ts` + Cloudflare R2 (`src/lib/storage/r2.ts`).
 */
export const LEGACY_UPLOADS_ROOT = path.resolve(
  process.cwd(),
  "data",
  "uploads"
);

const EXT_TO_MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

export function getLegacyMimeFromFilename(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return EXT_TO_MIME[ext] || "application/octet-stream";
}

export function resolveLegacyLocalUploadPath(
  segments: string[]
): string | null {
  if (process.env.NODE_ENV === "production") return null;
  if (segments.length !== 2 || segments[0] !== "subjects") return null;
  if (
    segments.some(
      (s) => !s || s.includes("..") || s.includes("/") || s.includes("\\")
    )
  ) {
    return null;
  }

  const joined = path.resolve(LEGACY_UPLOADS_ROOT, ...segments);
  if (!joined.startsWith(LEGACY_UPLOADS_ROOT + path.sep)) return null;
  if (!fs.existsSync(joined)) return null;
  return joined;
}

export function deleteLegacyLocalUploadByUrl(
  imageUrl: string | null | undefined
): void {
  if (process.env.NODE_ENV === "production") return;
  if (!imageUrl || !imageUrl.startsWith("/api/uploads/subjects/")) return;

  const rel = imageUrl.replace(/^\/api\/uploads\//, "");
  const segments = rel.split("/").filter(Boolean);
  const diskPath = resolveLegacyLocalUploadPath(segments);
  if (!diskPath) return;

  try {
    fs.unlinkSync(diskPath);
  } catch {
    // ignore cleanup failure on legacy local disk
  }
}
