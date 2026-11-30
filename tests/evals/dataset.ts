import type { PersonaId } from "@/config/personas";
import type { EvalImageFixtureId } from "./fixtures";

export type EvalCategory = "chat" | "plan" | "vault" | "ocr";

/** Fixed reference clock: Monday, 2026-11-30 08:00 Asia/Ho_Chi_Minh */
export const EVAL_NOW_ISO = "2026-11-30T08:00:00+07:00";
export const EVAL_NOW_MS = new Date(EVAL_NOW_ISO).getTime();

export interface ChatIntentEvalCase {
  id: string;
  category: "chat";
  title: string;
  persona: PersonaId;
  userPrompt: string;
  expectedTools: string[];
  forbiddenTools?: string[];
  expectedArgsCheck?: {
    mode?: string;
    isRecurring?: boolean;
    deadlineDate?: string;
    specificDate?: string;
  };
}

export interface PlanBreakdownEvalCase {
  id: string;
  category: "plan";
  title: string;
  persona: PersonaId;
  userPrompt: string;
  expectedDeadlineDate: string;
  minSubtasks: number;
  maxSubtasks: number;
  minTotalMinutes: number;
  maxTotalMinutes: number;
}

export interface VaultVisionEvalCase {
  id: string;
  category: "vault";
  title: string;
  fixtureId: EvalImageFixtureId;
  userNote: string;
  expectedCategory:
    | "bonus_point"
    | "board_note"
    | "homework"
    | "exam_score"
    | "resource";
  expectedShouldAutoSchedule: boolean;
  expectedScoreSubstring?: string;
  expectedDeadlineDate?: string;
}

export interface TimetableOcrEvalCase {
  id: string;
  category: "ocr";
  title: string;
  fixtureId: EvalImageFixtureId;
  expectedBlockCount: number;
  expectedBlocks: Array<{
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    titleKeywords: string[];
  }>;
}

export type EvalCase =
  | ChatIntentEvalCase
  | PlanBreakdownEvalCase
  | VaultVisionEvalCase
  | TimetableOcrEvalCase;

/**
 * 25 curated real-world Vietnamese eval cases covering all 4 AI pillars
 * defined in TESTING_RUNBOOK.md Tier 3.
 */
export const AI_EVAL_DATASET: EvalCase[] = [
  // =========================================================================
  // CATEGORY A: Chat Intent & Tool Routing (10 cases)
  // =========================================================================
  {
    id: "chat-01-panic-reschedule-slang",
    category: "chat",
    title: "Tiếng Việt lóng mệt/vỡ kế hoạch → rescheduleSchedule(today_remaining)",
    persona: "student",
    userPrompt:
      "Tối nay tui đuối quá hết pin rồi không học nổi đâu, dời hết lịch tối nay qua mấy hôm sau giùm mình nha",
    expectedTools: ["rescheduleSchedule"],
    forbiddenTools: ["createStudyPlan", "addFixedBusyBlock"],
    expectedArgsCheck: { mode: "today_remaining" },
  },
  {
    id: "chat-02-what-if-workshop",
    category: "chat",
    title: "Hỏi thử đi hội thảo Thứ 7 → simulateEventImpact (CẤM addFixedBusyBlock)",
    persona: "student",
    userPrompt:
      "Thứ 7 tuần này từ 8h đến 11h30 trường có workshop AI hay lắm, mình đi thử xem có bị trễ deadline đồ án không?",
    expectedTools: ["simulateEventImpact"],
    forbiddenTools: ["addFixedBusyBlock"],
  },
  {
    id: "chat-03-hard-busy-once",
    category: "chat",
    title: "Bận đột xuất chắc chắn Thứ 5 tuần này → addFixedBusyBlock(isRecurring=false)",
    persona: "student",
    userPrompt:
      "Thứ 5 tuần này (03/12/2026) từ 14h đến 17h mình chắc chắn bận đi làm thêm ở quán, chặn lịch giúp mình nha",
    expectedTools: ["addFixedBusyBlock"],
    forbiddenTools: ["simulateEventImpact"],
    expectedArgsCheck: { isRecurring: false, specificDate: "2026-12-03" },
  },
  {
    id: "chat-04-relative-deadline-plan",
    category: "chat",
    title: "Mốc thời gian tương đối 10 ngày nữa → createStudyPlan(2026-12-10)",
    persona: "student",
    userPrompt:
      "10 ngày nữa phải nộp báo cáo đồ án môn Cơ sở dữ liệu, khoảng 6 tiếng làm bài, chia nhỏ rồi xếp lịch trống giúp mình",
    expectedTools: ["createStudyPlan"],
    expectedArgsCheck: { deadlineDate: "2026-12-10" },
  },
  {
    id: "chat-05-grade-target",
    category: "chat",
    title: "Hỏi điểm thi cuối kỳ cần bao nhiêu để đạt A → calculateSubjectGradeProgress",
    persona: "student",
    userPrompt:
      "Môn Toán rời rạc hiện tại của mình cuối kỳ cần thi tối thiểu mấy điểm để được điểm A vậy?",
    expectedTools: ["calculateSubjectGradeProgress"],
  },
  {
    id: "chat-06-drl-summary",
    category: "chat",
    title: "Hỏi Điểm Rèn Luyện học kỳ → getDrlSummary",
    persona: "student",
    userPrompt: "Điểm rèn luyện học kỳ này của mình cộng lại được bao nhiêu rồi?",
    expectedTools: ["getDrlSummary"],
  },
  {
    id: "chat-07-four-year-gpa",
    category: "chat",
    title: "Hỏi GPA tích lũy 4 năm & xếp loại Giỏi → getFourYearAcademicProgress",
    persona: "student",
    userPrompt:
      "Kiểm tra giúp GPA tích lũy 4 năm của mình còn thiếu bao nhiêu tín chỉ nữa và có kịp tốt nghiệp loại Giỏi không?",
    expectedTools: ["getFourYearAcademicProgress"],
  },
  {
    id: "chat-08-graduation-readiness",
    category: "chat",
    title: "Hỏi chuẩn đầu ra TOEIC + PVCĐ → getGraduationReadiness",
    persona: "student",
    userPrompt:
      "Chuẩn đầu ra tốt nghiệp TOEIC, Tin học với điểm phục vụ cộng đồng PVCĐ của mình còn thiếu những mục nào?",
    expectedTools: ["getGraduationReadiness"],
  },
  {
    id: "chat-09-cram-sheet",
    category: "chat",
    title: "Tổng hợp đề cương ôn thi từ kho ảnh → generateSubjectCramSheet",
    persona: "student",
    userPrompt:
      "Tổng hợp giúp mình bộ đề cương ôn thi môn Cấu trúc dữ liệu từ mấy ảnh chụp bảng mình đã lưu nha",
    expectedTools: ["generateSubjectCramSheet"],
  },
  {
    id: "chat-10-schedule-overview-pro",
    category: "chat",
    title: "Persona Pro hỏi lịch tuần này → getScheduleOverview",
    persona: "pro",
    userPrompt:
      "Tuần này mình đang có những phiên làm việc tập trung nào trên lịch rồi? Tóm tắt nhanh giúp mình.",
    expectedTools: ["getScheduleOverview"],
  },

  // =========================================================================
  // CATEGORY B: Backward Planning & Deterministic Compatibility (5 cases)
  // =========================================================================
  {
    id: "plan-01-friday-this-week",
    category: "plan",
    title: "Nộp lab vào thứ 6 tuần này (2026-12-04)",
    persona: "student",
    userPrompt:
      "Hôm nay là Thứ 2 2026-11-30. Thứ 6 tuần này (2026-12-04) lúc 22:00 mình phải nộp bài Lab Mạng máy tính (tầm 4 tiếng). Rã đầu việc và lập kế hoạch.",
    expectedDeadlineDate: "2026-12-04",
    minSubtasks: 2,
    maxSubtasks: 6,
    minTotalMinutes: 150,
    maxTotalMinutes: 360,
  },
  {
    id: "plan-02-two-weeks-capstone",
    category: "plan",
    title: "Đồ án lớn 2 tuần nữa (2026-12-14)",
    persona: "student",
    userPrompt:
      "Hôm nay là 2026-11-30. Đúng 2 tuần nữa (2026-12-14) mình bảo vệ Đồ án Lập trình Web, cần thiết kế DB, code backend, UI và làm slide (tổng khoảng 10-12 tiếng).",
    expectedDeadlineDate: "2026-12-14",
    minSubtasks: 3,
    maxSubtasks: 10,
    minTotalMinutes: 360,
    maxTotalMinutes: 900,
  },
  {
    id: "plan-03-urgent-3days-exam",
    category: "plan",
    title: "Ôn thi gấp trong 3 ngày (2026-12-03)",
    persona: "student",
    userPrompt:
      "Hôm nay là 2026-11-30. Còn đúng 3 ngày nữa (2026-12-03) là thi giữa kỳ Toán rời rạc, chia gấp 3-4 buổi ôn công thức và giải đề.",
    expectedDeadlineDate: "2026-12-03",
    minSubtasks: 2,
    maxSubtasks: 6,
    minTotalMinutes: 120,
    maxTotalMinutes: 480,
  },
  {
    id: "plan-04-educator-lecture-prep",
    category: "plan",
    title: "Persona Educator soạn bài giảng & đề thi (2026-12-07)",
    persona: "educator",
    userPrompt:
      "Hôm nay là 2026-11-30. Thứ 2 tuần sau (2026-12-07) cần hoàn thành bộ slide chương 5 và ngân hàng 30 câu hỏi trắc nghiệm môn Kỹ thuật phần mềm.",
    expectedDeadlineDate: "2026-12-07",
    minSubtasks: 2,
    maxSubtasks: 6,
    minTotalMinutes: 120,
    maxTotalMinutes: 540,
  },
  {
    id: "plan-05-team-sprint-release",
    category: "plan",
    title: "Persona Team chuẩn bị Sprint Release (2026-12-05)",
    persona: "team",
    userPrompt:
      "Hôm nay là 2026-11-30. Thứ 7 tuần này (2026-12-05) team chốt release v2.0, cần rà soát checklist QA, viết release notes và chuẩn bị demo.",
    expectedDeadlineDate: "2026-12-05",
    minSubtasks: 2,
    maxSubtasks: 6,
    minTotalMinutes: 120,
    maxTotalMinutes: 480,
  },

  // =========================================================================
  // CATEGORY C: Subject Vault & Poster Vision Analysis (5 cases)
  // =========================================================================
  {
    id: "vault-01-demorgan-board",
    category: "vault",
    title: "Ảnh bảng công thức De Morgan mờ → board_note, KHÔNG tự xếp deadline",
    fixtureId: "vault_demorgan_board",
    userNote: "Lưu ảnh bảng công thức Toán rời rạc hôm nay",
    expectedCategory: "board_note",
    expectedShouldAutoSchedule: false,
  },
  {
    id: "vault-02-bonus-point",
    category: "vault",
    title: "Ảnh minh chứng điểm cộng +1 → bonus_point, scoreValue='+1', KHÔNG xếp lịch",
    fixtureId: "vault_bonus_point",
    userNote: "Chụp bằng chứng điểm cộng lên bảng môn Cấu trúc dữ liệu",
    expectedCategory: "bonus_point",
    expectedShouldAutoSchedule: false,
    expectedScoreSubstring: "1",
  },
  {
    id: "vault-03-zalo-homework",
    category: "vault",
    title: "Ảnh thông báo Zalo bài tập hạn 04/12/2026 → homework + autoSchedule=true",
    fixtureId: "vault_zalo_homework",
    userNote: "Thầy mới giao bài tập trên Zalo, xếp lịch làm giúp mình",
    expectedCategory: "homework",
    expectedShouldAutoSchedule: true,
    expectedDeadlineDate: "2026-12-04",
  },
  {
    id: "vault-04-drl-poster",
    category: "vault",
    title: "Poster sự kiện Workshop +5 ĐRL → resource (ghi nhận thông tin ĐRL)",
    fixtureId: "vault_drl_poster",
    userNote: "Lưu poster hội thảo cộng điểm rèn luyện khoa CNTT",
    expectedCategory: "resource",
    expectedShouldAutoSchedule: false,
  },
  {
    id: "vault-05-midterm-score",
    category: "vault",
    title: "Ảnh bài kiểm tra giữa kỳ 8.5/10 → exam_score, KHÔNG xếp lịch",
    fixtureId: "vault_midterm_score",
    userNote: "Lưu kết quả thi giữa kỳ Mạng máy tính",
    expectedCategory: "exam_score",
    expectedShouldAutoSchedule: false,
    expectedScoreSubstring: "8.5",
  },

  // =========================================================================
  // CATEGORY D: Timetable OCR Vision (5 cases)
  // =========================================================================
  {
    id: "ocr-01-lhu-clean",
    category: "ocr",
    title: "Ảnh TKB LHU ghi giờ trực tiếp (3 môn T2/T4/T6)",
    fixtureId: "ocr_lhu_clean",
    expectedBlockCount: 3,
    expectedBlocks: [
      { dayOfWeek: 1, startTime: "07:30", endTime: "10:45", titleKeywords: ["toan"] },
      { dayOfWeek: 3, startTime: "13:00", endTime: "16:15", titleKeywords: ["co so", "du lieu"] },
      { dayOfWeek: 5, startTime: "07:30", endTime: "10:45", titleKeywords: ["mang"] },
    ],
  },
  {
    id: "ocr-02-lhu-periods",
    category: "ocr",
    title: "Ảnh TKB ghi theo Tiết 1-4 (07:00-10:30) và Tiết 6-9 (13:00-16:30)",
    fixtureId: "ocr_lhu_periods",
    expectedBlockCount: 2,
    expectedBlocks: [
      { dayOfWeek: 2, startTime: "07:00", endTime: "10:30", titleKeywords: ["cau truc", "du lieu"] },
      { dayOfWeek: 4, startTime: "13:00", endTime: "16:30", titleKeywords: ["web", "lap trinh"] },
    ],
  },
  {
    id: "ocr-03-blurred-tilted",
    category: "ocr",
    title: "Ảnh TKB mờ & xoay nghiêng 3.2° (T2 + T7)",
    fixtureId: "ocr_blurred_tilted",
    expectedBlockCount: 2,
    expectedBlocks: [
      { dayOfWeek: 1, startTime: "07:00", endTime: "10:30", titleKeywords: ["he dieu hanh"] },
      { dayOfWeek: 6, startTime: "13:00", endTime: "16:30", titleKeywords: ["do an"] },
    ],
  },
  {
    id: "ocr-04-evening-and-sunday",
    category: "ocr",
    title: "Ảnh TKB ca tối Tiết 11-13 (18:00-20:30) và Chủ Nhật (dayOfWeek=0)",
    fixtureId: "ocr_evening_classes",
    expectedBlockCount: 2,
    expectedBlocks: [
      { dayOfWeek: 3, startTime: "18:00", endTime: "20:30", titleKeywords: ["toeic", "tieng anh"] },
      { dayOfWeek: 0, startTime: "08:00", endTime: "11:00", titleKeywords: ["cloud", "aws"] },
    ],
  },
  {
    id: "ocr-05-non-timetable",
    category: "ocr",
    title: "Ảnh hóa đơn cà phê KHÔNG phải TKB → trả blocks: [] (chống ảo giác)",
    fixtureId: "ocr_non_timetable",
    expectedBlockCount: 0,
    expectedBlocks: [],
  },
];
