import crypto from "node:crypto";
import { validationError } from "@/lib/http/errors";

const SCRYPT_PREFIX = "scrypt";
const SCRYPT_SALT_BYTES = 16;
const SCRYPT_KEY_BYTES = 64;
const SCRYPT_OPTIONS: crypto.ScryptOptions = {
  N: 16_384,
  r: 8,
  p: 1,
};

function deriveScryptKey(
  password: string,
  salt: Buffer,
  keylen: number,
  options: crypto.ScryptOptions
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, options, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(derivedKey);
    });
  });
}

const RAW_PIN_REGEX = /^[A-Za-z0-9]{4,12}$/;
const HEX_REGEX = /^[0-9a-f]+$/i;
const SAFE_SLUG_REGEX = /^[a-z0-9][a-z0-9-]{2,48}[a-z0-9]$/;

export const PUBLIC_CV_PIN_UNLOCK_TTL_SECONDS = 2 * 60 * 60; // 2 hours

/**
 * Validates user-chosen PIN before hashing.
 * Allows 4-12 alphanumeric characters (digits recommended in UI).
 */
export function normalizeAndValidateRawPin(rawPin: string): string {
  const normalized = rawPin.trim();
  if (!RAW_PIN_REGEX.test(normalized)) {
    throw validationError(
      "Mã PIN phải dài từ 4 đến 12 ký tự (chỉ gồm chữ số hoặc chữ cái không dấu)."
    );
  }
  return normalized;
}

/**
 * Hashes a Public CV PIN with crypto.scrypt + random 16-byte salt.
 * Format matches DB schema comment: `scrypt$<hex_salt>$<hex_hash>`.
 */
export async function hashPinScrypt(rawPin: string): Promise<string> {
  const normalized = normalizeAndValidateRawPin(rawPin);
  const salt = crypto.randomBytes(SCRYPT_SALT_BYTES);
  const derived = await deriveScryptKey(
    normalized,
    salt,
    SCRYPT_KEY_BYTES,
    SCRYPT_OPTIONS
  );

  return `${SCRYPT_PREFIX}$${salt.toString("hex")}$${derived.toString("hex")}`;
}

/**
 * Verifies a visitor-supplied PIN against a stored `scrypt$<salt>$<hash>` string
 * using constant-time `crypto.timingSafeEqual`. Fails closed on any malformed hash.
 */
export async function verifyPinScrypt(
  candidatePin: string,
  storedHash: string | null | undefined
): Promise<boolean> {
  if (!candidatePin || !storedHash) return false;
  const trimmedCandidate = candidatePin.trim();
  if (!trimmedCandidate || trimmedCandidate.length > 64) return false;

  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== SCRYPT_PREFIX) {
    return false;
  }

  const [, saltHex, hashHex] = parts;
  if (
    !saltHex ||
    !hashHex ||
    saltHex.length !== SCRYPT_SALT_BYTES * 2 ||
    hashHex.length !== SCRYPT_KEY_BYTES * 2 ||
    !HEX_REGEX.test(saltHex) ||
    !HEX_REGEX.test(hashHex)
  ) {
    return false;
  }

  try {
    const salt = Buffer.from(saltHex, "hex");
    const expected = Buffer.from(hashHex, "hex");
    const actual = await deriveScryptKey(
      trimmedCandidate,
      salt,
      SCRYPT_KEY_BYTES,
      SCRYPT_OPTIONS
    );

    if (actual.length !== expected.length) {
      return false;
    }

    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function getPublicCvUnlockCookieName(slug: string): string {
  const normalized = slug.trim().toLowerCase();
  if (!SAFE_SLUG_REGEX.test(normalized)) {
    throw new Error("Invalid public CV slug for cookie name.");
  }
  return `sf_cv_unlock_${normalized}`;
}

function resolveCookieSigningKey(secretOverride?: string): Buffer {
  if (secretOverride && secretOverride.trim().length >= 16) {
    return crypto
      .createHmac("sha256", secretOverride.trim())
      .update("studyflow:public-cv-unlock-cookie:v1")
      .digest();
  }

  const dedicated = process.env.PUBLIC_CV_COOKIE_SECRET?.trim();
  if (dedicated && dedicated.length >= 16) {
    return crypto
      .createHmac("sha256", dedicated)
      .update("studyflow:public-cv-unlock-cookie:v1")
      .digest();
  }

  const fallbackMaterial =
    process.env.BYOK_ENCRYPTION_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.DATABASE_URL?.trim();

  if (fallbackMaterial) {
    return crypto
      .createHmac("sha256", fallbackMaterial)
      .update("studyflow:public-cv-unlock-cookie:v1")
      .digest();
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "PUBLIC_CV_COOKIE_SECRET (or BYOK_ENCRYPTION_KEY) is required in production."
    );
  }

  return crypto
    .createHmac("sha256", "studyflow-local-dev-public-cv-cookie-key")
    .update("studyflow:public-cv-unlock-cookie:v1")
    .digest();
}

function computePinFingerprint(pinHash: string): string {
  return crypto.createHash("sha256").update(pinHash, "utf8").digest("hex").slice(0, 16);
}

interface UnlockCookiePayload {
  s: string; // slug
  f: string; // pinHash fingerprint (invalidates old cookies when PIN rotates)
  exp: number; // unix epoch seconds
}

/**
 * Signs a stateless HttpOnly cookie token granting temporary access to a PIN-locked Public CV.
 */
export function signPublicCvUnlockToken(params: {
  slug: string;
  pinHash: string;
  ttlSeconds?: number;
  nowMs?: number;
  secretOverride?: string;
}): string {
  const nowSeconds = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const ttl = Math.max(60, params.ttlSeconds ?? PUBLIC_CV_PIN_UNLOCK_TTL_SECONDS);
  const payload: UnlockCookiePayload = {
    s: params.slug.trim().toLowerCase(),
    f: computePinFingerprint(params.pinHash),
    exp: nowSeconds + ttl,
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", resolveCookieSigningKey(params.secretOverride))
    .update(payloadB64, "utf8")
    .digest("base64url");

  return `${payloadB64}.${sig}`;
}

/**
 * Verifies the signed unlock cookie token against the current slug, current pinHash, and expiry.
 */
export function verifyPublicCvUnlockToken(
  token: string | null | undefined,
  params: {
    slug: string;
    pinHash: string | null | undefined;
    nowMs?: number;
    secretOverride?: string;
  }
): boolean {
  if (!token || !params.pinHash) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;

  try {
    const expectedSig = crypto
      .createHmac("sha256", resolveCookieSigningKey(params.secretOverride))
      .update(payloadB64, "utf8")
      .digest();
    const providedSig = Buffer.from(sigB64, "base64url");

    if (
      providedSig.length !== expectedSig.length ||
      !crypto.timingSafeEqual(expectedSig, providedSig)
    ) {
      return false;
    }

    const decoded = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as Partial<UnlockCookiePayload>;

    if (
      typeof decoded.s !== "string" ||
      typeof decoded.f !== "string" ||
      typeof decoded.exp !== "number"
    ) {
      return false;
    }

    const nowSeconds = Math.floor((params.nowMs ?? Date.now()) / 1000);
    if (decoded.exp <= nowSeconds) {
      return false;
    }

    const normalizedSlug = params.slug.trim().toLowerCase();
    const expectedFp = computePinFingerprint(params.pinHash);

    return decoded.s === normalizedSlug && decoded.f === expectedFp;
  } catch {
    return false;
  }
}
