import crypto from "node:crypto";
import { unauthorizedError } from "@/lib/http/errors";

const BEARER_PREFIX = "Bearer ";

/**
 * Constant-time comparison using fixed-length SHA-256 digests so different-length
 * inputs never throw RangeError and never leak the secret's byte length.
 */
function timingSafeEqualString(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Fail-closed verification for `Authorization: Bearer <CRON_SECRET>`.
 * Returns false whenever CRON_SECRET is unset/blank or header is invalid.
 */
export function verifyBearerCronSecret(
  authorizationHeader: string | null | undefined,
  expectedSecret: string | undefined = process.env.CRON_SECRET
): boolean {
  const secret = expectedSecret?.trim();
  if (!secret || secret.length < 8) {
    return false;
  }

  if (!authorizationHeader || !authorizationHeader.startsWith(BEARER_PREFIX)) {
    return false;
  }

  const providedToken = authorizationHeader.slice(BEARER_PREFIX.length).trim();
  if (!providedToken) {
    return false;
  }

  return timingSafeEqualString(providedToken, secret);
}

/**
 * Guard invoked at the top of every `/api/cron/*` Route Handler.
 * Throws 401 UNAUTHORIZED without leaking whether CRON_SECRET is configured.
 */
export function requireCronAuth(
  request: Request,
  expectedSecret: string | undefined = process.env.CRON_SECRET
): void {
  const authHeader = request.headers.get("authorization");
  if (!verifyBearerCronSecret(authHeader, expectedSecret)) {
    throw unauthorizedError("Không có quyền truy cập Cron endpoint.");
  }
}
