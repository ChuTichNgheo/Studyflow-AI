import { generateText } from "ai";
import { BRAND_CONFIG } from "@/config/brand";
import { isApiKeyConfigured, withModelFallback } from "./provider";

export type NotificationScenario =
  | "session_reminder"
  | "morning_brief"
  | "evening_checkin"
  | "class_prep"
  | "event_prep"
  | "demo_test";

interface NotificationCopyInput {
  scenario: NotificationScenario;
  taskTitle?: string;
  goalTitle?: string;
  timeRange?: string;
  todaySessionsCount?: number;
  unfinishedTodayCount?: number;
  missedSessionsCount?: number;
  remindBeforeMinutes?: number;
  // Dành cho kịch bản Proactive Class Prep (5D)
  className?: string;
  classRoom?: string | null;
  classStartTime?: string;
  minutesUntilClass?: number;
  homeworkTitles?: string[];
  bonusCount?: number;
  bonusPhotoCount?: number;
  // Dành cho kịch bản Proactive Campus Event Prep (7B)
  eventTitle?: string;
  eventStartTime?: string;
  minutesUntilEvent?: number;
  isDrlEvent?: boolean;
  // Tắt gọi AI khi test hoặc chế độ deterministic
  skipAi?: boolean;
}

export async function draftAntiProcrastinationCopy(
  input: NotificationCopyInput
): Promise<{ title: string; body: string; usedModelId: string | null }> {
  const brand = BRAND_CONFIG.appName;
  let fallbackTitle = `${brand} — Nhắc lịch trình`;
  let fallbackBody = "Đã đến giờ bắt đầu phiên tập trung theo kế hoạch.";

  if (input.scenario === "session_reminder") {
    fallbackTitle = `Còn ${input.remindBeforeMinutes ?? 15} phút: ${input.taskTitle ?? "Phiên tập trung"}`;
    fallbackBody = `Bắt đầu 5 phút đầu tiên với "${input.taskTitle ?? "nhiệm vụ"}" (${input.timeRange ?? "sắp tới"}) để duy trì nhịp tiến độ ổn định.`;
  } else if (input.scenario === "morning_brief") {
    fallbackTitle = `Bản tin sáng — ${brand}`;
    const missedPart =
      (input.missedSessionsCount ?? 0) > 0
        ? ` Hiện có ${input.missedSessionsCount} phiên quá giờ cần sắp xếp bù.`
        : "";
    fallbackBody =
      (input.todaySessionsCount ?? 0) > 0
        ? `Chào buổi sáng. Hôm nay bạn có ${input.todaySessionsCount} phiên đã được phân bổ 0% trùng lịch.${missedPart}`
        : `Chào buổi sáng. Lịch trình hôm nay đang thông thoáng.${missedPart || " Bạn có thể thêm mục tiêu mới để AI lập kế hoạch."}`;
  } else if (input.scenario === "evening_checkin") {
    fallbackTitle = `Tổng kết buổi tối — ${brand}`;
    fallbackBody =
      (input.unfinishedTodayCount ?? 0) > 0
        ? `Hôm nay còn ${input.unfinishedTodayCount} phiên chưa hoàn thành. Mở tính năng Điều phối lại để tự động chuyển sang khung giờ trống kế tiếp.`
        : "Bạn đã hoàn thành toàn bộ kế hoạch hôm nay. Chúc bạn nghỉ ngơi đúng giờ.";
  } else if (input.scenario === "class_prep") {
    const mins = input.minutesUntilClass ?? 30;
    const cls = input.className ?? "Lớp học";
    const roomPart = input.classRoom ? ` (${input.classRoom})` : "";
    fallbackTitle = `Còn ${mins} phút trước giờ học ${cls}${roomPart}`;

    const reminders: string[] = [];
    if (input.homeworkTitles && input.homeworkTitles.length > 0) {
      reminders.push(`chuẩn bị bài tập "${input.homeworkTitles.join(", ")}"`);
    }
    if ((input.bonusCount ?? 0) > 0) {
      const photoNote =
        (input.bonusPhotoCount ?? 0) > 0
          ? ` (${input.bonusPhotoCount} ảnh minh chứng sẵn sàng đối chiếu)`
          : " sẵn sàng đối chiếu";
      reminders.push(`có ${input.bonusCount} ghi nhận điểm cộng${photoNote}`);
    }

    fallbackBody =
      reminders.length > 0
        ? `${mins} phút nữa vào lớp ${cls}${roomPart} lúc ${input.classStartTime ?? "sắp tới"} — ${reminders.join(" và ")}.`
        : `${mins} phút nữa vào lớp ${cls}${roomPart} lúc ${input.classStartTime ?? "sắp tới"} — kiểm tra tài liệu và di chuyển đúng giờ.`;
  } else if (input.scenario === "event_prep") {
    const mins = input.minutesUntilEvent ?? 30;
    const ev = input.eventTitle ?? "Sự kiện đã đăng ký";
    fallbackTitle = `Còn ${mins} phút trước sự kiện: ${ev}`;
    fallbackBody = input.isDrlEvent
      ? `${mins} phút nữa diễn ra "${ev}" lúc ${input.eventStartTime ?? "sắp tới"} — mang thẻ điểm danh và lưu ảnh check-in vào ${brand} để cập nhật minh chứng.`
      : `${mins} phút nữa bắt đầu "${ev}" lúc ${input.eventStartTime ?? "sắp tới"} — chuẩn bị di chuyển đúng giờ.`;
  } else {
    fallbackTitle = `${brand} — Kiểm tra kết nối thông báo`;
    fallbackBody =
      "Hệ thống Web Push đã kết nối thành công. Bạn sẽ nhận được nhắc nhở tự động trước mỗi phiên làm việc và sự kiện quan trọng.";
  }

  if (input.skipAi || !isApiKeyConfigured()) {
    return { title: fallbackTitle, body: fallbackBody, usedModelId: null };
  }

  try {
    const promptByScenario: Record<NotificationScenario, string> = {
      session_reminder: `Viết 1 câu nhắc Push Notification ngắn gọn, chuyên nghiệp (tối đa 25 từ, tiếng Việt) trước giờ bắt đầu ${input.remindBeforeMinutes ?? 15} phút cho nhiệm vụ "${input.taskTitle ?? "Phiên tập trung"}" thuộc mục tiêu "${input.goalTitle ?? "Kế hoạch"}" khung giờ ${input.timeRange ?? "sắp tới"}. Chỉ trả về đúng nội dung câu nhắc, không ngoặc kép.`,
      morning_brief: `Viết 1 câu bản tin sáng ngắn gọn, chuyên nghiệp (tối đa 28 từ, tiếng Việt) báo hôm nay có ${input.todaySessionsCount ?? 2} phiên đã xếp 0% trùng lịch${
        (input.missedSessionsCount ?? 0) > 0
          ? ` và nhắc có ${input.missedSessionsCount} phiên quá giờ có thể bấm "Sắp xếp bù tự động"`
          : ""
      }. Chỉ trả về đúng nội dung, không ngoặc kép.`,
      evening_checkin: `Viết 1 câu tổng kết buổi tối lịch sự, ngắn gọn (tối đa 25 từ, tiếng Việt) thông báo còn ${input.unfinishedTodayCount ?? 1} phiên hôm nay chưa hoàn thành và gợi ý dùng nút "Điều phối lại" để tự chuyển sang ngày mai. Chỉ trả về đúng nội dung, không ngoặc kép.`,
      class_prep: `Viết 1 câu thông báo Push nhắc chuẩn bị trước giờ học (tối đa 32 từ, tiếng Việt rõ ràng): còn ${input.minutesUntilClass ?? 30} phút nữa vào lớp "${input.className ?? "Toán rời rạc"}"${input.classRoom ? ` phòng ${input.classRoom}` : ""} lúc ${input.classStartTime ?? "sắp tới"}. Dữ liệu thật từ kho môn học: ${
        input.homeworkTitles?.length
          ? `có bài tập "${input.homeworkTitles.join(", ")}"`
          : "chưa có bài tập mới"
      }; đang lưu ${input.bonusCount ?? 0} minh chứng điểm cộng (${input.bonusPhotoCount ?? 0} ảnh chụp bảng). Hãy nhắc đúng các dữ liệu thật đó (KHÔNG bịa thêm). Chỉ trả về đúng nội dung câu nhắc, không ngoặc kép.`,
      event_prep: `Viết 1 câu thông báo Push nhắc chuẩn bị trước sự kiện (tối đa 32 từ, tiếng Việt chuyên nghiệp): còn ${input.minutesUntilEvent ?? 30} phút nữa diễn ra "${input.eventTitle ?? "Sự kiện"}" lúc ${input.eventStartTime ?? "sắp tới"}. ${
        input.isDrlEvent
          ? `Nhắc mang thẻ điểm danh và lưu ảnh check-in vào ${brand} để ghi nhận minh chứng.`
          : "Nhắc chuẩn bị di chuyển đúng giờ."
      } Chỉ trả về đúng nội dung câu nhắc, không ngoặc kép.`,
      demo_test: `Viết 1 câu thông báo Push kiểm tra kết nối thật gọn gàng, truyền cảm hứng tập trung (tối đa 22 từ, tiếng Việt) cho người dùng ${brand}. Chỉ trả về đúng nội dung, không ngoặc kép.`,
    };

    const { result, usedModelId } = await withModelFallback(
      ["fast", "primary", "fallback"],
      async (model, _id, _tier, abortSignal) =>
        generateText({
          model,
          maxRetries: 0,
          abortSignal,
          temperature: 0.65,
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
