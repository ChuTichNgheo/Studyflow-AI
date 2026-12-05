import sharp, { type Metadata } from "sharp";
import { validationError } from "@/lib/http/errors";
import {
  MAX_COMPRESSED_IMAGE_BYTES,
  MAX_UPLOAD_PDF_BYTES,
  MAX_UPLOAD_RAW_BYTES,
  assertRawUploadSize,
  detectFileMagicBytes,
  type DetectedMediaFormat,
  type DetectedMediaKind,
} from "./media-validator";

export interface ProcessedMediaResult {
  kind: DetectedMediaKind;
  detectedFormat: DetectedMediaFormat;
  bytes: Uint8Array;
  mimeType: "image/webp" | "application/pdf";
  ext: "webp" | "pdf";
  originalBytes: number;
  sizeBytes: number;
  width: number | null;
  height: number | null;
}

export interface ProcessMediaOptions {
  allowedKinds?: readonly DetectedMediaKind[];
  maxCompressedImageBytes?: number;
}

const WEBP_COMPRESSION_STEPS: ReadonlyArray<{
  maxDimension: number;
  quality: number;
}> = [
  { maxDimension: 1920, quality: 82 },
  { maxDimension: 1920, quality: 70 },
  { maxDimension: 1600, quality: 62 },
  { maxDimension: 1280, quality: 52 },
  { maxDimension: 1024, quality: 42 },
  { maxDimension: 800, quality: 35 },
  { maxDimension: 640, quality: 28 },
];

// Chặn decompression bomb (> 16384 x 16384 pixels)
const MAX_INPUT_PIXELS = 268_402_689;

/**
 * Xác thực tệp bằng Magic Bytes, giới hạn <= 5MB trước nén,
 * và nén toàn bộ ảnh (PNG/JPEG/WebP) sang WebP <= 400KB kèm strip sạch EXIF/GPS metadata.
 */
export async function processAndOptimizeMedia(
  rawBytes: Uint8Array,
  options?: ProcessMediaOptions
): Promise<ProcessedMediaResult> {
  const allowedKinds = options?.allowedKinds ?? ["image"];
  const initialLimit = allowedKinds.includes("pdf")
    ? MAX_UPLOAD_PDF_BYTES
    : MAX_UPLOAD_RAW_BYTES;
  assertRawUploadSize(rawBytes.byteLength, initialLimit);

  const detected = detectFileMagicBytes(rawBytes);

  if (!detected) {
    throw validationError(
      "Định dạng tệp không hợp lệ hoặc bị giả mạo MIME. Chỉ chấp nhận PNG, JPEG, WebP hoặc PDF thật."
    );
  }

  if (!allowedKinds.includes(detected.kind)) {
    const label = allowedKinds.includes("pdf")
      ? "PNG, JPEG, WebP hoặc PDF"
      : "PNG, JPEG hoặc WebP";
    throw validationError(`Tệp tải lên phải là định dạng ${label}.`);
  }

  assertRawUploadSize(
    rawBytes.byteLength,
    detected.kind === "pdf" ? MAX_UPLOAD_PDF_BYTES : MAX_UPLOAD_RAW_BYTES
  );

  if (detected.kind === "pdf") {
    return {
      kind: "pdf",
      detectedFormat: "pdf",
      bytes: rawBytes,
      mimeType: "application/pdf",
      ext: "pdf",
      originalBytes: rawBytes.byteLength,
      sizeBytes: rawBytes.byteLength,
      width: null,
      height: null,
    };
  }

  const maxTargetBytes =
    options?.maxCompressedImageBytes ?? MAX_COMPRESSED_IMAGE_BYTES;

  // Kiểm tra ảnh có giải mã được thực sự bằng sharp (chặn file bị ghép header giả / corrupted)
  let baseMetadata: Metadata;
  try {
    baseMetadata = await sharp(rawBytes, {
      failOn: "error",
      limitInputPixels: MAX_INPUT_PIXELS,
    }).metadata();
  } catch {
    throw validationError(
      "Tệp ảnh bị hỏng hoặc chứa dữ liệu không hợp lệ. Vui lòng chọn ảnh PNG, JPEG hoặc WebP khác."
    );
  }

  if (!baseMetadata.width || !baseMetadata.height) {
    throw validationError("Không thể đọc kích thước ảnh tải lên.");
  }

  let bestBuffer: Buffer | null = null;
  let bestWidth: number | null = null;
  let bestHeight: number | null = null;

  for (const step of WEBP_COMPRESSION_STEPS) {
    try {
      // .rotate() tự động xoay theo hướng EXIF, sau đó sharp strip sạch EXIF/GPS mặc định (không gọi withMetadata)
      const { data, info } = await sharp(rawBytes, {
        failOn: "error",
        limitInputPixels: MAX_INPUT_PIXELS,
      })
        .rotate()
        .resize({
          width: step.maxDimension,
          height: step.maxDimension,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({
          quality: step.quality,
          effort: 4,
        })
        .toBuffer({ resolveWithObject: true });

      bestBuffer = data;
      bestWidth = info.width;
      bestHeight = info.height;

      if (data.byteLength <= maxTargetBytes) {
        break;
      }
    } catch {
      throw validationError(
        "Không thể xử lý và nén ảnh tải lên. Vui lòng thử lại với ảnh hợp lệ."
      );
    }
  }

  if (!bestBuffer || bestBuffer.byteLength > maxTargetBytes) {
    throw validationError(
      "Ảnh quá chi tiết không thể nén xuống dưới 400KB. Vui lòng cắt gọn hoặc chọn ảnh nhẹ hơn."
    );
  }

  const outputBytes = new Uint8Array(
    bestBuffer.buffer,
    bestBuffer.byteOffset,
    bestBuffer.byteLength
  );

  return {
    kind: "image",
    detectedFormat: detected.format,
    bytes: outputBytes,
    mimeType: "image/webp",
    ext: "webp",
    originalBytes: rawBytes.byteLength,
    sizeBytes: outputBytes.byteLength,
    width: bestWidth,
    height: bestHeight,
  };
}
