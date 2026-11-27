import { z } from "zod";

export const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
export const dateStrRegex = /^\d{4}-\d{2}-\d{2}$/;

export const subtaskDraftSchema = z.object({
  title: z.string().min(2).max(140).describe("Tên đầu việc ngắn gọn, rõ hành động"),
  description: z
    .string()
    .max(300)
    .optional()
    .describe("Mô tả ngắn nội dung cần làm"),
  estimatedMinutes: z
    .number()
    .int()
    .min(30)
    .max(360)
    .describe("Ước lượng thời lượng thực tế bằng phút (bội số của 15 hoặc 30)"),
  orderIndex: z
    .number()
    .int()
    .min(0)
    .describe("Thứ tự thực hiện tăng dần (0, 1, 2...) theo Backward Planning"),
  difficulty: z
    .enum(["easy", "medium", "hard"])
    .describe("Mức độ khó để thuật toán ưu tiên khung giờ tập trung cao"),
  motivationTip: z
    .string()
    .max(180)
    .optional()
    .describe("Câu nhắc ngắn chống trì hoãn bằng tiếng Việt cho đầu việc này"),
});

export const createStudyPlanParamsSchema = z.object({
  goalTitle: z.string().min(2).max(140).describe("Tên mục tiêu lớn / đồ án / kỳ thi"),
  goalDescription: z
    .string()
    .max(400)
    .optional()
    .describe("Tóm tắt yêu cầu của mục tiêu"),
  deadlineDate: z
    .string()
    .regex(dateStrRegex, "Định dạng YYYY-MM-DD theo giờ Việt Nam")
    .describe("Ngày hạn chót (YYYY-MM-DD) tính từ ngày hiện tại"),
  deadlineTime: z
    .string()
    .regex(hhmmRegex, "Định dạng HH:mm")
    .default("22:00")
    .describe("Giờ hạn chót trong ngày (mặc định 22:00)"),
  priority: z
    .enum(["high", "medium", "low"])
    .default("high")
    .describe("Độ ưu tiên của mục tiêu"),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional()
    .describe("Mã màu hex hiển thị trên lịch"),
  subtasks: z
    .array(subtaskDraftSchema)
    .min(1)
    .max(12)
    .describe("Danh sách đầu việc nhỏ đã rã theo thứ tự logic từ đầu đến cuối"),
});

export const addFixedBusyBlockParamsSchema = z.object({
  title: z.string().min(1).max(120).describe("Tên lịch học / lịch bận"),
  category: z
    .enum(["class", "work", "personal", "busy_once"])
    .default("busy_once")
    .describe("Loại lịch: class (học trên trường), work (làm thêm), personal, busy_once (bận đột xuất 1 ngày)"),
  isRecurring: z
    .boolean()
    .describe("true nếu lặp hằng tuần theo thứ; false nếu chỉ bận 1 ngày cụ thể"),
  dayOfWeek: z
    .number()
    .int()
    .min(0)
    .max(6)
    .nullable()
    .optional()
    .describe("0=Chủ nhật, 1=Thứ 2, ..., 6=Thứ 7 (bắt buộc khi isRecurring=true)"),
  specificDate: z
    .string()
    .regex(dateStrRegex)
    .nullable()
    .optional()
    .describe("YYYY-MM-DD theo giờ Việt Nam (bắt buộc khi isRecurring=false)"),
  startTime: z.string().regex(hhmmRegex).describe("Giờ bắt đầu HH:mm"),
  endTime: z.string().regex(hhmmRegex).describe("Giờ kết thúc HH:mm"),
  autoRescheduleConflicts: z
    .boolean()
    .default(true)
    .describe("Tự động xếp lại các phiên tự học bị trùng với lịch bận mới"),
});

export const rescheduleScheduleParamsSchema = z.object({
  mode: z
    .enum([
      "affected_only",
      "today_remaining",
      "missed_and_affected",
      "all_unfinished",
    ])
    .default("today_remaining")
    .describe(
      "today_remaining: dời toàn bộ phần còn lại hôm nay; missed_and_affected: dời các phiên đã lỡ/xung đột; all_unfinished: tối ưu lại toàn bộ lịch chưa học"
    ),
  reason: z
    .string()
    .max(200)
    .optional()
    .describe("Lý do ngắn gọn (VD: tối nay mệt/bận)"),
});

export const timetableOcrBlockSchema = z.object({
  title: z.string().min(1).max(120).describe("Tên môn học hoặc hoạt động"),
  category: z
    .enum(["class", "work", "personal"])
    .default("class")
    .describe("Phân loại khung giờ"),
  dayOfWeek: z
    .number()
    .int()
    .min(0)
    .max(6)
    .describe("0=Chủ nhật, 1=Thứ 2, 2=Thứ 3, 3=Thứ 4, 4=Thứ 5, 5=Thứ 6, 6=Thứ 7"),
  startTime: z.string().regex(hhmmRegex).describe("Giờ bắt đầu HH:mm"),
  endTime: z.string().regex(hhmmRegex).describe("Giờ kết thúc HH:mm"),
  room: z
    .string()
    .max(50)
    .nullable()
    .optional()
    .describe("Phòng học nếu có trên ảnh TKB (VD: C302, B204, Lab A105)"),
  lecturer: z
    .string()
    .max(80)
    .nullable()
    .optional()
    .describe("Tên giảng viên nếu có trên ảnh TKB"),
  code: z
    .string()
    .max(30)
    .nullable()
    .optional()
    .describe("Mã môn học nếu có trên ảnh TKB"),
  confidence: z
    .enum(["high", "medium", "low"])
    .default("high")
    .describe("Mức độ tự tin khi đọc từ ảnh"),
  note: z.string().max(120).optional().describe("Ghi chú tiết học hoặc nhóm lớp nếu thấy"),
});

export const timetableOcrOutputSchema = z.object({
  summary: z
    .string()
    .describe("Tóm tắt ngắn tiếng Việt số môn & khung giờ đã nhận diện được"),
  blocks: z
    .array(timetableOcrBlockSchema)
    .describe("Danh sách các khung giờ học cố định hàng tuần trích xuất từ ảnh"),
});

export type CreateStudyPlanParams = z.infer<typeof createStudyPlanParamsSchema>;
export type AddFixedBusyBlockParams = z.infer<typeof addFixedBusyBlockParamsSchema>;
export type RescheduleScheduleParams = z.infer<typeof rescheduleScheduleParamsSchema>;
export type TimetableOcrOutput = z.infer<typeof timetableOcrOutputSchema>;
