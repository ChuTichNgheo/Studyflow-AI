import { generateText } from "ai";
import { isApiKeyConfigured, withModelFallback } from "./provider";

export type NotificationScenario =
  | "session_reminder"
  | "morning_brief"
  | "evening_checkin"
  | "demo_test";

interface NotificationCopyInput {
  scenario: NotificationScenario;
  taskTitle?: string;
  goalTitle?: string;
  timeRange?: string;
  todaySessionsCount?: number;
  unfinishedTodayCount?: number;
  remindBeforeMinutes?: number;
}

export async function draftAntiProcrastinationCopy(
  input: NotificationCopyInput
): Promise<{ title: string; body: string; usedModelId: string | null }> {
  // Nội dung dự phòng tức thì (đảm bảo Worker & nút Demo không bao giờ bị chậm hay lỗi)
  let fallbackTitle = "StudyFlow AI — Nhắc học tập";
  let fallbackBody = "Đã đến giờ tập trung rồi, mở lịch học ngay nhé!";

  if (input.scenario === "session_reminder") {
    fallbackTitle = `⏰ Còn ${input.remindBeforeMinutes ?? 15}p nữa: ${input.taskTitle ?? "Phiên tự học"}`;
    fallbackBody = `Chỉ cần bắt đầu 5 phút đầu tiên với "${input.taskTitle ?? "bài học"}" (${input.timeRange ?? "ngay bây giờ"}) — xong phiên này bạn sẽ thấy nhẹ đầu hơn hẳn!`;
  } else if (input.scenario === "morning_brief") {
    fallbackTitle = "☀️ Bản tin sáng StudyFlow AI";
    fallbackBody =
      (input.todaySessionsCount ?? 0) > 0
        ? `Chào ngày mới! Hôm nay bạn có ${input.todaySessionsCount} phiên tự học đã xếp né sạch TKB. Bắt đầu thật gọn gàng nhé!`
        : "Chào ngày mới! Hôm nay lịch tự học của bạn đang thoáng — có muốn giao thêm mục tiêu mới cho AI xếp không?";
  } else if (input.scenario === "evening_checkin") {
    fallbackTitle = "🌙 Check-in tiến độ buổi tối";
    fallbackBody =
      (input.unfinishedTodayCount ?? 0) > 0
        ? `Hôm nay còn ${input.unfinishedTodayCount} phiên chưa hoàn thành. Nếu mệt rồi hãy bấm "Vỡ kế hoạch" để AI tự dời sang ngày mai nhé!`
        : "Tuyệt vời! Bạn đã hoàn thành trọn vẹn kế hoạch hôm nay. Nghỉ ngơi sớm đúng giờ ngủ nhé!";
  } else {
    fallbackTitle = "🚀 Demo StudyFlow AI Push — Hoạt động 100%!";
    fallbackBody =
      "Thông báo PWA Web Push chạy thật từ Background Engine! Chỉ cần bắt đầu 5 phút, cơn trì hoãn sẽ biến mất ngay.";
  }

  if (!isApiKeyConfigured()) {
    return { title: fallbackTitle, body: fallbackBody, usedModelId: null };
  }

  try {
    const promptByScenario: Record<NotificationScenario, string> = {
      session_reminder: `Viết 1 câu nhắc Push Notification chống trì hoãn siêu ngắn (tối đa 25 từ, tiếng Việt trẻ trung cho sinh viên ĐH Lạc Hồng) trước giờ học ${input.remindBeforeMinutes ?? 15} phút cho nhiệm vụ "${input.taskTitle ?? "Đồ án Nhập môn ngành"}" thuộc mục tiêu "${input.goalTitle ?? "Học tập"}" khung giờ ${input.timeRange ?? "sắp tới"}. Chỉ trả về đúng nội dung câu nhắc, không ngoặc kép.`,
      morning_brief: `Viết 1 lời chào bản tin sáng ngắn gọn (tối đa 25 từ, tiếng Việt tích cực cho sinh viên) báo hôm nay có ${input.todaySessionsCount ?? 2} phiên tự học đã xếp 0% trùng TKB. Chỉ trả về đúng nội dung, không ngoặc kép.`,
      evening_checkin: `Viết 1 câu check-in buổi tối ấm áp (tối đa 25 từ, tiếng Việt) hỏi thăm sinh viên còn ${input.unfinishedTodayCount ?? 1} phiên hôm nay chưa xong và gợi ý bấm nút "Vỡ kế hoạch" để AI xếp lại nếu đang mệt. Chỉ trả về đúng nội dung, không ngoặc kép.`,
      demo_test: `Viết 1 câu thông báo Push chống trì hoãn thật ấn tượng, hài hước nhẹ nhàng (tối đa 25 từ, tiếng Việt) cho sinh viên chuẩn bị học phiên "${input.taskTitle ?? "Thuyết trình đồ án Nhập môn ngành"}". Chỉ trả về đúng nội dung, không ngoặc kép.`,
    };

    // Dùng tầng `fast` (gemini-3.1-flash-lite — quỹ 500 RPD riêng biệt với Chat!)
    const { result, usedModelId } = await withModelFallback(
      ["fast", "primary", "fallback"],
      async (model, _id, _tier, abortSignal) =>
        generateText({
          model,
          maxRetries: 0,
          abortSignal,
          temperature: 0.7,
          prompt: promptByScenario[input.scenario],
        }),
      { timeoutMs: 8_000 }
    );

    const text = result.text.trim().replace(/^["'“”]+|["'“”]+$/g, "");
    return {
      title: fallbackTitle,
      body: text.length >= 10 ? text : fallbackBody,
      usedModelId,
    };
  } catch {
    return { title: fallbackTitle, body: fallbackBody, usedModelId: null };
  }
}
