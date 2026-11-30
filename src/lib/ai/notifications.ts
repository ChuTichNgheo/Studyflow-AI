import { generateText } from "ai";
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
  let fallbackTitle = "StudyFlow AI — Nhắc học tập";
  let fallbackBody = "Đã đến giờ tập trung rồi, mở lịch học ngay nhé!";

  if (input.scenario === "session_reminder") {
    fallbackTitle = `⏰ Còn ${input.remindBeforeMinutes ?? 15}p nữa: ${input.taskTitle ?? "Phiên tự học"}`;
    fallbackBody = `Chỉ cần bắt đầu 5 phút đầu tiên với "${input.taskTitle ?? "bài học"}" (${input.timeRange ?? "ngay bây giờ"}) — xong phiên này bạn sẽ thấy nhẹ đầu hơn hẳn!`;
  } else if (input.scenario === "morning_brief") {
    fallbackTitle = "☀️ Bản tin sáng StudyFlow AI";
    const missedPart =
      (input.missedSessionsCount ?? 0) > 0
        ? ` Bạn đang có ${input.missedSessionsCount} phiên bị lỡ trước đó — mở app bấm "Xếp bù 1 chạm" nhé!`
        : "";
    fallbackBody =
      (input.todaySessionsCount ?? 0) > 0
        ? `Chào ngày mới! Hôm nay bạn có ${input.todaySessionsCount} phiên tự học đã xếp né sạch TKB.${missedPart}`
        : `Chào ngày mới! Hôm nay lịch tự học của bạn đang thoáng.${missedPart || " Có muốn giao thêm mục tiêu mới cho AI xếp không?"}`;
  } else if (input.scenario === "evening_checkin") {
    fallbackTitle = "🌙 Check-in tiến độ buổi tối";
    fallbackBody =
      (input.unfinishedTodayCount ?? 0) > 0
        ? `Hôm nay còn ${input.unfinishedTodayCount} phiên chưa hoàn thành. Nếu mệt rồi hãy bấm "Vỡ kế hoạch" để AI tự dời sang ngày mai nhé!`
        : "Tuyệt vời! Bạn đã hoàn thành trọn vẹn kế hoạch hôm nay. Nghỉ ngơi sớm đúng giờ ngủ nhé!";
  } else if (input.scenario === "class_prep") {
    const mins = input.minutesUntilClass ?? 30;
    const cls = input.className ?? "Lớp học trên trường";
    const roomPart = input.classRoom ? ` (${input.classRoom})` : "";
    fallbackTitle = `🎒 ${mins}p nữa vào lớp ${cls}${roomPart}`;

    const reminders: string[] = [];
    if (input.homeworkTitles && input.homeworkTitles.length > 0) {
      reminders.push(`nhớ mang bài tập "${input.homeworkTitles.join(", ")}"`);
    }
    if ((input.bonusCount ?? 0) > 0) {
      const photoNote =
        (input.bonusPhotoCount ?? 0) > 0
          ? ` (${input.bonusPhotoCount} ảnh gốc sẵn sàng đối chiếu)`
          : " sẵn sàng đối chiếu";
      reminders.push(`bạn đang có ${input.bonusCount} minh chứng điểm cộng${photoNote}`);
    }

    fallbackBody =
      reminders.length > 0
        ? `${mins} phút nữa vào lớp ${cls}${roomPart} lúc ${input.classStartTime ?? "sắp tới"} — ${reminders.join(" và ")}!`
        : `${mins} phút nữa vào lớp ${cls}${roomPart} lúc ${input.classStartTime ?? "sắp tới"} — kiểm tra sách vở, sạc máy và lên lớp đúng giờ nhé!`;
  } else if (input.scenario === "event_prep") {
    const mins = input.minutesUntilEvent ?? 30;
    const ev = input.eventTitle ?? "Sự kiện trường LHU";
    fallbackTitle = `🎫 ${mins}p nữa bắt đầu: ${ev}`;
    fallbackBody = input.isDrlEvent
      ? `${mins} phút nữa diễn ra "${ev}" lúc ${input.eventStartTime ?? "sắp tới"} — nhớ mang thẻ SV quét QR điểm danh và chụp 1 ảnh check-in gửi vào StudyFlow AI để lưu minh chứng ĐRL nhé!`
      : `${mins} phút nữa bắt đầu "${ev}" lúc ${input.eventStartTime ?? "sắp tới"} — chuẩn bị di chuyển đúng giờ để không trễ lịch nhé!`;
  } else {
    fallbackTitle = "🚀 Demo StudyFlow AI Push — Hoạt động 100%!";
    fallbackBody =
      "Thông báo PWA Web Push chạy thật từ Background Engine! Chỉ cần bắt đầu 5 phút, cơn trì hoãn sẽ biến mất ngay.";
  }

  if (input.skipAi || !isApiKeyConfigured()) {
    return { title: fallbackTitle, body: fallbackBody, usedModelId: null };
  }

  try {
    const promptByScenario: Record<NotificationScenario, string> = {
      session_reminder: `Viết 1 câu nhắc Push Notification chống trì hoãn siêu ngắn (tối đa 25 từ, tiếng Việt trẻ trung cho sinh viên ĐH Lạc Hồng) trước giờ học ${input.remindBeforeMinutes ?? 15} phút cho nhiệm vụ "${input.taskTitle ?? "Đồ án Nhập môn ngành"}" thuộc mục tiêu "${input.goalTitle ?? "Học tập"}" khung giờ ${input.timeRange ?? "sắp tới"}. Chỉ trả về đúng nội dung câu nhắc, không ngoặc kép.`,
      morning_brief: `Viết 1 lời chào bản tin sáng ngắn gọn (tối đa 28 từ, tiếng Việt tích cực cho sinh viên) báo hôm nay có ${input.todaySessionsCount ?? 2} phiên tự học đã xếp 0% trùng TKB${
        (input.missedSessionsCount ?? 0) > 0
          ? ` và nhắc nhẹ đang có ${input.missedSessionsCount} phiên bị lỡ hôm qua có thể bấm "Xếp bù 1 chạm"`
          : ""
      }. Chỉ trả về đúng nội dung, không ngoặc kép.`,
      evening_checkin: `Viết 1 câu check-in buổi tối ấm áp (tối đa 25 từ, tiếng Việt) hỏi thăm sinh viên còn ${input.unfinishedTodayCount ?? 1} phiên hôm nay chưa xong và gợi ý bấm nút "Vỡ kế hoạch" để AI xếp lại nếu đang mệt. Chỉ trả về đúng nội dung, không ngoặc kép.`,
      class_prep: `Viết 1 câu thông báo Push nhắc chuẩn bị trước giờ lên lớp (tối đa 32 từ, tiếng Việt tự nhiên cho sinh viên): còn ${input.minutesUntilClass ?? 30} phút nữa vào lớp "${input.className ?? "Toán rời rạc"}"${input.classRoom ? ` phòng ${input.classRoom}` : ""} lúc ${input.classStartTime ?? "sắp tới"}. Dữ liệu thật từ kho môn học: ${
        input.homeworkTitles?.length
          ? `có bài tập "${input.homeworkTitles.join(", ")}"`
          : "chưa có bài tập mới"
      }; đang lưu ${input.bonusCount ?? 0} minh chứng điểm cộng (${input.bonusPhotoCount ?? 0} ảnh chụp bảng). Hãy nhắc đúng các dữ liệu thật đó (KHÔNG bịa thêm). Chỉ trả về đúng nội dung câu nhắc, không ngoặc kép.`,
      event_prep: `Viết 1 câu thông báo Push nhắc chuẩn bị trước sự kiện trường (tối đa 32 từ, tiếng Việt năng động cho sinh viên LHU): còn ${input.minutesUntilEvent ?? 30} phút nữa diễn ra "${input.eventTitle ?? "Hội thảo sinh viên"}" lúc ${input.eventStartTime ?? "sắp tới"}. ${
        input.isDrlEvent
          ? "Nhắc mang thẻ SV quét QR điểm danh và chụp 1 ảnh check-in gửi vào StudyFlow AI để lưu minh chứng Điểm Rèn Luyện (ĐRL)."
          : "Nhắc chuẩn bị di chuyển đúng giờ."
      } Chỉ trả về đúng nội dung câu nhắc, không ngoặc kép.`,
      demo_test: `Viết 1 câu thông báo Push chống trì hoãn thật ấn tượng, hài hước nhẹ nhàng (tối đa 25 từ, tiếng Việt) cho sinh viên chuẩn bị học phiên "${input.taskTitle ?? "Thuyết trình đồ án Nhập môn ngành"}". Chỉ trả về đúng nội dung, không ngoặc kép.`,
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
