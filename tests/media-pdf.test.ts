import { describe, expect, it } from "vitest";
import {
  MAX_UPLOAD_PDF_BYTES,
  MAX_UPLOAD_RAW_BYTES,
  assertRawUploadSize,
  detectFileMagicBytes,
} from "@/lib/storage/media-validator";
import { processAndOptimizeMedia } from "@/lib/storage/media-processor";

describe("Media validator & PDF course document upload limits", () => {
  it("detects authentic PDF magic bytes (%PDF-)", () => {
    const pdfHeader = new TextEncoder().encode("%PDF-1.7\n%StudyFlow\n");
    const detected = detectFileMagicBytes(pdfHeader);
    expect(detected).toEqual({
      kind: "pdf",
      format: "pdf",
      mimeType: "application/pdf",
      ext: "pdf",
    });
  });

  it("rejects spoofed PDF header with non-PDF bytes", () => {
    const fakePdf = new TextEncoder().encode("<html>not a pdf</html>");
    expect(detectFileMagicBytes(fakePdf)).toBeNull();
  });

  it("allows PDFs up to 15MB while keeping image cap at 5MB", () => {
    expect(() =>
      assertRawUploadSize(10 * 1024 * 1024, MAX_UPLOAD_PDF_BYTES)
    ).not.toThrow();
    expect(() =>
      assertRawUploadSize(MAX_UPLOAD_PDF_BYTES + 1, MAX_UPLOAD_PDF_BYTES)
    ).toThrow();
    expect(() =>
      assertRawUploadSize(MAX_UPLOAD_RAW_BYTES + 1, MAX_UPLOAD_RAW_BYTES)
    ).toThrow();
  });

  it("processes valid PDF when allowedKinds includes pdf", async () => {
    const pdfBytes = new TextEncoder().encode("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n");
    const processed = await processAndOptimizeMedia(pdfBytes, {
      allowedKinds: ["image", "pdf"],
    });
    expect(processed.kind).toBe("pdf");
    expect(processed.mimeType).toBe("application/pdf");
    expect(processed.ext).toBe("pdf");
    expect(processed.sizeBytes).toBe(pdfBytes.byteLength);
  });

  it("rejects PDF when only image is allowed", async () => {
    const pdfBytes = new TextEncoder().encode("%PDF-1.4\n%test\n");
    await expect(
      processAndOptimizeMedia(pdfBytes, { allowedKinds: ["image"] })
    ).rejects.toThrow();
  });
});
