import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const UPLOADS_ROOT = path.resolve(process.cwd(), "data", "uploads");
export const SUBJECT_UPLOADS_DIR = path.join(UPLOADS_ROOT, "subjects");

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

const EXT_TO_MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

export function getMimeFromFilename(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return EXT_TO_MIME[ext] || "application/octet-stream";
}

export async function saveSubjectImageFile(
  file: File
): Promise<{ publicUrl: string; diskPath: string; bytes: Uint8Array; mimeType: string }> {
  const mimeType = file.type || "image/jpeg";
  const ext = MIME_TO_EXT[mimeType.toLowerCase()] || "jpg";
  fs.mkdirSync(SUBJECT_UPLOADS_DIR, { recursive: true });

  const fileName = `${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const diskPath = path.join(SUBJECT_UPLOADS_DIR, fileName);
  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);

  fs.writeFileSync(diskPath, bytes);

  return {
    publicUrl: `/api/uploads/subjects/${fileName}`,
    diskPath,
    bytes,
    mimeType,
  };
}

export function deleteSubjectImageByUrl(imageUrl: string | null | undefined): void {
  if (!imageUrl || !imageUrl.startsWith("/api/uploads/")) return;
  const rel = imageUrl.replace(/^\/api\/uploads\//, "");
  const resolved = path.resolve(UPLOADS_ROOT, rel);
  // Bảo vệ chống path traversal
  if (!resolved.startsWith(UPLOADS_ROOT)) return;
  if (fs.existsSync(resolved)) {
    try {
      fs.unlinkSync(resolved);
    } catch {
      // ignore
    }
  }
}

export function resolveSafeUploadPath(segments: string[]): string | null {
  if (segments.length === 0) return null;
  const joined = path.resolve(UPLOADS_ROOT, ...segments);
  if (!joined.startsWith(UPLOADS_ROOT + path.sep)) return null;
  if (!fs.existsSync(joined)) return null;
  return joined;
}
