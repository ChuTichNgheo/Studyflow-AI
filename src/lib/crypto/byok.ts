import crypto from "node:crypto";

const AES_ALGORITHM = "aes-256-gcm";
const MASTER_KEY_BYTES = 32;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;

export class ByokCryptoError extends Error {
  readonly code:
    | "MASTER_KEY_MISSING"
    | "MASTER_KEY_INVALID"
    | "INVALID_PLAINTEXT"
    | "DECRYPT_FAILED";

  constructor(
    code:
      | "MASTER_KEY_MISSING"
      | "MASTER_KEY_INVALID"
      | "INVALID_PLAINTEXT"
      | "DECRYPT_FAILED",
    message: string
  ) {
    super(message);
    this.name = "ByokCryptoError";
    this.code = code;
  }
}

export interface EncryptedByokPayload {
  encryptedKey: string; // base64 ciphertext
  iv: string; // base64 12-byte IV
  authTag: string; // base64 16-byte GCM auth tag
  keyVersion: number;
  maskedLast4: string;
}

export interface EncryptByokOptions {
  aad?: string;
  keyVersion?: number;
  masterKeyOverride?: Buffer;
}

export interface DecryptByokOptions {
  aad?: string;
  masterKeyOverride?: Buffer;
}

/**
 * Parses a 32-byte master key encoded as 64 hex characters OR standard/URL-safe base64.
 */
export function parseMasterKeyMaterial(raw: string): Buffer {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new ByokCryptoError(
      "MASTER_KEY_MISSING",
      "BYOK_ENCRYPTION_KEY chưa được cấu hình trên máy chủ."
    );
  }

  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, "hex");
  }

  const normalizedB64 = trimmed.replace(/-/g, "+").replace(/_/g, "/");
  if (/^[A-Za-z0-9+/]+={0,2}$/.test(normalizedB64)) {
    const buf = Buffer.from(normalizedB64, "base64");
    if (buf.length === MASTER_KEY_BYTES) {
      return buf;
    }
  }

  throw new ByokCryptoError(
    "MASTER_KEY_INVALID",
    "BYOK_ENCRYPTION_KEY phải là chuỗi 32-byte (64 ký tự hex hoặc 44 ký tự base64)."
  );
}

export function getActiveByokKeyVersion(): number {
  const raw = process.env.BYOK_ENCRYPTION_KEY_VERSION?.trim();
  if (!raw) return 1;
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

/**
 * Resolves the 32-byte master key for a given keyVersion (supports zero-downtime key rotation
 * via `BYOK_ENCRYPTION_KEY_V1`, `BYOK_ENCRYPTION_KEY_V2`, ... falling back to `BYOK_ENCRYPTION_KEY`).
 */
export function resolveMasterKey(
  requestedVersion?: number,
  masterKeyOverride?: Buffer
): { key: Buffer; version: number } {
  const activeVersion = getActiveByokKeyVersion();
  const targetVersion = requestedVersion ?? activeVersion;

  if (masterKeyOverride) {
    if (masterKeyOverride.length !== MASTER_KEY_BYTES) {
      throw new ByokCryptoError(
        "MASTER_KEY_INVALID",
        "Master key override phải có độ dài chính xác 32 bytes."
      );
    }
    return { key: masterKeyOverride, version: targetVersion };
  }

  const versionedEnvName = `BYOK_ENCRYPTION_KEY_V${targetVersion}`;
  const versionedRaw = process.env[versionedEnvName]?.trim();
  if (versionedRaw) {
    return {
      key: parseMasterKeyMaterial(versionedRaw),
      version: targetVersion,
    };
  }

  if (targetVersion === activeVersion || !requestedVersion) {
    const primaryRaw = process.env.BYOK_ENCRYPTION_KEY?.trim() ?? "";
    return {
      key: parseMasterKeyMaterial(primaryRaw),
      version: targetVersion,
    };
  }

  throw new ByokCryptoError(
    "MASTER_KEY_MISSING",
    `Không tìm thấy khóa mã hóa cho phiên bản v${targetVersion}.`
  );
}

export function isByokEncryptionConfigured(): boolean {
  try {
    resolveMasterKey();
    return true;
  } catch {
    return false;
  }
}

/**
 * Formats a safe masked display suffix (`…xxxx`, length <= 8 to satisfy DB CHECK).
 * Never exposes prefix or middle characters of the API key.
 */
export function maskApiKeyLast4(plaintext: string): string {
  const trimmed = plaintext.trim();
  if (trimmed.length < 4) {
    return "****";
  }
  return `…${trimmed.slice(-4)}`;
}

/**
 * Builds deterministic workspace+provider AEAD context so ciphertexts cannot be
 * replayed across workspaces or providers even with DB access.
 */
export function buildByokAad(workspaceId: string, provider: string): string {
  return `studyflow:byok:v1:${workspaceId}:${provider}`;
}

/**
 * Encrypts a user-provided API key with AES-256-GCM + random 12-byte IV + optional AAD.
 */
export function encryptByokKey(
  plaintext: string,
  options?: EncryptByokOptions
): EncryptedByokPayload {
  const normalized = plaintext.trim();
  if (normalized.length < 16 || normalized.length > 256) {
    throw new ByokCryptoError(
      "INVALID_PLAINTEXT",
      "API key phải có độ dài từ 16 đến 256 ký tự."
    );
  }

  const { key, version } = resolveMasterKey(
    options?.keyVersion,
    options?.masterKeyOverride
  );
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(AES_ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_BYTES,
  });

  if (options?.aad) {
    cipher.setAAD(Buffer.from(options.aad, "utf8"));
  }

  const ciphertext = Buffer.concat([
    cipher.update(normalized, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    encryptedKey: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    keyVersion: version,
    maskedLast4: maskApiKeyLast4(normalized),
  };
}

/**
 * Decrypts a stored AES-256-GCM BYOK payload. Fails closed on any tampering, wrong key, or AAD mismatch.
 */
export function decryptByokKey(
  payload: Pick<
    EncryptedByokPayload,
    "encryptedKey" | "iv" | "authTag" | "keyVersion"
  >,
  options?: DecryptByokOptions
): string {
  const { key } = resolveMasterKey(
    payload.keyVersion,
    options?.masterKeyOverride
  );

  try {
    const iv = Buffer.from(payload.iv, "base64");
    const authTag = Buffer.from(payload.authTag, "base64");
    const ciphertext = Buffer.from(payload.encryptedKey, "base64");

    if (iv.length !== IV_BYTES || authTag.length !== AUTH_TAG_BYTES || ciphertext.length === 0) {
      throw new Error("Invalid envelope dimensions");
    }

    const decipher = crypto.createDecipheriv(AES_ALGORITHM, key, iv, {
      authTagLength: AUTH_TAG_BYTES,
    });
    if (options?.aad) {
      decipher.setAAD(Buffer.from(options.aad, "utf8"));
    }
    decipher.setAuthTag(authTag);

    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");

    if (!plaintext) {
      throw new Error("Empty plaintext");
    }
    return plaintext;
  } catch {
    throw new ByokCryptoError(
      "DECRYPT_FAILED",
      "Không thể giải mã khóa BYOK (khóa hỏng, sai chữ ký xác thực hoặc sai khóa chủ)."
    );
  }
}
