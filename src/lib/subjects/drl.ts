/**
 * Bộ tính Điểm Rèn Luyện (ĐRL) & Kiểm soát Minh chứng thuần TypeScript (Deterministic).
 * Chuẩn Phiếu Đánh giá Kết quả Rèn luyện chính thức Đại học Lạc Hồng (LHU — Thang 100đ):
 * - Mục I (0–40đ): Không vi phạm pháp luật (20đ) + Không vi phạm quy định nhà trường (20đ).
 * - Mục II (0–40đ, vượt 40đ thưởng tối đa +5đ = tối đa 45đ): Tổng điểm hoạt động KN-PVCĐ
 *   trong học kỳ (mặc định LHU: tham dự/ngồi nghe +10đ, hiến máu/khám sức khỏe/tình nguyện +20đ).
 * - Mục III (0–20đ, chọn 1/4): Ban cán sự lớp, Đoàn-Hội, CLB hoặc thành tích đặc biệt.
 * - Tổng học kỳ tối đa 100đ. Phân loại 6 bậc: Xuất sắc / Tốt / Khá / Trung bình / Yếu / Kém.
 */

import {
  DEFAULT_LHU_DRL_SELF_ASSESSMENT,
  LHU_DRL_RUBRIC,
  inferLhuPvcdPreset,
  type LhuDrlRank,
  type LhuDrlSelfAssessmentConfig,
  type LhuSection3OptionKey,
} from "@/config/lhu-rules";
import { getVNDateString } from "@/lib/scheduler/timezone";

export interface DrlItemInput {
  id: string;
  title: string;
  category: string;
  scoreValue?: string | null;
  aiSummary?: string | null;
  note?: string | null;
  tags?: string[] | null;
  imagePath?: string | null;
  capturedAt?: number | Date | null;
}

export interface DrlActivityEntry {
  id: string;
  title: string;
  points: number;
  inferredFromPreset: boolean;
  verifiedOnMe: boolean;
  hasProofPhoto: boolean;
  dateStr: string | null;
}

export type DrlRank = LhuDrlRank;

export interface DrlSummary {
  baseScore: number;
  earnedPoints: number;
  totalScore: number;
  maxScore: number;
  rank: DrlRank;
  pointsToGood: number;
  pointsToExcellent: number;
  activitiesCount: number;
  verifiedProofCount: number;
  missingProofCount: number;
  // Chi tiết chuẩn Phiếu ĐRL 3 Mục LHU
  section1Score: number;
  noLawViolation: boolean;
  noSchoolViolation: boolean;
  section2RawPvcd: number;
  section2BaseScore: number;
  section2OverflowBonus: number;
  section2Score: number;
  section3Option: LhuSection3OptionKey;
  section3Score: number;
  verifiedMePoints: number;
  pendingMePoints: number;
  activities: DrlActivityEntry[];
  transparencyNote: string;
}

function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isDrlSubjectName(subjectName: string): boolean {
  const n = normalizeText(subjectName);
  return (
    n.includes("ren luyen") ||
    n.includes("drl") ||
    n.includes("hoat dong") ||
    n.includes("ngoai khoa") ||
    n.includes("pvcd") ||
    n.includes("phuc vu cong dong")
  );
}

/**
 * Trích xuất điểm hoạt động KN-PVCĐ / ĐRL tường minh (0 < val <= 45) từ `scoreValue` hoặc tiêu đề/mô tả.
 */
export function parseDrlPoints(
  scoreValue?: string | null,
  title?: string | null,
  summary?: string | null
): number | null {
  if (scoreValue) {
    const clean = scoreValue.trim().replace(",", ".");
    const m = /([+]?\d+(?:\.\d+)?)/.exec(clean);
    if (m) {
      const val = Number(m[1]);
      if (Number.isFinite(val) && val > 0 && val <= 45) {
        return Math.round(val * 10) / 10;
      }
    }
  }

  const combined = `${title ?? ""} ${summary ?? ""}`.replace(/,/g, ".");
  const explicitMatch =
    /(?:\+|cộng\s*|cong\s*)?(\d+(?:\.\d+)?)\s*(?:điểm\s*|diem\s*)?(?:kn[- ]?pvcđ|kn[- ]?pvcd|pvcđ|pvcd|phục vụ cộng đồng|phuc vu cong dong|ctxh|đrl|drl|điểm\s*rèn\s*luyện|diem\s*ren\s*luyen)/i.exec(
      combined
    );
  if (explicitMatch) {
    const val = Number(explicitMatch[1]);
    if (Number.isFinite(val) && val > 0 && val <= 45) {
      return Math.round(val * 10) / 10;
    }
  }

  return null;
}

/**
 * Trả về số điểm KN-PVCĐ thực tế của 1 hoạt động:
 * - Nếu có điểm tường minh -> lấy đúng điểm đó.
 * - Nếu chưa ghi số điểm -> tự suy luận theo định mức LHU (+20đ hiến máu/khám sức khỏe/tình nguyện, +10đ tham dự/ngồi nghe).
 */
export function resolveLhuActivityPvcdPoints(params: {
  scoreValue?: string | null;
  title?: string | null;
  summary?: string | null;
  fallbackToPreset?: boolean;
}): { points: number; inferredFromPreset: boolean } {
  const explicit = parseDrlPoints(
    params.scoreValue,
    params.title,
    params.summary
  );
  if (explicit !== null) {
    return { points: explicit, inferredFromPreset: false };
  }
  if (params.fallbackToPreset === false) {
    return { points: 0, inferredFromPreset: false };
  }
  const preset = inferLhuPvcdPreset(
    `${params.title ?? ""} ${params.summary ?? ""}`
  );
  return { points: preset.points, inferredFromPreset: true };
}

export function classifyDrlRank(score: number): DrlRank {
  for (const tier of LHU_DRL_RUBRIC.ranks) {
    if (score >= tier.min) return tier.label;
  }
  return "Kém";
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function computeDrlSummary(
  items: DrlItemInput[],
  options?: {
    baseScore?: number;
    selfAssessment?: Partial<LhuDrlSelfAssessmentConfig>;
    inferMissingActivityPoints?: boolean;
  }
): DrlSummary {
  const sa: LhuDrlSelfAssessmentConfig = {
    ...DEFAULT_LHU_DRL_SELF_ASSESSMENT,
    ...(options?.selfAssessment ?? {}),
  };

  // Mục I (0–40đ): mặc định 40đ (20đ không vi phạm pháp luật + 20đ không vi phạm quy định trường).
  // Nếu caller truyền `baseScore` tường minh mà không truyền `selfAssessment`, ưu tiên giữ tương thích.
  const section1Score =
    options?.baseScore !== undefined && !options?.selfAssessment
      ? Math.max(0, Math.min(100, options.baseScore))
      : (sa.noLawViolation ? LHU_DRL_RUBRIC.section1.noLawViolationPoints : 0) +
        (sa.noSchoolViolation
          ? LHU_DRL_RUBRIC.section1.noSchoolViolationPoints
          : 0);

  const section3Score =
    sa.section3Option === "none"
      ? 0
      : Math.max(0, Math.min(LHU_DRL_RUBRIC.section3.maxScore, sa.section3Points));

  const maxScore = LHU_DRL_RUBRIC.maxTotal;
  const activities: DrlActivityEntry[] = [];
  let rawPvcdSum = 0;
  let verifiedMePoints = 0;
  let pendingMePoints = 0;

  for (const item of items) {
    const resolved = resolveLhuActivityPvcdPoints({
      scoreValue: item.scoreValue,
      title: item.title,
      summary: item.aiSummary ?? item.note,
      fallbackToPreset: options?.inferMissingActivityPoints ?? true,
    });
    const hasProofPhoto = Boolean(item.imagePath);
    const verifiedOnMe = Boolean(
      item.tags?.some((t) => {
        const lower = t.toLowerCase();
        return lower === "verified_me" || lower === "me_lhu";
      })
    );

    let dateStr: string | null = null;
    if (item.capturedAt !== null && item.capturedAt !== undefined) {
      const ms =
        item.capturedAt instanceof Date
          ? item.capturedAt.getTime()
          : Number(item.capturedAt);
      if (Number.isFinite(ms)) {
        dateStr = getVNDateString(ms);
      }
    }

    activities.push({
      id: item.id,
      title: item.title,
      points: resolved.points,
      inferredFromPreset: resolved.inferredFromPreset,
      verifiedOnMe,
      hasProofPhoto,
      dateStr,
    });

    rawPvcdSum += resolved.points;
    if (verifiedOnMe) {
      verifiedMePoints += resolved.points;
    } else {
      pendingMePoints += resolved.points;
    }
  }

  const section2RawPvcd = round1(rawPvcdSum);
  const section2BaseScore = Math.min(
    LHU_DRL_RUBRIC.section2.baseMaxScore,
    section2RawPvcd
  );
  const section2OverflowBonus = round1(
    Math.max(
      0,
      Math.min(
        LHU_DRL_RUBRIC.section2.overflowBonusCap,
        section2RawPvcd - LHU_DRL_RUBRIC.section2.baseMaxScore
      )
    )
  );
  const section2Score = round1(
    Math.min(LHU_DRL_RUBRIC.section2.absoluteMaxScore, section2RawPvcd)
  );

  const totalScore = Math.min(
    maxScore,
    round1(section1Score + section2Score + section3Score)
  );
  const rank = classifyDrlRank(totalScore);
  const verifiedProofCount = activities.filter((a) => a.hasProofPhoto).length;
  const missingProofCount = activities.length - verifiedProofCount;

  const overflowNote =
    section2OverflowBonus > 0
      ? ` (gồm +${section2OverflowBonus}đ thưởng vượt trần 40đ)`
      : "";

  return {
    baseScore: section1Score,
    earnedPoints: round1(section2Score + section3Score),
    totalScore,
    maxScore,
    rank,
    pointsToGood: Math.max(0, round1(80 - totalScore)),
    pointsToExcellent: Math.max(0, round1(90 - totalScore)),
    activitiesCount: activities.length,
    verifiedProofCount,
    missingProofCount,
    section1Score,
    noLawViolation: sa.noLawViolation,
    noSchoolViolation: sa.noSchoolViolation,
    section2RawPvcd,
    section2BaseScore: round1(section2BaseScore),
    section2OverflowBonus,
    section2Score,
    section3Option: sa.section3Option,
    section3Score,
    verifiedMePoints: round1(verifiedMePoints),
    pendingMePoints: round1(pendingMePoints),
    activities,
    transparencyNote: `Chuẩn Phiếu ĐRL LHU: Mục I ${section1Score}/40đ + Mục II KN-PVCĐ ${section2Score}/40đ${overflowNote} + Mục III ${section3Score}/20đ = ${totalScore}/100đ (${rank}).`,
  };
}
