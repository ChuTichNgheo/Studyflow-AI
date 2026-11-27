import { NextResponse } from "next/server";
import { generateObject } from "ai";
import { isApiKeyConfigured, withModelFallback } from "@/lib/ai/provider";
import { TIMETABLE_OCR_PROMPT } from "@/lib/ai/prompts";
import { timetableOcrOutputSchema } from "@/lib/ai/schemas";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8MB

export async function POST(request: Request) {
  try {
    if (!isApiKeyConfigured()) {
      return NextResponse.json(
        {
          error:
            "Chưa điền GOOGLE_GENERATIVE_AI_API_KEY thật trong .env.local. Hãy dán key AIza... từ Google AI Studio vào .env.local rồi khởi động lại server.",
        },
        { status: 500 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng chọn một file ảnh Thời khóa biểu." },
        { status: 400 }
      );
    }

    if (!file.type.startsWith("image/")) {
      return NextResponse.json(
        { error: "Chỉ hỗ trợ tệp hình ảnh (PNG, JPG, WEBP)." },
        { status: 400 }
      );
    }

    if (file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: "Ảnh quá lớn (tối đa 8MB)." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const imageBytes = new Uint8Array(arrayBuffer);

    const { result, usedModelId } = await withModelFallback(
      ["vision", "fallback", "primary", "fast"],
      async (model, _modelId, _tier, abortSignal) =>
        generateObject({
          model,
          schema: timetableOcrOutputSchema,
          system: TIMETABLE_OCR_PROMPT,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: "Hãy đọc ảnh Thời khóa biểu sau và trích xuất toàn bộ các môn học/khung giờ cố định hàng tuần sang JSON chuẩn.",
                },
                {
                  type: "image",
                  image: imageBytes,
                  mimeType: file.type,
                },
              ],
            },
          ],
          temperature: 0.1,
          maxRetries: 0,
          abortSignal,
        }),
      { timeoutMs: 25_000 }
    );

    return NextResponse.json({
      summary: result.object.summary,
      blocks: result.object.blocks,
      usedModelId,
    });
  } catch (error) {
    console.error("[StudyFlow AI] /api/timetable/parse error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? `Không thể đọc ảnh TKB: ${error.message}`
            : "Đã có lỗi khi phân tích ảnh Thời khóa biểu.",
      },
      { status: 500 }
    );
  }
}
