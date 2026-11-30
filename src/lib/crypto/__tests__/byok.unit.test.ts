import crypto from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildByokAad,
  ByokCryptoError,
  decryptByokKey,
  encryptByokKey,
  maskApiKeyLast4,
  parseMasterKeyMaterial,
} from "../byok";

const TEST_MASTER_KEY_HEX = crypto.randomBytes(32).toString("hex");
const TEST_MASTER_KEY_BUF = Buffer.from(TEST_MASTER_KEY_HEX, "hex");
const TEST_MASTER_KEY_V2_BUF = crypto.randomBytes(32);

describe("BYOK AES-256-GCM Encryption (src/lib/crypto/byok.ts)", () => {
  const originalKey = process.env.BYOK_ENCRYPTION_KEY;
  const originalV1 = process.env.BYOK_ENCRYPTION_KEY_V1;
  const originalV2 = process.env.BYOK_ENCRYPTION_KEY_V2;
  const originalVersion = process.env.BYOK_ENCRYPTION_KEY_VERSION;

  afterEach(() => {
    if (originalKey === undefined) delete process.env.BYOK_ENCRYPTION_KEY;
    else process.env.BYOK_ENCRYPTION_KEY = originalKey;

    if (originalV1 === undefined) delete process.env.BYOK_ENCRYPTION_KEY_V1;
    else process.env.BYOK_ENCRYPTION_KEY_V1 = originalV1;

    if (originalV2 === undefined) delete process.env.BYOK_ENCRYPTION_KEY_V2;
    else process.env.BYOK_ENCRYPTION_KEY_V2 = originalV2;

    if (originalVersion === undefined) delete process.env.BYOK_ENCRYPTION_KEY_VERSION;
    else process.env.BYOK_ENCRYPTION_KEY_VERSION = originalVersion;
  });

  it("encrypts and decrypts a Gemini API key round-trip with workspace AAD", () => {
    const plaintext = "AIzaSyTestExampleKeyForUnitTesting_9xYz";
    const aad = buildByokAad("ws-alpha", "google_gemini");

    const encrypted = encryptByokKey(plaintext, {
      aad,
      masterKeyOverride: TEST_MASTER_KEY_BUF,
    });

    expect(encrypted.encryptedKey).not.toContain(plaintext);
    expect(encrypted.maskedLast4).toBe("…9xYz");
    expect(encrypted.maskedLast4.length).toBeLessThanOrEqual(8);
    expect(Buffer.from(encrypted.iv, "base64").length).toBe(12);
    expect(Buffer.from(encrypted.authTag, "base64").length).toBe(16);

    const decrypted = decryptByokKey(encrypted, {
      aad,
      masterKeyOverride: TEST_MASTER_KEY_BUF,
    });
    expect(decrypted).toBe(plaintext);
  });

  it("generates a unique random 12-byte IV on every encryption", () => {
    const plaintext = "AIzaSySamePlaintextEverySingleTime_1234";
    const enc1 = encryptByokKey(plaintext, {
      masterKeyOverride: TEST_MASTER_KEY_BUF,
    });
    const enc2 = encryptByokKey(plaintext, {
      masterKeyOverride: TEST_MASTER_KEY_BUF,
    });

    expect(enc1.iv).not.toBe(enc2.iv);
    expect(enc1.encryptedKey).not.toBe(enc2.encryptedKey);
    expect(decryptByokKey(enc1, { masterKeyOverride: TEST_MASTER_KEY_BUF })).toBe(
      plaintext
    );
    expect(decryptByokKey(enc2, { masterKeyOverride: TEST_MASTER_KEY_BUF })).toBe(
      plaintext
    );
  });

  it("fails closed on tampered ciphertext, IV, authTag, wrong AAD (cross-tenant replay), or wrong master key", () => {
    const plaintext = "AIzaSySecretKeyProtectedByGcmTag_AB99";
    const aadA = buildByokAad("ws-tenant-a", "google_gemini");
    const aadB = buildByokAad("ws-tenant-b", "google_gemini");

    const enc = encryptByokKey(plaintext, {
      aad: aadA,
      masterKeyOverride: TEST_MASTER_KEY_BUF,
    });

    // 1. Tamper ciphertext
    const badCipher = Buffer.from(enc.encryptedKey, "base64");
    badCipher[0] ^= 0xff;
    expect(() =>
      decryptByokKey(
        { ...enc, encryptedKey: badCipher.toString("base64") },
        { aad: aadA, masterKeyOverride: TEST_MASTER_KEY_BUF }
      )
    ).toThrow(ByokCryptoError);

    // 2. Tamper authTag
    const badTag = Buffer.from(enc.authTag, "base64");
    badTag[0] ^= 0x01;
    expect(() =>
      decryptByokKey(
        { ...enc, authTag: badTag.toString("base64") },
        { aad: aadA, masterKeyOverride: TEST_MASTER_KEY_BUF }
      )
    ).toThrow(ByokCryptoError);

    // 3. Tamper IV
    const badIv = Buffer.from(enc.iv, "base64");
    badIv[0] ^= 0x01;
    expect(() =>
      decryptByokKey(
        { ...enc, iv: badIv.toString("base64") },
        { aad: aadA, masterKeyOverride: TEST_MASTER_KEY_BUF }
      )
    ).toThrow(ByokCryptoError);

    // 4. Cross-workspace replay (wrong AAD)
    expect(() =>
      decryptByokKey(enc, { aad: aadB, masterKeyOverride: TEST_MASTER_KEY_BUF })
    ).toThrow(ByokCryptoError);

    // 5. Wrong master key
    expect(() =>
      decryptByokKey(enc, { aad: aadA, masterKeyOverride: TEST_MASTER_KEY_V2_BUF })
    ).toThrow(ByokCryptoError);
  });

  it("supports zero-downtime key rotation via BYOK_ENCRYPTION_KEY_V1 and V2", () => {
    const v1Hex = crypto.randomBytes(32).toString("hex");
    const v2B64 = crypto.randomBytes(32).toString("base64");

    process.env.BYOK_ENCRYPTION_KEY_V1 = v1Hex;
    process.env.BYOK_ENCRYPTION_KEY_V2 = v2B64;
    process.env.BYOK_ENCRYPTION_KEY_VERSION = "1";

    const encV1 = encryptByokKey("AIzaSyRotatedKeyVersionOne_1111");
    expect(encV1.keyVersion).toBe(1);

    process.env.BYOK_ENCRYPTION_KEY_VERSION = "2";
    const encV2 = encryptByokKey("AIzaSyRotatedKeyVersionTwo_2222");
    expect(encV2.keyVersion).toBe(2);

    // Both v1 and v2 decrypt seamlessly while v2 is active
    expect(decryptByokKey(encV1)).toBe("AIzaSyRotatedKeyVersionOne_1111");
    expect(decryptByokKey(encV2)).toBe("AIzaSyRotatedKeyVersionTwo_2222");
  });

  it("validates master key material (hex & base64) and safe masking", () => {
    expect(parseMasterKeyMaterial(TEST_MASTER_KEY_HEX).length).toBe(32);
    expect(
      parseMasterKeyMaterial(TEST_MASTER_KEY_BUF.toString("base64")).length
    ).toBe(32);
    expect(() => parseMasterKeyMaterial("too-short")).toThrow(ByokCryptoError);

    expect(maskApiKeyLast4("AIzaSyVerySecretKey7890")).toBe("…7890");
    expect(maskApiKeyLast4("abc")).toBe("****");
  });
});
