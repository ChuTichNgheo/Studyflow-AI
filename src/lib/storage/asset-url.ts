import { parseWorkspaceAssetKey } from "./media-validator";

/**
 * Chuyển đổi `assetKey` lưu trong Postgres sang URL phục vụ ảnh an toàn trên trình duyệt.
 * - Key chuẩn v2 (`workspaces/{workspaceId}/{category}/{uuid}.{webp|pdf}`) → `/api/uploads/workspaces/...`
 *   (đi qua proxy xác thực Zero-IDOR kiểm tra `requireWorkspaceContext()` + khớp `workspaceId`).
 * - URL legacy (`/api/uploads/...`) hoặc HTTP(S) giữ nguyên để tương thích ngược.
 */
export function resolveAssetServeUrl(
  assetKey: string | null | undefined
): string | null {
  if (!assetKey) return null;
  const trimmed = assetKey.trim();
  if (!trimmed) return null;

  if (
    trimmed.startsWith("/api/uploads/") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://")
  ) {
    return trimmed;
  }

  const parsed = parseWorkspaceAssetKey(trimmed);
  if (parsed) {
    return `/api/uploads/${parsed.key}`;
  }

  return null;
}

export function isWorkspaceR2AssetKey(
  assetKey: string | null | undefined
): boolean {
  return parseWorkspaceAssetKey(assetKey) !== null;
}
