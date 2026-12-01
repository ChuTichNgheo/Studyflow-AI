import { BRAND_CONFIG } from "@/config/brand";
import {
  DEFAULT_LHU_GRADUATION_MILESTONES,
  type GraduationMilestoneInput,
} from "@/lib/graduation/readiness";

export const PERSONA_IDS = ["student", "educator", "pro", "team"] as const;
export type PersonaId = (typeof PERSONA_IDS)[number];

export const PERSONA_TAB_ORDER = [
  "calendar",
  "subjects",
  "activities",
  "roadmap",
] as const;
export type PersonaTabKey = (typeof PERSONA_TAB_ORDER)[number];

export type PersonaIconKey =
  | "graduation"
  | "book"
  | "briefcase"
  | "users"
  | "calendar"
  | "folder"
  | "trophy"
  | "compass"
  | "layers"
  | "presentation"
  | "target"
  | "award";

export interface PersonaTabConfig {
  key: PersonaTabKey;
  label: string;
  mobileLabel: string;
  subtitle: string;
  icon: PersonaIconKey;
  activeClass: string;
}

export interface PersonaModuleFlags {
  /** Hiện bảng tổng hợp GPA 4.0 & tín chỉ tốt nghiệp 4 năm */
  showGpaTracker: boolean;
  /** Hiện thẻ Điểm Rèn Luyện (ĐRL) 0–100 */
  showDrlScore: boolean;
  /** Hiện chip & mốc Điểm Phục vụ Cộng đồng (PVCĐ / CTXH) */
  showPvcdProgress: boolean;
  /** Hiện bộ lọc theo Học kỳ (8 kỳ) */
  showSemesterFilter: boolean;
  /** Hiện tính năng tạo AI Cram Sheet / Đề cương ôn thi */
  showCramSheet: boolean;
  /** Hiện nút quét ảnh TKB cố định & đồng bộ từ TKB */
  showTimetableOcr: boolean;
  /** Sẵn sàng xuất Public CV / Hồ sơ Verified Proof (Phiên 8) */
  showPublicCv: boolean;
}

export type DefaultMilestoneSeed = Omit<
  GraduationMilestoneInput,
  "id" | "updatedAt"
>;

export interface PersonaDefinition {
  id: PersonaId;
  name: string;
  shortName: string;
  badgeText: string;
  tagline: string;
  description: string;
  icon: PersonaIconKey;
  accentColor: string;
  badgeClass: string;
  ringClass: string;
  defaultWorkspaceName: string;
  defaultWorkspaceSlug: string;
  tabs: Record<PersonaTabKey, PersonaTabConfig>;
  header: {
    rescheduleLabel: string;
    rescheduleTitle: string;
    timetableLabel: string;
    timetableTitle: string;
    zeroConflictLabel: string;
  };
  chat: {
    assistantRoleTitle: string;
    welcomeHeadline: string;
    welcomeSubtext: string;
    inputPlaceholder: string;
    attachImageTooltip: string;
    quickPrompts: readonly string[];
    aiSystemPersonaBlock: string;
    scheduleUpdatedToast: string;
    vaultUpdatedToast: string;
  };
  subjects: {
    sectionTitle: string;
    sectionSubtitle: string;
    entitySingular: string;
    addButtonLabel: string;
    emptyTitle: string;
    emptyDescription: string;
    searchPlaceholder: string;
    lecturerFieldLabel: string;
    lecturerPlaceholder: string;
    roomFieldLabel: string;
    roomPlaceholder: string;
    creditsFieldLabel: string;
    syncButtonLabel: string;
    cramButtonLabel: string;
  };
  activities: {
    sectionTitle: string;
    sectionSubtitle: string;
    addButtonLabel: string;
    defaultVaultName: string;
    defaultVaultNotes: string;
    pointsFieldLabel: string;
    defaultPointsValue: string;
    upcomingSectionTitle: string;
    emptyProofText: string;
    savedToast: string;
  };
  roadmap: {
    sectionTitle: string;
    sectionSubtitle: string;
    portfolioButtonLabel: string;
    summaryHeading: string;
    milestonesHeading: string;
  };
  modules: PersonaModuleFlags;
  defaultMilestones: readonly DefaultMilestoneSeed[];
}

const EDUCATOR_DEFAULT_MILESTONES: readonly DefaultMilestoneSeed[] = [
  {
    key: "teaching_hours",
    title: "Định mức Giờ giảng & Hướng dẫn khóa luận",
    category: "mandatory_course",
    status: "in_progress",
    currentValue: 0,
    targetValue: 270,
    unit: "giờ chuẩn",
    targetYear: 1,
    deadlineDate: null,
    notes: "Theo dõi số giờ giảng dạy lý thuyết, thực hành và hướng dẫn sinh viên trong năm học.",
  },
  {
    key: "research_papers",
    title: "Công bố Khoa học & Bài báo Hội thảo",
    category: "certificate",
    status: "not_started",
    currentValue: 0,
    targetValue: 2,
    unit: "bài báo",
    targetYear: 1,
    deadlineDate: null,
    notes: "Bài báo tạp chí chuyên ngành, hội thảo quốc gia/quốc tế hoặc sáng kiến giảng dạy.",
  },
  {
    key: "research_projects",
    title: "Đề tài NCKH cấp Trường / Bộ",
    category: "career",
    status: "not_started",
    currentValue: 0,
    targetValue: 1,
    unit: "đề tài",
    targetYear: 2,
    deadlineDate: null,
    notes: "Chủ nhiệm hoặc thành viên chính đề tài nghiên cứu khoa học / biên soạn giáo trình.",
  },
  {
    key: "academic_service",
    title: "Hội đồng chuyên môn & Cố vấn học tập",
    category: "community",
    status: "in_progress",
    currentValue: 0,
    targetValue: 10,
    unit: "hoạt động",
    targetYear: 1,
    deadlineDate: null,
    notes: "Chấm phản biện, hướng dẫn CLB học thuật, tổ chức seminar và kết nối doanh nghiệp.",
  },
];

const PRO_DEFAULT_MILESTONES: readonly DefaultMilestoneSeed[] = [
  {
    key: "flagship_projects",
    title: "Dự án Nổi bật cho Portfolio (Case Studies)",
    category: "career",
    status: "in_progress",
    currentValue: 0,
    targetValue: 3,
    unit: "dự án",
    targetYear: 1,
    deadlineDate: null,
    notes: "Hoàn thiện và lưu ảnh minh chứng kết quả cho 3 dự án/sản phẩm tiêu biểu nhất.",
  },
  {
    key: "pro_certifications",
    title: "Chứng chỉ Chuyên môn & Kỹ năng cốt lõi",
    category: "certificate",
    status: "not_started",
    currentValue: 0,
    targetValue: 2,
    unit: "chứng chỉ",
    targetYear: 1,
    deadlineDate: null,
    notes: "VD: AWS, PMP, IELTS, Google Cloud, CFA hoặc chứng chỉ chuyên ngành mục tiêu.",
  },
  {
    key: "networking_events",
    title: "Hội thảo Ngành, Mentoring & Networking",
    category: "community",
    status: "in_progress",
    currentValue: 0,
    targetValue: 12,
    unit: "sự kiện",
    targetYear: 1,
    deadlineDate: null,
    notes: "Tham dự sự kiện chuyên môn, chia sẻ cộng đồng và mở rộng mạng lưới đối tác/khách hàng.",
  },
  {
    key: "career_review",
    title: "Mục tiêu Thăng tiến / Doanh thu Năm",
    category: "mandatory_course",
    status: "not_started",
    currentValue: 0,
    targetValue: 100,
    unit: "% mục tiêu",
    targetYear: 1,
    deadlineDate: null,
    notes: "Tổng kết KPI/OKR cá nhân, đánh giá định kỳ và chuẩn bị hồ sơ năng lực.",
  },
];

const TEAM_DEFAULT_MILESTONES: readonly DefaultMilestoneSeed[] = [
  {
    key: "quarterly_okrs",
    title: "Hoàn thành OKR Quý của Nhóm",
    category: "career",
    status: "in_progress",
    currentValue: 0,
    targetValue: 100,
    unit: "% OKR",
    targetYear: 1,
    deadlineDate: null,
    notes: "Theo dõi tiến độ các Key Results trọng yếu đã cam kết trong quý hiện tại.",
  },
  {
    key: "sprint_delivery",
    title: "Nhịp giao hàng Sprint đúng hạn",
    category: "mandatory_course",
    status: "in_progress",
    currentValue: 0,
    targetValue: 12,
    unit: "sprint",
    targetYear: 1,
    deadlineDate: null,
    notes: "Đảm bảo tỷ lệ hoàn thành Sprint Commitment và bảo vệ khung giờ Deep Work cho cả nhóm.",
  },
  {
    key: "team_training",
    title: "Đào tạo nội bộ & Tech/Knowledge Sharing",
    category: "community",
    status: "not_started",
    currentValue: 0,
    targetValue: 8,
    unit: "buổi chia sẻ",
    targetYear: 1,
    deadlineDate: null,
    notes: "Lưu trữ tài liệu workshop nội bộ, onboarding thành viên mới và bài học rút ra.",
  },
  {
    key: "team_certifications",
    title: "Chuẩn hóa Năng lực & Quy trình Nhóm",
    category: "certificate",
    status: "not_started",
    currentValue: 0,
    targetValue: 4,
    unit: "cột mốc",
    targetYear: 1,
    deadlineDate: null,
    notes: "Tài liệu hóa playbook, checklist chất lượng và chứng nhận năng lực đội ngũ.",
  },
];

export const PERSONA_REGISTRY: Record<PersonaId, PersonaDefinition> = {
  student: {
    id: "student",
    name: "Sinh viên",
    shortName: "Sinh viên",
    badgeText: "Student",
    tagline: "Lịch học 0% trùng · GPA 4.0 · ĐRL & Chuẩn đầu ra 4 năm",
    description:
      "Tối ưu cho sinh viên đại học: quét ảnh TKB, rã đồ án & ôn thi tự động, theo dõi điểm cộng, GPA 4.0, ĐRL và lộ trình ra trường.",
    icon: "graduation",
    accentColor: "#0f766e",
    badgeClass:
      "bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800/70",
    ringClass: "ring-teal-600 border-teal-600 bg-teal-50/50 dark:bg-teal-950/30",
    defaultWorkspaceName: "Không gian học tập",
    defaultWorkspaceSlug: "hoc-tap",
    tabs: {
      calendar: {
        key: "calendar",
        label: "Lịch học",
        mobileLabel: "Lịch",
        subtitle: "Lịch học & khung giờ tự học 0% trùng",
        icon: "calendar",
        activeClass: "text-teal-700 dark:text-teal-300",
      },
      subjects: {
        key: "subjects",
        label: "Môn học",
        mobileLabel: "Môn",
        subtitle: "Kho môn học, ảnh bảng, điểm cộng & GPA 4.0",
        icon: "book",
        activeClass: "text-sky-700 dark:text-sky-300",
      },
      activities: {
        key: "activities",
        label: "Hoạt động",
        mobileLabel: "ĐRL",
        subtitle: "Điểm Rèn Luyện, sự kiện trường & minh chứng",
        icon: "trophy",
        activeClass: "text-amber-700 dark:text-amber-300",
      },
      roadmap: {
        key: "roadmap",
        label: "Lộ trình",
        mobileLabel: "4N",
        subtitle: "Chuẩn đầu ra 4 năm, PVCĐ & Hồ sơ SV",
        icon: "graduation",
        activeClass: "text-emerald-700 dark:text-emerald-300",
      },
    },
    header: {
      rescheduleLabel: "Điều phối lại",
      rescheduleTitle: "Điều phối lại lịch trình tự động vào các khung giờ trống (0% trùng)",
      timetableLabel: "Ảnh TKB",
      timetableTitle: "Quét ảnh Thời khóa biểu bằng AI Vision",
      zeroConflictLabel: "0% trùng",
    },
    chat: {
      assistantRoleTitle: "Trợ lý Điều phối Học tập AI",
      welcomeHeadline: `Chào bạn! Mình là ${BRAND_CONFIG.appName}`,
      welcomeSubtext:
        "Nói mục tiêu ôn thi/đồ án, gửi ảnh bảng/điểm cộng/poster sự kiện — mình tự rã việc và xếp vào giờ trống 0% trùng TKB.",
      inputPlaceholder:
        "Nhập mục tiêu học, báo bận đột xuất, hoặc dán ảnh bảng/đề bài/poster...",
      attachImageTooltip:
        "Đính kèm ảnh điểm cộng / bài trên bảng để AI tự lưu vào đúng môn",
      quickPrompts: [
        "2 tuần nữa mình thuyết trình đồ án Nhập môn ngành, lập lịch giúp mình",
        "Lấy ảnh điểm cộng môn Toán rời rạc cho thầy xem",
        "Tối nay từ 19:00 đến 22:00 mình bận đi họp nhóm",
        "Tuần này mình có những phiên học nào sắp tới?",
      ],
      aiSystemPersonaBlock: `Bạn là **${BRAND_CONFIG.appName}** — Trợ lý Điều phối Học tập thông minh dành cho sinh viên ${BRAND_CONFIG.defaultInstitution}. Bạn hỗ trợ sinh viên lập kế hoạch ôn thi/đồ án, bảo vệ giờ ngủ và lịch học cố định, quản lý kho môn học (ảnh bảng, điểm cộng, đề cương ôn thi), theo dõi GPA 4.0, Điểm Rèn Luyện (ĐRL) và chuẩn đầu ra tốt nghiệp 4 năm (PVCĐ, TOEIC/IELTS, MOS, Thực tập, Đồ án).`,
      scheduleUpdatedToast: "Lịch học đã tự động cập nhật (0% trùng lịch)!",
      vaultUpdatedToast: "Đã lưu vào Kho Môn học!",
    },
    subjects: {
      sectionTitle: "Kho Môn học & Bảng điểm 4 năm",
      sectionSubtitle:
        "Lưu ảnh chụp bảng, điểm cộng, đề bài tập theo từng học kỳ và tự động tính GPA hệ 4.0",
      entitySingular: "Môn học",
      addButtonLabel: "Thêm môn học",
      emptyTitle: "Chưa có môn học nào trong kho",
      emptyDescription:
        "Quét ảnh Thời khóa biểu, đồng bộ từ TKB hoặc bấm Thêm môn học để bắt đầu lưu ghi chú & tính GPA.",
      searchPlaceholder: "Tìm nhanh điểm cộng, ảnh công thức, ghi chú xuyên môn...",
      lecturerFieldLabel: "Giảng viên",
      lecturerPlaceholder: "VD: TS. Nguyễn Văn A",
      roomFieldLabel: "Phòng học",
      roomPlaceholder: "VD: C302",
      creditsFieldLabel: "Số tín chỉ",
      syncButtonLabel: "Đồng bộ từ TKB",
      cramButtonLabel: "Đề cương ôn thi AI",
    },
    activities: {
      sectionTitle: "Hoạt động & Điểm Rèn Luyện",
      sectionSubtitle:
        "Theo dõi điểm rèn luyện, ảnh minh chứng check-in sự kiện trường, CLB và tích lũy PVCĐ",
      addButtonLabel: "Thêm minh chứng ĐRL",
      defaultVaultName: "Hoạt động & Điểm rèn luyện",
      defaultVaultNotes:
        "Kho lưu trữ minh chứng hoạt động ngoại khóa, hội thảo, CLB và Điểm Rèn Luyện suốt 4 năm đại học.",
      pointsFieldLabel: "Điểm cộng / Ghi nhận",
      defaultPointsValue: "+5 ĐRL",
      upcomingSectionTitle: "Sự kiện sắp diễn ra trên lịch",
      emptyProofText:
        "Chưa có minh chứng hoạt động nào. Chụp ảnh check-in hoặc gửi poster sự kiện vào Chat AI để tự động lưu!",
      savedToast: "Đã lưu hoạt động & cập nhật Điểm Rèn Luyện!",
    },
    roadmap: {
      sectionTitle: "Lộ trình 4 năm & Chuẩn đầu ra Tốt nghiệp",
      sectionSubtitle:
        "Theo dõi trọn bộ điều kiện ra trường đúng hạn: Tín chỉ, GPA, ĐRL, Điểm Phục vụ Cộng đồng, Ngoại ngữ, Tin học, GDQP/GDTC, Thực tập & Đồ án TN",
      portfolioButtonLabel: "Xuất Hồ sơ & CV PDF",
      summaryHeading: "Mức độ Sẵn sàng Tốt nghiệp",
      milestonesHeading: "Danh sách Chuẩn đầu ra Bắt buộc",
    },
    modules: {
      showGpaTracker: true,
      showDrlScore: true,
      showPvcdProgress: true,
      showSemesterFilter: true,
      showCramSheet: true,
      showTimetableOcr: true,
      showPublicCv: true,
    },
    defaultMilestones: DEFAULT_LHU_GRADUATION_MILESTONES,
  },

  educator: {
    id: "educator",
    name: "Giảng viên / Mentor",
    shortName: "Giảng viên",
    badgeText: "Educator",
    tagline: "Lịch giảng · Lớp & Học phần · Hội thảo NCKH · Hồ sơ Học thuật",
    description:
      "Dành cho giảng viên, trợ giảng và mentor: quản lý lịch đứng lớp 0% trùng, kho học liệu từng lớp, hội thảo NCKH và định mức học thuật.",
    icon: "presentation",
    accentColor: "#15803d",
    badgeClass:
      "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70",
    ringClass:
      "ring-emerald-600 border-emerald-600 bg-emerald-50/50 dark:bg-emerald-950/30",
    defaultWorkspaceName: "Không gian Giảng dạy",
    defaultWorkspaceSlug: "giang-day",
    tabs: {
      calendar: {
        key: "calendar",
        label: "Lịch giảng",
        mobileLabel: "Lịch",
        subtitle: "Lịch đứng lớp, giờ chấm bài & nghiên cứu 0% trùng",
        icon: "calendar",
        activeClass: "text-emerald-700 dark:text-emerald-300",
      },
      subjects: {
        key: "subjects",
        label: "Lớp & Học phần",
        mobileLabel: "Lớp",
        subtitle: "Kho học liệu, giáo án & ghi chú từng lớp học phần",
        icon: "book",
        activeClass: "text-teal-700 dark:text-teal-300",
      },
      activities: {
        key: "activities",
        label: "Hội thảo & NCKH",
        mobileLabel: "NCKH",
        subtitle: "Hội thảo khoa học, hội đồng chấm & minh chứng nghiên cứu",
        icon: "award",
        activeClass: "text-amber-700 dark:text-amber-300",
      },
      roadmap: {
        key: "roadmap",
        label: "Hồ sơ Học thuật",
        mobileLabel: "Học thuật",
        subtitle: "Định mức giờ giảng, công bố khoa học & CV học thuật",
        icon: "compass",
        activeClass: "text-sky-700 dark:text-sky-300",
      },
    },
    header: {
      rescheduleLabel: "Điều phối lại",
      rescheduleTitle: "Sắp xếp lại lịch giảng và công việc vào các khung giờ trống",
      timetableLabel: "Ảnh Lịch giảng",
      timetableTitle: "Quét ảnh Lịch giảng dạy bằng Gemini Vision",
      zeroConflictLabel: "0% trùng",
    },
    chat: {
      assistantRoleTitle: "Trợ lý Giảng dạy & Nghiên cứu AI",
      welcomeHeadline: `Xin chào Giảng viên — ${BRAND_CONFIG.appName}`,
      welcomeSubtext:
        "Giao kế hoạch soạn giáo án, chấm bài hoặc chuẩn bị hội thảo NCKH — hệ thống tự xếp vào khung giờ trống quanh lịch giảng.",
      inputPlaceholder:
        "Nhập kế hoạch soạn bài, họp hội đồng, hoặc tải ảnh lịch giảng/tài liệu...",
      attachImageTooltip:
        "Đính kèm ảnh học liệu / biên bản để AI tự lưu vào đúng lớp học phần",
      quickPrompts: [
        "Tuần sau mình cần hoàn thành bài giảng và đề thi môn Cấu trúc dữ liệu, xếp lịch giúp mình",
        "Chiều thứ 5 từ 14:00 đến 17:00 mình bận họp hội đồng khoa",
        "Tổng hợp dàn ý ôn tập từ tài liệu lớp hiện có",
        "Tuần này mình có những khung giờ trống nào để nghiên cứu?",
      ],
      aiSystemPersonaBlock: `Bạn là **${BRAND_CONFIG.appName}** — Trợ lý Điều phối Giảng dạy & Nghiên cứu Khoa học dành cho Giảng viên / Mentor. Bạn hỗ trợ sắp xếp lịch soạn giáo án, chấm bài, hướng dẫn khóa luận, họp hội đồng và viết bài báo khoa học vào các khung giờ trống (0% trùng lịch đứng lớp), quản lý kho học liệu theo Lớp & Học phần, và theo dõi hồ sơ học thuật.`,
      scheduleUpdatedToast: "Lịch giảng & nghiên cứu đã cập nhật (0% trùng)!",
      vaultUpdatedToast: "Đã lưu học liệu vào kho Lớp & Học phần!",
    },
    subjects: {
      sectionTitle: "Kho Lớp & Học phần Giảng dạy",
      sectionSubtitle:
        "Lưu giáo án, slide, đề kiểm tra, ghi chú sinh viên theo từng học kỳ và lớp học phần",
      entitySingular: "Lớp / Học phần",
      addButtonLabel: "Thêm lớp / học phần",
      emptyTitle: "Chưa có lớp hoặc học phần nào",
      emptyDescription:
        "Quét ảnh lịch giảng hoặc thêm lớp học phần mới để lưu học liệu và đề cương.",
      searchPlaceholder: "Tìm nhanh giáo án, đề kiểm tra, ghi chú theo lớp...",
      lecturerFieldLabel: "Khoa / Trợ giảng",
      lecturerPlaceholder: "VD: Khoa CNTT / TG. Trần B",
      roomFieldLabel: "Phòng / Link lớp",
      roomPlaceholder: "VD: P.C302 hoặc Meet",
      creditsFieldLabel: "Số tín chỉ / Tiết",
      syncButtonLabel: "Đồng bộ từ Lịch giảng",
      cramButtonLabel: "Tổng hợp Đề cương AI",
    },
    activities: {
      sectionTitle: "Hội thảo, NCKH & Công tác Chuyên môn",
      sectionSubtitle:
        "Lưu ảnh giấy chứng nhận hội thảo, quyết định hội đồng, hoạt động cố vấn và sự kiện sắp tới",
      addButtonLabel: "Thêm minh chứng NCKH",
      defaultVaultName: "Hoạt động & Điểm rèn luyện",
      defaultVaultNotes:
        "Kho lưu trữ minh chứng hội thảo khoa học, phản biện, cố vấn và hoạt động chuyên môn.",
      pointsFieldLabel: "Giờ chuẩn / Quy đổi",
      defaultPointsValue: "+15 giờ NCKH",
      upcomingSectionTitle: "Hội thảo & Lịch họp sắp tới",
      emptyProofText:
        "Chưa có minh chứng hội thảo/NCKH nào. Bấm nút Thêm minh chứng để lưu giấy chứng nhận hoặc ảnh sự kiện.",
      savedToast: "Đã lưu minh chứng Hội thảo & NCKH!",
    },
    roadmap: {
      sectionTitle: "Hồ sơ Học thuật & Định mức Năm học",
      sectionSubtitle:
        "Theo dõi giờ giảng chuẩn, bài báo khoa học, đề tài NCKH, công tác hội đồng và xuất CV học thuật",
      portfolioButtonLabel: "Xuất CV Học thuật PDF",
      summaryHeading: "Tiến độ Định mức Học thuật",
      milestonesHeading: "Các Cột mốc Học thuật",
    },
    modules: {
      showGpaTracker: false,
      showDrlScore: false,
      showPvcdProgress: false,
      showSemesterFilter: true,
      showCramSheet: true,
      showTimetableOcr: true,
      showPublicCv: true,
    },
    defaultMilestones: EDUCATOR_DEFAULT_MILESTONES,
  },

  pro: {
    id: "pro",
    name: "Người đi làm / Pro",
    shortName: "Cá nhân Pro",
    badgeText: "Pro",
    tagline: "Lịch làm việc · Dự án & Khách hàng · Networking · Portfolio",
    description:
      "Dành cho chuyên gia, freelancer và người đi làm: bảo vệ Deep Work 0% trùng họp, quản lý dự án/khách hàng và xây dựng Portfolio sự nghiệp.",
    icon: "briefcase",
    accentColor: "#18181b",
    badgeClass:
      "bg-zinc-100 text-zinc-800 border-zinc-300 dark:bg-zinc-800/80 dark:text-zinc-200 dark:border-zinc-700",
    ringClass: "ring-zinc-800 border-zinc-800 bg-zinc-100/60 dark:ring-zinc-300 dark:border-zinc-300 dark:bg-zinc-800/40",
    defaultWorkspaceName: "Không gian Công việc",
    defaultWorkspaceSlug: "cong-viec",
    tabs: {
      calendar: {
        key: "calendar",
        label: "Lịch làm việc",
        mobileLabel: "Lịch",
        subtitle: "Lịch Deep Work & bàn giao dự án 0% trùng họp",
        icon: "calendar",
        activeClass: "text-zinc-900 dark:text-zinc-50",
      },
      subjects: {
        key: "subjects",
        label: "Dự án & Khách hàng",
        mobileLabel: "Dự án",
        subtitle: "Kho tài liệu, brief, kết quả bàn giao theo từng dự án",
        icon: "folder",
        activeClass: "text-teal-700 dark:text-teal-300",
      },
      activities: {
        key: "activities",
        label: "Sự kiện & Networking",
        mobileLabel: "Sự kiện",
        subtitle: "Hội thảo ngành, gặp gỡ đối tác & minh chứng cộng đồng",
        icon: "trophy",
        activeClass: "text-amber-700 dark:text-amber-300",
      },
      roadmap: {
        key: "roadmap",
        label: "Sự nghiệp & Portfolio",
        mobileLabel: "Portfolio",
        subtitle: "Mục tiêu thăng tiến, chứng chỉ chuyên môn & Hồ sơ năng lực",
        icon: "briefcase",
        activeClass: "text-emerald-700 dark:text-emerald-300",
      },
    },
    header: {
      rescheduleLabel: "Điều phối lại",
      rescheduleTitle: "Tự động phân bổ lại các khối Deep Work khi phát sinh lịch đột xuất",
      timetableLabel: "Ảnh Lịch cố định",
      timetableTitle: "Quét ảnh lịch làm việc cố định bằng Gemini Vision",
      zeroConflictLabel: "0% trùng họp",
    },
    chat: {
      assistantRoleTitle: "Trợ lý Hiệu suất & Công việc AI",
      welcomeHeadline: `Sẵn sàng bứt tốc cùng ${BRAND_CONFIG.appName}`,
      welcomeSubtext:
        "Nói deadline dự án hoặc cuộc họp phát sinh — hệ thống tự rã đầu việc và xếp vào khung Deep Work trống, không đè lịch họp.",
      inputPlaceholder:
        "Nhập deadline dự án, báo lịch họp đột xuất, hoặc tải ảnh brief/tài liệu...",
      attachImageTooltip:
        "Đính kèm ảnh brief / tài liệu để AI tự lưu vào đúng dự án",
      quickPrompts: [
        "Thứ 6 tuần sau mình phải bàn giao proposal cho khách hàng, rã việc và xếp lịch giúp mình",
        "Chiều mai từ 14:00 đến 16:30 mình bận họp review với đối tác",
        "Thứ 7 có hội thảo công nghệ 8:30–11:30, mình đi có bị trễ deadline dự án không?",
        "Tuần này mình còn những khung Deep Work nào?",
      ],
      aiSystemPersonaBlock: `Bạn là **${BRAND_CONFIG.appName}** — Trợ lý Điều phối Công việc & Deep Work dành cho Người đi làm / Freelancer (Pro). Bạn dùng thuật toán tất định để rã deadline dự án khách hàng thành các phiên Deep Work 0% trùng lịch họp và giờ nghỉ, phân tích tác động What-If khi có sự kiện networking, lưu trữ tài liệu/kết quả theo từng Dự án & Khách hàng, và hỗ trợ xây dựng Portfolio sự nghiệp.`,
      scheduleUpdatedToast: "Lịch làm việc đã tự động cập nhật (0% trùng họp)!",
      vaultUpdatedToast: "Đã lưu tài liệu vào Kho Dự án!",
    },
    subjects: {
      sectionTitle: "Kho Dự án & Khách hàng",
      sectionSubtitle:
        "Tổ chức brief, ghi chú cuộc họp, ảnh kết quả bàn giao và tài liệu theo từng dự án",
      entitySingular: "Dự án",
      addButtonLabel: "Thêm dự án",
      emptyTitle: "Chưa có dự án nào được tạo",
      emptyDescription:
        "Thêm dự án hoặc khách hàng đầu tiên để lưu brief, ảnh sản phẩm và tài liệu bàn giao.",
      searchPlaceholder: "Tìm nhanh brief, ghi chú họp, tài liệu xuyên dự án...",
      lecturerFieldLabel: "Khách hàng / Stakeholder",
      lecturerPlaceholder: "VD: Công ty ABC / Anh Minh",
      roomFieldLabel: "Kênh làm việc / Repo",
      roomPlaceholder: "VD: Slack #proj-x / Notion",
      creditsFieldLabel: "Mức độ ưu tiên / Điểm effort",
      syncButtonLabel: "Đồng bộ từ Lịch cố định",
      cramButtonLabel: "Tóm tắt Brief AI",
    },
    activities: {
      sectionTitle: "Sự kiện Ngành & Networking",
      sectionSubtitle:
        "Ghi lại hội thảo, workshop, buổi mentoring và ảnh minh chứng hoạt động cộng đồng chuyên môn",
      addButtonLabel: "Thêm sự kiện / minh chứng",
      defaultVaultName: "Hoạt động & Điểm rèn luyện",
      defaultVaultNotes:
        "Kho lưu trữ sự kiện ngành, networking, mentoring và minh chứng hoạt động nghề nghiệp.",
      pointsFieldLabel: "Giá trị / Ghi nhận",
      defaultPointsValue: "Speaker / Attendee",
      upcomingSectionTitle: "Sự kiện & Cuộc hẹn sắp tới",
      emptyProofText:
        "Chưa có sự kiện nào được lưu. Thêm hội thảo hoặc gửi ảnh poster sự kiện vào Chat AI để kiểm tra What-If trước khi đi!",
      savedToast: "Đã lưu sự kiện & minh chứng Networking!",
    },
    roadmap: {
      sectionTitle: "Lộ trình Sự nghiệp & Portfolio",
      sectionSubtitle:
        "Theo dõi Case Study nổi bật, chứng chỉ chuyên môn, mục tiêu năm và xuất Hồ sơ Năng lực (Portfolio PDF)",
      portfolioButtonLabel: "Xuất Portfolio PDF",
      summaryHeading: "Tiến độ Mục tiêu Sự nghiệp",
      milestonesHeading: "Các Cột mốc Phát triển Nghề nghiệp",
    },
    modules: {
      showGpaTracker: false,
      showDrlScore: false,
      showPvcdProgress: false,
      showSemesterFilter: false,
      showCramSheet: false,
      showTimetableOcr: false,
      showPublicCv: true,
    },
    defaultMilestones: PRO_DEFAULT_MILESTONES,
  },

  team: {
    id: "team",
    name: "Đội nhóm / Startup",
    shortName: "Team",
    badgeText: "Team",
    tagline: "Lịch Team & Deep Work · Dự án / Sprint · Đào tạo · OKR / KPI",
    description:
      "Dành cho nhóm dự án, câu lạc bộ và startup nhỏ: điều phối Sprint, bảo vệ khung Deep Work chung, lưu tài liệu đào tạo và theo dõi OKR/KPI.",
    icon: "users",
    accentColor: "#0284c7",
    badgeClass:
      "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70",
    ringClass:
      "ring-sky-600 border-sky-600 bg-sky-50/50 dark:bg-sky-950/30",
    defaultWorkspaceName: "Không gian Đội nhóm",
    defaultWorkspaceSlug: "doi-nhom",
    tabs: {
      calendar: {
        key: "calendar",
        label: "Lịch Team & Deep Work",
        mobileLabel: "Lịch",
        subtitle: "Điều phối nhịp Sprint & khối Deep Work 0% trùng họp",
        icon: "calendar",
        activeClass: "text-sky-700 dark:text-sky-300",
      },
      subjects: {
        key: "subjects",
        label: "Dự án / Sprint",
        mobileLabel: "Sprint",
        subtitle: "Kho tài liệu, spec, ảnh whiteboard và kết quả từng Sprint",
        icon: "layers",
        activeClass: "text-teal-700 dark:text-teal-300",
      },
      activities: {
        key: "activities",
        label: "Đào tạo & Sự kiện",
        mobileLabel: "Sự kiện",
        subtitle: "Workshop nội bộ, demo day, teambuilding & ghi nhận đóng góp",
        icon: "trophy",
        activeClass: "text-amber-700 dark:text-amber-300",
      },
      roadmap: {
        key: "roadmap",
        label: "OKR / KPI & Năng lực",
        mobileLabel: "OKR",
        subtitle: "Theo dõi OKR quý, nhịp giao hàng Sprint & hồ sơ năng lực nhóm",
        icon: "target",
        activeClass: "text-emerald-700 dark:text-emerald-300",
      },
    },
    header: {
      rescheduleLabel: "Điều phối Sprint",
      rescheduleTitle: "Phân bổ lại lịch thực thi Sprint tự động vào khung trống (0% trùng)",
      timetableLabel: "Ảnh Lịch họp",
      timetableTitle: "Quét ảnh lịch họp định kỳ của nhóm bằng Gemini Vision",
      zeroConflictLabel: "0% trùng họp",
    },
    chat: {
      assistantRoleTitle: "Trợ lý Điều phối Team & Sprint AI",
      welcomeHeadline: `Điều phối nhịp Team cùng ${BRAND_CONFIG.appName}`,
      welcomeSubtext:
        "Nhập mục tiêu Sprint hoặc sự cố phát sinh — hệ thống tự chia nhỏ task, xếp lịch thực thi 0% trùng họp định kỳ và cảnh báo quá tải sớm.",
      inputPlaceholder:
        "Nhập mục tiêu Sprint, lịch họp đột xuất, hoặc tải ảnh whiteboard/spec...",
      attachImageTooltip:
        "Đính kèm ảnh whiteboard / spec để AI tự lưu vào đúng dự án / Sprint",
      quickPrompts: [
        "Còn 10 ngày nữa là Demo Sprint 4, chia việc và xếp lịch thực thi giúp nhóm",
        "Sáng thứ 4 từ 09:00 đến 11:00 cả nhóm họp Sprint Review",
        "Đánh giá xem thứ 6 tổ chức workshop 3 tiếng có làm trễ hạn release không?",
        "Xem tổng quan các phiên làm việc trọng tâm tuần này",
      ],
      aiSystemPersonaBlock: `Bạn là **${BRAND_CONFIG.appName}** — Trợ lý Điều phối Đội nhóm & Sprint (Team). Bạn giúp chia nhỏ mục tiêu Sprint/Release thành đầu việc rõ ràng, xếp khung Deep Work 0% trùng họp định kỳ, phát hiện quá tải nguồn lực sớm, quản lý kho tài liệu theo Dự án/Sprint, và theo dõi tiến độ OKR/KPI & đào tạo nội bộ.`,
      scheduleUpdatedToast: "Lịch Team & Sprint đã tự động cập nhật (0% trùng)!",
      vaultUpdatedToast: "Đã lưu tài liệu vào Kho Dự án / Sprint!",
    },
    subjects: {
      sectionTitle: "Kho Dự án & Sprint",
      sectionSubtitle:
        "Lưu tài liệu kỹ thuật, ảnh whiteboard, biên bản review và deliverables theo từng Sprint",
      entitySingular: "Dự án / Sprint",
      addButtonLabel: "Thêm dự án / Sprint",
      emptyTitle: "Chưa có Dự án / Sprint nào",
      emptyDescription:
        "Tạo Dự án hoặc Sprint đầu tiên để lưu spec, ảnh whiteboard và theo dõi tiến độ bàn giao.",
      searchPlaceholder: "Tìm nhanh spec, ảnh whiteboard, biên bản Sprint...",
      lecturerFieldLabel: "Lead / Phụ trách",
      lecturerPlaceholder: "VD: Tech Lead / PM",
      roomFieldLabel: "Squad / Kênh nhóm",
      roomPlaceholder: "VD: Core Squad / #sprint-4",
      creditsFieldLabel: "Story Points / Trọng số",
      syncButtonLabel: "Đồng bộ từ Lịch họp",
      cramButtonLabel: "Tổng hợp Release Notes AI",
    },
    activities: {
      sectionTitle: "Đào tạo Nội bộ & Sự kiện Nhóm",
      sectionSubtitle:
        "Ghi nhận các buổi Tech Sharing, Demo Day, Onboarding và lịch sự kiện sắp diễn ra",
      addButtonLabel: "Thêm hoạt động nhóm",
      defaultVaultName: "Hoạt động & Điểm rèn luyện",
      defaultVaultNotes:
        "Kho lưu trữ workshop đào tạo nội bộ, Demo Day và sự kiện của đội nhóm.",
      pointsFieldLabel: "Vai trò / Ghi nhận",
      defaultPointsValue: "Demo Day / Sharing",
      upcomingSectionTitle: "Sự kiện & Workshop sắp tới",
      emptyProofText:
        "Chưa có hoạt động đào tạo/sự kiện nào được lưu. Thêm buổi chia sẻ hoặc sự kiện của nhóm tại đây.",
      savedToast: "Đã lưu hoạt động Đào tạo & Sự kiện nhóm!",
    },
    roadmap: {
      sectionTitle: "OKR / KPI & Cột mốc Năng lực Nhóm",
      sectionSubtitle:
        "Theo dõi tiến độ OKR quý, tỷ lệ hoàn thành Sprint, đào tạo nội bộ và xuất báo cáo năng lực",
      portfolioButtonLabel: "Xuất Báo cáo Năng lực PDF",
      summaryHeading: "Mức độ Đạt OKR / KPI",
      milestonesHeading: "Danh sách Cột mốc OKR & Năng lực",
    },
    modules: {
      showGpaTracker: false,
      showDrlScore: false,
      showPvcdProgress: false,
      showSemesterFilter: false,
      showCramSheet: false,
      showTimetableOcr: false,
      showPublicCv: true,
    },
    defaultMilestones: TEAM_DEFAULT_MILESTONES,
  },
};

export function getPersonaConfig(persona?: string | null): PersonaDefinition {
  if (persona && persona in PERSONA_REGISTRY) {
    return PERSONA_REGISTRY[persona as PersonaId];
  }
  return PERSONA_REGISTRY.student;
}

export function listAllPersonas(): PersonaDefinition[] {
  return PERSONA_IDS.map((id) => PERSONA_REGISTRY[id]);
}

export const COMMON_TIMEZONES = [
  { value: "Asia/Ho_Chi_Minh", label: "Việt Nam (GMT+7 · Asia/Ho_Chi_Minh)" },
  { value: "Asia/Bangkok", label: "Thái Lan (GMT+7 · Asia/Bangkok)" },
  { value: "Asia/Singapore", label: "Singapore (GMT+8 · Asia/Singapore)" },
  { value: "Asia/Tokyo", label: "Nhật Bản (GMT+9 · Asia/Tokyo)" },
  { value: "Australia/Sydney", label: "Sydney (Australia/Sydney)" },
  { value: "Europe/London", label: "London (Europe/London)" },
  { value: "America/New_York", label: "New York (America/New_York)" },
  { value: "America/Los_Angeles", label: "Los Angeles (America/Los_Angeles)" },
  { value: "UTC", label: "UTC (Giờ phối hợp quốc tế)" },
] as const;

export function isValidIanaTimezone(tz: string): boolean {
  const trimmed = tz.trim();
  if (!trimmed || trimmed.length > 64) return false;
  try {
    Intl.DateTimeFormat("en-US", { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

/**
 * Chuyển tên Workspace (hỗ trợ tiếng Việt có dấu) thành slug hợp lệ `^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$`.
 */
export function slugifyWorkspaceName(
  input: string,
  fallback = "workspace"
): string {
  const normalized = input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");

  if (normalized.length >= 3) {
    return normalized;
  }

  const base = fallback
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "")
    .slice(0, 20);
  const safeBase = base.length >= 3 ? base : "workspace";
  return normalized ? `${normalized}-${safeBase}`.slice(0, 48) : safeBase;
}
