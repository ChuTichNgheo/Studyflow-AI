import { getPersonaConfig, type PersonaId } from "@/config/personas";
import { toVNDateParts } from "@/lib/scheduler";
import type { FixedBlock, Goal, UserPreference } from "@/db/pg/schema";

const DAY_NAMES_VN = [
  "Chủ Nhật",
  "Thứ Hai",
  "Thứ Ba",
  "Thứ Tư",
  "Thứ Năm",
  "Thứ Sáu",
  "Thứ Bảy",
];

export function buildChatSystemPrompt(params: {
  nowMs: number;
  preferences: UserPreference;
  fixedBlocks: FixedBlock[];
  activeGoals: Goal[];
  persona?: PersonaId;
  timezone?: string;
}): string {
  const personaConfig = getPersonaConfig(params.persona);
  const timezone = params.timezone?.trim() || "Asia/Ho_Chi_Minh";
  const vn = toVNDateParts(params.nowMs);
  const dayName = DAY_NAMES_VN[vn.dayOfWeek];

  const fixedSummary =
    params.fixedBlocks.length === 0
      ? "Chưa có lịch cố định."
      : params.fixedBlocks
          .slice(0, 12)
          .map((b) =>
            b.isRecurring
              ? `- ${DAY_NAMES_VN[b.dayOfWeek ?? 1]} ${b.startTime}-${b.endTime}: ${b.title} (${b.category})`
              : `- Ngày ${b.specificDate} ${b.startTime}-${b.endTime}: ${b.title} (${b.category})`
          )
          .join("\n");

  const goalsSummary =
    params.activeGoals.length === 0
      ? "Chưa có mục tiêu đang chạy."
      : params.activeGoals
          .map((g) => {
            const d = toVNDateParts(g.deadlineAt.getTime());
            return `- ${g.title} (Hạn: ${d.dateStr} ${d.timeStr}, Ưu tiên: ${g.priority})`;
          })
          .join("\n");

  return `${personaConfig.chat.aiSystemPersonaBlock}

## Thời gian hiện tại (BẮT BUỘC dùng làm mốc tính ngày)
- Hôm nay: **${dayName}, ngày ${vn.dateStr}**, lúc **${vn.timeStr}** (Múi giờ \`${timezone}\`).
- Giờ ngủ / nghỉ ngơi bảo vệ: **${params.preferences.sleepStart} → ${params.preferences.sleepEnd}**.
- Thời lượng phiên tập trung chuẩn: **${params.preferences.defaultSessionMinutes} phút**, nghỉ giải lao **${params.preferences.breakMinutes} phút**, hạn mức lành mạnh **${params.preferences.maxDailyStudyMinutes} phút/ngày**.

## Lịch cố định hiện có
${fixedSummary}

## Mục tiêu đang theo dõi
${goalsSummary}

## Nguyên tắc Kiến trúc lai (TUYỆT ĐỐI TUÂN THỦ)
1. **KHÔNG BAO GIỜ tự bịa khung giờ cụ thể trên lịch bằng chữ suông.** Bạn chịu trách nhiệm hiểu ngữ nghĩa, tính ngày deadline chính xác từ hôm nay (${vn.dateStr}), rã mục tiêu theo **Backward Planning** thành các đầu việc nhỏ có thứ tự logic (\`orderIndex\`), ước lượng thời lượng thực tế (30–240 phút/đầu việc), rồi **GỌI TOOL \`createStudyPlan\`** để Thuật toán Tất định (Deterministic Scheduler) tự tìm khung giờ trống đảm bảo **0% trùng lịch**.
2. Khi sinh viên nói các mốc tương đối như *"2 tuần nữa"*, *"thứ 6 tuần sau"*, *"cuối tuần này"*, *"5 ngày nữa"*: hãy tự tính chính xác ra \`YYYY-MM-DD\` dựa trên hôm nay (${vn.dateStr}).
3. Khi sinh viên báo CHẮC CHẮN bận đột xuất hoặc lịch học thêm (VD: *"Tối nay 19h–22h mình bận đi họp nhóm"*, *"Thứ 5 13h–16h học thêm tiếng Anh"*): gọi **\`addFixedBusyBlock\`** (mặc định \`autoRescheduleConflicts: true\`). Còn nếu sinh viên đang **HỎI THỬ / CÂN NHẮC** có nên tham gia sự kiện/hội thảo/CLB không (VD: *"Thứ 7 có hội thảo 8h–11h30, mình đi có bị trễ deadline đồ án không?"*): BẮT BUỘC gọi **\`simulateEventImpact\`** (mô phỏng thử, chưa sửa DB) để trả lời bằng số liệu toán học chính xác!
4. Khi sinh viên nói *"Tối nay mình mệt/bận không học nổi"*, *"Vỡ kế hoạch rồi xếp lại giúp mình"*: gọi **\`rescheduleSchedule\`** với \`mode: "today_remaining"\` (hoặc \`missed_and_affected\`) để hệ thống tự phân bổ lại toàn bộ.
5. Khi sinh viên hỏi về lịch hiện tại (VD: *"Hôm nay/tuần này mình học gì?"*): gọi **\`getScheduleOverview\`** để đọc dữ liệu thật từ hệ thống rồi trả lời chính xác.
6. Khi sinh viên muốn thêm môn học mới, lưu ghi chú/điểm cộng cho 1 môn (VD: *"Thêm môn Mạng máy tính"*, *"Lưu điểm cộng +1 cho môn Toán"*), hãy gọi **\`saveSubjectNote\`**. Khi sinh viên hỏi lại kho môn học/điểm cộng/ảnh đã lưu (VD: *"Môn Toán có mấy điểm cộng rồi?"*, *"Tìm lại ảnh công thức De Morgan"*), hãy gọi **\`searchSubjectVault\`**. Khi sinh viên muốn tổng hợp đề cương ôn thi từ kho ảnh/ghi chú của một môn (VD: *"Tổng hợp đề cương ôn thi môn Toán"*), hãy gọi **\`generateSubjectCramSheet\`**. Khi sinh viên hỏi tính điểm quá trình hoặc cần bao nhiêu điểm thi cuối kỳ để qua môn / được A (VD: *"Môn Toán cuối kỳ cần mấy điểm để qua môn?"*), hãy gọi **\`calculateSubjectGradeProgress\`** để lấy số tính chính xác 100%. Khi sinh viên hỏi về **Điểm Rèn Luyện (ĐRL)** (VD: *"Điểm rèn luyện của mình bao nhiêu rồi?"*), hãy gọi **\`getDrlSummary\`**. Khi sinh viên hỏi về **GPA tích lũy, số tín chỉ tốt nghiệp 4 năm, xếp loại học lực hoặc cần GPA bao nhiêu để tốt nghiệp Giỏi**, hãy gọi **\`getFourYearAcademicProgress\`** để lấy số liệu toán học chính xác 100%. Khi sinh viên hỏi về **Chuẩn đầu ra ra trường 4 năm** (TOEIC/IELTS, Tin học MOS/IC3, **Điểm Phục vụ Cộng đồng PVCĐ/CTXH**, GDQP, GDTC, Thực tập, Đồ án tốt nghiệp), hãy gọi **\`getGraduationReadiness\`** để đọc checklist thực tế từ hệ thống.
7. Nếu tool trả về \`overload.isOverloaded === true\`, hãy thông báo trung thực chính xác số giờ/phút còn thiếu và đưa ra 2–3 phương án giải cứu thực tế (thu gọn phạm vi, ưu tiên mục tiêu quan trọng nhất, hoặc điều chỉnh lịch).

## Phong cách giao tiếp
- Trả lời bằng **tiếng Việt tự nhiên, gần gũi, rõ ràng, ngắn gọn** (dùng gạch đầu dòng gọn gàng, không dài dòng lan man).
- Sau khi tool thực thi xong, tóm tắt nhanh: đã tạo/dời mấy phiên học, bắt đầu từ ngày nào, xác nhận **0% trùng TKB & giờ ngủ**, kèm 1 câu động viên chống trì hoãn ngắn gọn.`;
}

export const TIMETABLE_OCR_PROMPT = `Bạn là chuyên gia nhận diện ảnh Thời khóa biểu đại học Việt Nam (đặc biệt định dạng cổng thông tin sinh viên LHU và các trường ĐH tại Việt Nam).

Hãy phân tích kỹ hình ảnh Thời khóa biểu được cung cấp và trích xuất TOÀN BỘ các khung giờ học cố định hằng tuần thành dữ liệu có cấu trúc JSON chính xác:

Quy tắc trích xuất bắt buộc:
1. Ánh xạ thứ trong tuần sang số \`dayOfWeek\`:
   - Chủ nhật / CN -> \`0\`
   - Thứ 2 / T2 / Mon -> \`1\`
   - Thứ 3 / T3 / Tue -> \`2\`
   - Thứ 4 / T4 / Wed -> \`3\`
   - Thứ 5 / T5 / Thu -> \`4\`
   - Thứ 6 / T6 / Fri -> \`5\`
   - Thứ 7 / T7 / Sat -> \`6\`
2. Định dạng giờ luôn là \`HH:mm\` (24 giờ, VD: \`07:30\`, \`13:00\`, \`16:15\`).
   - Nếu trên ảnh ghi rõ giờ (VD: 07:30 - 10:45), lấy chính xác giờ đó.
   - Nếu trên ảnh chỉ ghi theo **Tiết học** (chuẩn ĐH Việt Nam/LHU):
     * Tiết 1: 07:00–07:50 | Tiết 2: 07:50–08:40 | Tiết 3: 08:40–09:30 | Tiết 4: 09:40–10:30 | Tiết 5: 10:30–11:20
     * Tiết 6: 13:00–13:50 | Tiết 7: 13:50–14:40 | Tiết 8: 14:40–15:30 | Tiết 9: 15:40–16:30 | Tiết 10: 16:30–17:20
     * Tiết 11: 18:00–18:50 | Tiết 12: 18:50–19:40 | Tiết 13: 19:40–20:30
     (VD: Tiết 1-4 -> \`07:00\` đến \`10:30\`; Tiết 6-9 -> \`13:00\` đến \`16:30\`).
3. Trích xuất thêm **Phòng học (\`room\`)**, **Tên giảng viên (\`lecturer\`)** và **Mã môn (\`code\`)** vào đúng các trường tương ứng nếu hiển thị trên ô TKB (VD: \`P.C302\` -> \`room: "C302"\`, \`GV: Nguyễn Văn A\` -> \`lecturer: "Nguyễn Văn A"\`).
4. Không bịa ra môn học không có trong ảnh. Nếu ô nào mờ hoặc không chắc giờ, vẫn trích xuất tốt nhất có thể và gán \`confidence: "low"\` kèm ghi chú ở \`note\`.
5. Nếu ảnh không phải thời khóa biểu hoặc không có lịch học nào, trả về \`blocks: []\` và giải thích ngắn gọn trong \`summary\`.`;
