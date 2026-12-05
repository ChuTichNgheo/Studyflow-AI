/**
 * Bộ quy tắc chuẩn Đại học Lạc Hồng (LHU) — Single Source of Truth (Deterministic).
 * - Phiếu Đánh giá Kết quả Rèn luyện LHU (Thang 100 điểm — 3 Mục)
 * - Quy đổi điểm Hoạt động Kết nối & Phục vụ Cộng đồng (KN-PVCĐ) theo QĐ 226/QĐ-ĐHLH & TB 1742/TB-ĐHLH
 *   (thực tế: tham dự/ngồi nghe +10đ, hiến máu/khám sức khỏe/tình nguyện trực tiếp +20đ)
 * - Phân loại ĐRL 6 bậc & khung giờ tiết học chuẩn cho ME LHU Parser.
 */

export type LhuSection3OptionKey =
  | "none"
  | "class_officer"
  | "faculty_union"
  | "school_union_club"
  | "special_award";

export interface LhuSection3Option {
  key: LhuSection3OptionKey;
  shortLabel: string;
  label: string;
  defaultPoints: number;
}

export interface LhuDrlSelfAssessmentConfig {
  noLawViolation: boolean; // +20đ (vi phạm: 0đ)
  noSchoolViolation: boolean; // +20đ (vi phạm: 0đ)
  section3Option: LhuSection3OptionKey;
  section3Points: number; // 0..20
}

export const DEFAULT_LHU_DRL_SELF_ASSESSMENT: LhuDrlSelfAssessmentConfig = {
  noLawViolation: true,
  noSchoolViolation: true,
  section3Option: "none",
  section3Points: 0,
};

export const LHU_DRL_RUBRIC = {
  maxTotal: 100,
  section1: {
    title: "I. Chấp hành pháp luật của nhà nước, quy định nhà trường",
    maxScore: 40,
    noLawViolationPoints: 20,
    noSchoolViolationPoints: 20,
  },
  section2: {
    title: "II. Kết quả tham gia hoạt động KN-PVCĐ",
    baseMaxScore: 40,
    overflowBonusCap: 5,
    absoluteMaxScore: 45,
  },
  section3: {
    title:
      "III. Công tác Ban cán sự lớp, Đoàn thể, CLB hoặc thành tích đặc biệt (chọn 1/4)",
    maxScore: 20,
    options: [
      {
        key: "none",
        shortLabel: "Không tham gia Mục III (0đ)",
        label: "Không thuộc diện cộng điểm Mục III",
        defaultPoints: 0,
      },
      {
        key: "class_officer",
        shortLabel: "III.1 — Ban cán sự lớp / BCH Chi đoàn, Chi hội",
        label:
          "1. Lớp trưởng, lớp phó; Bí thư, Phó Bí thư; Chi hội trưởng/phó; Ủy viên BCH chi đoàn, chi hội hoàn thành tốt nhiệm vụ",
        defaultPoints: 20,
      },
      {
        key: "faculty_union",
        shortLabel: "III.2 — BCH Đoàn TN Khoa / Liên chi hội",
        label:
          "2. Bí thư/Phó Bí thư/UV BCH Đoàn TN khoa; Chi hội trưởng/phó/UV Liên chi hội (có quyết định công nhận)",
        defaultPoints: 20,
      },
      {
        key: "school_union_club",
        shortLabel: "III.3 — BCH Đoàn-Hội trường / Đội trưởng TN / CN CLB",
        label:
          "3. UV BCH Đoàn trường, Hội SV trường; Đội trưởng đội SVTN, Chủ nhiệm CLB hoàn thành tốt nhiệm vụ (có quyết định)",
        defaultPoints: 20,
      },
      {
        key: "special_award",
        shortLabel: "III.4 — Thành tích đặc biệt / Giấy khen, Bằng khen",
        label:
          "4. Đạt thành tích đặc biệt trong học tập và rèn luyện được nhà trường hoặc cấp trên tuyên dương, khen thưởng",
        defaultPoints: 20,
      },
    ] as readonly LhuSection3Option[],
  },
  ranks: [
    { min: 90, label: "Xuất sắc" as const },
    { min: 80, label: "Tốt" as const },
    { min: 65, label: "Khá" as const },
    { min: 50, label: "Trung bình" as const },
    { min: 35, label: "Yếu" as const },
    { min: 0, label: "Kém" as const },
  ],
} as const;

export type LhuDrlRank = (typeof LHU_DRL_RUBRIC.ranks)[number]["label"];

export type LhuPvcdActivityTier = "attendance_10" | "direct_action_20";

export interface LhuPvcdPreset {
  tier: LhuPvcdActivityTier;
  points: number;
  label: string;
  shortLabel: string;
  description: string;
  keywords: readonly string[];
}

/**
 * Định mức KN-PVCĐ thực tế tại Đại học Lạc Hồng (LHU):
 * - Hoạt động tham dự / ngồi nghe: +10 điểm KN-PVCĐ
 * - Hoạt động trực tiếp đóng góp / sức khỏe cộng đồng (hiến máu, khám sức khỏe...): +20 điểm KN-PVCĐ
 */
export const LHU_PVCD_PRESETS: readonly LhuPvcdPreset[] = [
  {
    tier: "attendance_10",
    points: 10,
    label: "Tham dự / Ngồi nghe (+10 KN-PVCĐ)",
    shortLabel: "Tham dự (+10đ)",
    description:
      "Hội thảo, tọa đàm, talkshow, chuyên đề, sinh hoạt CLB, ngày hội việc làm, lễ khai giảng/tốt nghiệp...",
    keywords: [
      "hoi thao",
      "toa dam",
      "talkshow",
      "workshop",
      "chuyen de",
      "tham du",
      "ngoi nghe",
      "sinh hoat",
      "ngay hoi",
      "clb",
      "cau lac bo",
      "seminar",
      "dien dan",
      "tuyen truyen",
      "le khai giang",
      "le tot nghiep",
      "giao luu",
    ],
  },
  {
    tier: "direct_action_20",
    points: 20,
    label: "Hiến máu / Khám sức khỏe / Tình nguyện (+20 KN-PVCĐ)",
    shortLabel: "Hiến máu / Khám SK (+20đ)",
    description:
      "Hiến máu nhân đạo, khám sức khỏe cộng đồng, tiếp sức mùa thi, mùa hè xanh, tình nguyện thực địa...",
    keywords: [
      "hien mau",
      "kham suc khoe",
      "kham benh",
      "suc khoe cong dong",
      "tiep suc mua thi",
      "mua he xanh",
      "xuan tinh nguyen",
      "tinh nguyen",
      "ve sinh moi truong",
      "trong cay",
      "tu van tuyen sinh",
      "ho tro nhap hoc",
      "ho tro le tot nghiep",
      "cuu tro",
      "thien nguyen",
      "xa hoi",
    ],
  },
];

function normalizeForMatch(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Suy luận mức điểm KN-PVCĐ mặc định theo tên/mô tả hoạt động LHU khi sinh viên không ghi rõ số điểm:
 * - Hiến máu, khám sức khỏe, tình nguyện trực tiếp -> +20đ
 * - Hội thảo, tọa đàm, tham dự ngồi nghe (hoặc hoạt động chung trong kho ĐRL) -> +10đ
 */
export function inferLhuPvcdPreset(
  text: string
): { tier: LhuPvcdActivityTier; points: number; label: string } {
  const norm = normalizeForMatch(text);
  const directPreset = LHU_PVCD_PRESETS[1];
  for (const kw of directPreset.keywords) {
    if (norm.includes(kw)) {
      return {
        tier: directPreset.tier,
        points: directPreset.points,
        label: directPreset.shortLabel,
      };
    }
  }
  const attendPreset = LHU_PVCD_PRESETS[0];
  return {
    tier: attendPreset.tier,
    points: attendPreset.points,
    label: attendPreset.shortLabel,
  };
}

/**
 * Khung giờ các tiết học tiêu chuẩn tại Đại học Lạc Hồng (dùng để quy đổi "Tiết 1-3" -> HH:mm).
 */
export const LHU_PERIOD_TIMES: Record<number, { start: string; end: string }> = {
  1: { start: "07:00", end: "07:50" },
  2: { start: "07:50", end: "08:40" },
  3: { start: "08:50", end: "09:40" },
  4: { start: "09:40", end: "10:30" },
  5: { start: "10:40", end: "11:30" },
  6: { start: "12:30", end: "13:20" },
  7: { start: "13:20", end: "14:10" },
  8: { start: "14:20", end: "15:10" },
  9: { start: "15:10", end: "16:00" },
  10: { start: "16:10", end: "17:00" },
  11: { start: "17:45", end: "18:30" },
  12: { start: "18:30", end: "19:15" },
  13: { start: "19:25", end: "20:10" },
  14: { start: "20:10", end: "20:55" },
  15: { start: "20:55", end: "21:40" },
};

export function periodRangeToTime(
  startPeriod: number,
  endPeriod: number
): { startTime: string; endTime: string } | null {
  const s = LHU_PERIOD_TIMES[startPeriod];
  const e = LHU_PERIOD_TIMES[endPeriod];
  if (!s || !e) return null;
  return { startTime: s.start, endTime: e.end };
}

export function sanitizeLhuSelfAssessmentConfig(
  raw: unknown
): LhuDrlSelfAssessmentConfig {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_LHU_DRL_SELF_ASSESSMENT };
  }
  const obj = raw as Record<string, unknown>;
  const validKeys = new Set<string>(
    LHU_DRL_RUBRIC.section3.options.map((o) => o.key)
  );
  const opt: LhuSection3OptionKey =
    typeof obj.section3Option === "string" && validKeys.has(obj.section3Option)
      ? (obj.section3Option as LhuSection3OptionKey)
      : "none";

  const rawPts =
    typeof obj.section3Points === "number" && Number.isFinite(obj.section3Points)
      ? obj.section3Points
      : opt === "none"
      ? 0
      : 20;

  return {
    noLawViolation:
      typeof obj.noLawViolation === "boolean" ? obj.noLawViolation : true,
    noSchoolViolation:
      typeof obj.noSchoolViolation === "boolean" ? obj.noSchoolViolation : true,
    section3Option: opt,
    section3Points:
      opt === "none" ? 0 : Math.max(0, Math.min(20, Math.round(rawPts))),
  };
}
