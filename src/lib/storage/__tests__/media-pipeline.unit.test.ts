import crypto from "node:crypto";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/http/errors";
import { resolveAssetServeUrl } from "@/lib/storage/asset-url";
import { processAndOptimizeMedia } from "@/lib/storage/media-processor";
import {
  MAX_COMPRESSED_IMAGE_BYTES,
  MAX_UPLOAD_RAW_BYTES,
  buildWorkspaceAssetKey,
  detectFileMagicBytes,
  parseWorkspaceAssetKey,
} from "@/lib/storage/media-validator";

describe("Phase 6: Media Validation, Sharp WebP Pipeline & Canonical Keys (Unit)", () => {
  it("accepts genuine PNG, JPEG, WebP, and PDF magic bytes and rejects spoofed MIME payloads", async () => {
    const pngBuf = await sharp({
      create: {
        width: 32,
        height: 32,
        channels: 4,
        background: { r: 37, g: 99, b: 235, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

    const jpegBuf = await sharp(pngBuf).jpeg({ quality: 85 }).toBuffer();
    const webpBuf = await sharp(pngBuf).webp({ quality: 80 }).toBuffer();
    const pdfBytes = new TextEncoder().encode("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF");

    expect(detectFileMagicBytes(new Uint8Array(pngBuf))?.format).toBe("png");
    expect(detectFileMagicBytes(new Uint8Array(jpegBuf))?.format).toBe("jpeg");
    expect(detectFileMagicBytes(new Uint8Array(webpBuf))?.format).toBe("webp");
    expect(detectFileMagicBytes(pdfBytes)?.format).toBe("pdf");

    // Spoofed text / HTML / SVG / executable headers
    const spoofedHtml = new TextEncoder().encode(
      "<!DOCTYPE html><html><script>alert(1)</script></html>"
    );
    const spoofedSvg = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    );
    const spoofedExe = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
    const spoofedGif = new TextEncoder().encode("GIF89a\x01\x00\x01\x00");

    expect(detectFileMagicBytes(spoofedHtml)).toBeNull();
    expect(detectFileMagicBytes(spoofedSvg)).toBeNull();
    expect(detectFileMagicBytes(spoofedExe)).toBeNull();
    expect(detectFileMagicBytes(spoofedGif)).toBeNull();

    await expect(processAndOptimizeMedia(spoofedHtml)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
    });
    await expect(processAndOptimizeMedia(spoofedSvg)).rejects.toBeInstanceOf(ApiError);
  });

  it("rejects empty files, oversized (>5MB) payloads, and corrupted images with fake PNG headers", async () => {
    await expect(processAndOptimizeMedia(new Uint8Array(0))).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
    });

    // 5MB + 1 byte buffer with valid PNG signature
    const oversized = new Uint8Array(MAX_UPLOAD_RAW_BYTES + 1);
    oversized.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    await expect(processAndOptimizeMedia(oversized)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
    });

    // Valid PNG magic header followed by garbage bytes (polyglot / corrupted)
    const corruptedPng = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0xde, 0xad, 0xbe, 0xef, 0x00, 0x11, 0x22, 0x33,
    ]);
    await expect(processAndOptimizeMedia(corruptedPng)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
    });
  });

  it("compresses a large noisy high-resolution PNG (>1MB, 2400x1800) to WebP <= 400KB and strips EXIF metadata", async () => {
    const width = 2400;
    const height = 1800;
    // Generate structured + noisy RGB image so PNG is large (> 1MB)
    const rawPixels = Buffer.alloc(width * height * 3);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 3;
        rawPixels[idx] = (x * 7 + y * 3 + ((x ^ y) & 0x3f)) & 0xff;
        rawPixels[idx + 1] = (x * 5 + y * 11) & 0xff;
        rawPixels[idx + 2] = ((x + y) * 13) & 0xff;
      }
    }

    const largePng = await sharp(rawPixels, {
      raw: { width, height, channels: 3 },
    })
      .withExif({
        IFD0: {
          Make: "SensitiveCameraMake",
          Software: "SecretDeviceGPS",
        },
      })
      .png({ compressionLevel: 1 })
      .toBuffer();

    expect(largePng.byteLength).toBeGreaterThan(500 * 1024);
    expect(largePng.byteLength).toBeLessThanOrEqual(MAX_UPLOAD_RAW_BYTES);

    const processed = await processAndOptimizeMedia(new Uint8Array(largePng), {
      allowedKinds: ["image"],
    });

    expect(processed.kind).toBe("image");
    expect(processed.detectedFormat).toBe("png");
    expect(processed.mimeType).toBe("image/webp");
    expect(processed.ext).toBe("webp");
    expect(processed.sizeBytes).toBeLessThanOrEqual(MAX_COMPRESSED_IMAGE_BYTES);
    expect(detectFileMagicBytes(processed.bytes)?.format).toBe("webp");
    expect(processed.width).toBeLessThanOrEqual(1920);
    expect(processed.height).toBeLessThanOrEqual(1920);

    // Ensure EXIF metadata was stripped
    const outMeta = await sharp(Buffer.from(processed.bytes)).metadata();
    expect(outMeta.format).toBe("webp");
    expect(outMeta.exif).toBeUndefined();
  }, 15_000);

  it("handles PDF pass-through when explicitly allowed and blocks PDF on image-only endpoints", async () => {
    const pdfBytes = new TextEncoder().encode(
      "%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF"
    );

    await expect(
      processAndOptimizeMedia(pdfBytes, { allowedKinds: ["image"] })
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
    });

    const allowed = await processAndOptimizeMedia(pdfBytes, {
      allowedKinds: ["image", "pdf"],
    });
    expect(allowed.kind).toBe("pdf");
    expect(allowed.mimeType).toBe("application/pdf");
    expect(allowed.ext).toBe("pdf");
    expect(allowed.sizeBytes).toBe(pdfBytes.byteLength);
  });

  it("builds strict UUID workspace keys and blocks path traversal / invalid extensions", () => {
    const wsId = crypto.randomUUID();
    const assetUuid = crypto.randomUUID();
    const key = buildWorkspaceAssetKey(wsId, "subjects", "webp", assetUuid);

    expect(key).toBe(`workspaces/${wsId}/subjects/${assetUuid}.webp`);
    expect(resolveAssetServeUrl(key)).toBe(`/api/uploads/${key}`);
    expect(resolveAssetServeUrl("/api/uploads/subjects/legacy.png")).toBe(
      "/api/uploads/subjects/legacy.png"
    );

    const parsed = parseWorkspaceAssetKey(key);
    expect(parsed).toMatchObject({
      workspaceId: wsId,
      category: "subjects",
      assetUuid,
      ext: "webp",
      contentType: "image/webp",
    });

    // Traversal & malformed keys must return null
    expect(parseWorkspaceAssetKey(`workspaces/${wsId}/subjects/../../etc/passwd`)).toBeNull();
    expect(parseWorkspaceAssetKey(`workspaces/${wsId}/subjects/original-name.webp`)).toBeNull();
    expect(parseWorkspaceAssetKey(`workspaces/${wsId}/subjects/${assetUuid}.html`)).toBeNull();
    expect(parseWorkspaceAssetKey(`workspaces/${wsId}/unknown/${assetUuid}.webp`)).toBeNull();
    expect(parseWorkspaceAssetKey(`workspaces/${wsId}\\subjects\\${assetUuid}.webp`)).toBeNull();
  });
});
