import { generateObject } from "ai";
import { z } from "zod";
import { isApiKeyConfigured, withModelFallback } from "./provider";
import type { OverloadReport } from "@/lib/scheduler";

const overloadAdviceSchema = z.object({
  headline: z
    .string()
    .describe("Tiêu đề ngắn gọn ≤ 15 từ nêu rõ tình trạng quá tải"),
  analysis: z
    .string()
    .describe("Phân tích ngắn gọn 1–2 câu vì sao thiếu thời gian trước deadline"),
  actionOptions: z
    .array(
      z.object({
        title: z.string().describe("Tên phương án giải cứu ngắn gọn"),
        impact: z.string().describe("Lượng thời gian tiết kiệm hoặc lợi ích"),
        detail: z.string().describe("Hướng dẫn hành động cụ thể bằng tiếng Việt"),
      })
    )
    .min(2)
    .max(3),
});

export type OverloadAdvice = z.infer<typeof overloadAdviceSchema>;

/**
 * Dùng tầng AI Deep (gemini-3.8-flash + fallback tự động) để đề xuất chiến lược
 * giải cứu khi Deterministic Scheduler chứng minh tổng giờ trống < tổng giờ cần học.
 */
export async function generateOverloadAdvice(
  overload: OverloadReport,
  context: {
    sleepStart: string;
    sleepEnd: string;
    reason?: string;
    apiKey?: string;
    keySource?: "managed" | "byok";
  }
): Promise<{
  advice: OverloadAdvice;
  usedModelId: string | null;
  usage: { promptTokens: number; completionTokens: number; totalTokens: number };
}> {
  const hours = (overload.shortfallMinutes / 60).toFixed(1).replace(/\.0$/, "");
  const emptyUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };

  const fallbackAdvice: OverloadAdvice = {
    headline: `Thiếu ${hours} giờ (${overload.shortfallMinutes} phút) trước deadline`,
    analysis:
      "Thuật toán đã kiểm tra toàn bộ khung giờ trống hợp lệ (né TKB & giờ ngủ) nhưng tổng khối lượng còn lại vẫn vượt quá thời gian trước hạn chót.",
    actionOptions: [
      {
        title: "Thu gọn phạm vi các đầu việc phụ",
        impact: `Giảm bớt ~${hours} giờ tải`,
        detail:
          "Ưu tiên hoàn thiện phần lõi chấm điểm cao nhất (demo/nội dung chính), rút gọn các phần phụ trợ.",
      },
      {
        title: "Tạm mở rộng khung giờ học buổi sáng / cuối tuần",
        impact: "+1.5 đến 2 giờ mỗi ngày",
        detail: `Cân nhắc điều chỉnh tạm giờ dậy sớm hơn mốc ${context.sleepEnd} hoặc tận dụng sáng/chiều Chủ nhật trong phần Cài đặt.`,
      },
      {
        title: "Nhờ AI tối ưu lại danh sách mục tiêu",
        impact: "Cân bằng lại độ ưu tiên",
        detail:
          "Bấm nút hỏi AI trong khung Chat để tạm hoãn mục tiêu ưu tiên thấp hơn sang tuần kế tiếp.",
      },
    ],
  };

  if (!overload.isOverloaded || (!context.apiKey && !isApiKeyConfigured())) {
    return { advice: fallbackAdvice, usedModelId: null, usage: emptyUsage };
  }

  try {
    const affectedText = overload.affectedTasks
      .map(
        (t) =>
          `- "${t.taskTitle}": cần ${t.requiredMinutes}p, mới xếp được ${t.scheduledMinutes}p, còn thiếu ${t.shortfallMinutes}p`
      )
      .join("\n");

    const { result, usedModelId } = await withModelFallback(
      ["deep", "fallback", "primary", "fast"],
      async (model, _modelId, _tier, abortSignal) =>
        generateObject({
          model,
          schema: overloadAdviceSchema,
          maxRetries: 0,
          abortSignal,
          temperature: 0.3,
          prompt: `Bạn là cố vấn học tập AI cho sinh viên Đại học Lạc Hồng (LHU).
Thuật toán xếp lịch tất định vừa phát hiện sinh viên bị QUÁ TẢI THỰC SỰ:
- Tổng thời lượng cần học: ${overload.totalRequiredMinutes} phút
- Đã xếp tối đa được: ${overload.totalScheduledMinutes} phút
- Còn thiếu chính xác: ${overload.shortfallMinutes} phút (${hours} giờ)
- Giờ ngủ hiện tại: ${context.sleepStart} → ${context.sleepEnd}
${context.reason ? `- Lý do vừa vỡ kế hoạch: ${context.reason}` : ""}
- Các đầu việc bị thiếu giờ:
${affectedText}

Hãy đưa ra phân tích đồng cảm, trung thực và 3 phương án giải cứu cụ thể, khả thi bằng tiếng Việt (tuyệt đối không khuyên thức trắng đêm).`,
        }),
      {
        timeoutMs: 15_000,
        apiKey: context.apiKey,
        keySource: context.keySource,
      }
    );

    return {
      advice: result.object,
      usedModelId,
      usage: {
        promptTokens: result.usage?.promptTokens ?? 0,
        completionTokens: result.usage?.completionTokens ?? 0,
        totalTokens: result.usage?.totalTokens ?? 0,
      },
    };
  } catch (err) {
    console.warn("[StudyFlow AI] Overload advisor fallback to deterministic:", err);
    return { advice: fallbackAdvice, usedModelId: null, usage: emptyUsage };
  }
}
