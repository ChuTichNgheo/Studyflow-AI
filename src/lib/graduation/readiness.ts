/**
 * Bộ đánh giá Chuẩn đầu ra Tốt nghiệp 4 năm & Điểm Phục vụ Cộng đồng (Phase 8C — Deterministic).
 * Chuẩn khung tốt nghiệp sinh viên ĐH Lạc Hồng (LHU) / hệ tín chỉ Việt Nam:
 * - Tự động đồng bộ 3 trụ cột LIVE từ DB (Tín chỉ tốt nghiệp, GPA 4.0, Điểm Rèn Luyện)
 * - Kết hợp 7 mốc chuẩn đầu ra bắt buộc (Điểm Phục vụ Cộng đồng, Ngoại ngữ TOEIC/IELTS,
 *   Tin học MOS/IC3, GDQP, GDTC, Thực tập doanh nghiệp, Đồ án/Khóa luận tốt nghiệp).
 */

import type { DrlSummary } from "@/lib/subjects/drl";
import type { FourYearAcademicSummary } from "@/lib/subjects/gpa";

export type MilestoneCategory =
  | "community"
  | "certificate"
  | "mandatory_course"
  | "career";

export type MilestoneStatus = "not_started" | "in_progress" | "completed";

export interface GraduationMilestoneInput {
  id: string;
  key: string;
  title: string;
  category: MilestoneCategory;
  status: MilestoneStatus;
  currentValue: number;
  targetValue: number;
  unit: string;
  targetYear: number;
  deadlineDate: string | null;
  notes: string | null;
  updatedAt: number;
}

export const DEFAULT_LHU_GRADUATION_MILESTONES: Array<
  Omit<GraduationMilestoneInput, "id" | "updatedAt">
> = [
  {
    key: "community_service",
    title: "Điểm Phục vụ Cộng đồng (PVCĐ / CTXH)",
    category: "community",
    status: "in_progress",
    currentValue: 0,
    targetValue: 100,
    unit: "điểm PVCĐ",
    targetYear: 3,
    deadlineDate: null,
    notes:
      "Tích lũy qua các hoạt động tình nguyện, hiến máu, tiếp sức mùa thi, hỗ trợ Khoa/Đoàn trường (có thể sửa mốc mục tiêu theo khóa học).",
  },
  {
    key: "english_cert",
    title: "Ngoại ngữ chuẩn đầu ra (TOEIC / IELTS / B1)",
    category: "certificate",
    status: "not_started",
    currentValue: 0,
    targetValue: 550,
    unit: "điểm TOEIC",
    targetYear: 3,
    deadlineDate: null,
    notes:
      "Nên hoàn thành trước Năm 4 để không bị giữ bằng tốt nghiệp. Có thể bấm nút giao AI xếp lịch ôn song song TKB.",
  },
  {
    key: "it_cert",
    title: "Tin học chuẩn đầu ra (MOS / IC3 / CNTT)",
    category: "certificate",
    status: "not_started",
    currentValue: 0,
    targetValue: 1,
    unit: "chứng chỉ",
    targetYear: 2,
    deadlineDate: null,
    notes: "Hoàn thành sớm ở Năm 1–2 để rảnh tay tập trung đồ án chuyên ngành.",
  },
  {
    key: "defense_ed",
    title: "Giáo dục Quốc phòng & An ninh (GDQP)",
    category: "mandatory_course",
    status: "not_started",
    currentValue: 0,
    targetValue: 1,
    unit: "chứng chỉ",
    targetYear: 1,
    deadlineDate: null,
    notes: "Chứng chỉ bắt buộc để xét tốt nghiệp đại học.",
  },
  {
    key: "physical_ed",
    title: "Giáo dục Thể chất (GDTC)",
    category: "mandatory_course",
    status: "not_started",
    currentValue: 0,
    targetValue: 3,
    unit: "học phần",
    targetYear: 2,
    deadlineDate: null,
    notes: "Hoàn thành đủ các học phần Thể chất bắt buộc (thường 3 học phần).",
  },
  {
    key: "internship",
    title: "Thực tập Doanh nghiệp (Năm 3–4)",
    category: "career",
    status: "not_started",
    currentValue: 0,
    targetValue: 1,
    unit: "đợt thực tập",
    targetYear: 4,
    deadlineDate: null,
    notes: "Chuẩn bị CV, GitHub Portfolio & nộp báo cáo thực tập đúng hạn Khoa.",
  },
  {
    key: "thesis",
    title: "Đồ án / Khóa luận Tốt nghiệp",
    category: "career",
    status: "not_started",
    currentValue: 0,
    targetValue: 1,
    unit: "đồ án",
    targetYear: 4,
    deadlineDate: null,
    notes: "Bảo vệ thành công trước Hội đồng tốt nghiệp Năm 4.",
  },
];

export interface AutoPillarStatus {
  key: "credits" | "gpa" | "drl";
  title: string;
  currentText: string;
  targetText: string;
  percent: number;
  completed: boolean;
}

export interface GraduationReadinessSummary {
  overallPercent: number;
  completedItems: number;
  totalItems: number;
  autoPillars: AutoPillarStatus[];
  communityService: {
    currentPoints: number;
    targetPoints: number;
    percent: number;
    remainingPoints: number;
    completed: boolean;
    vaultDetectedPoints: number;
  };
  milestones: GraduationMilestoneInput[];
  nextRecommendedActions: string[];
}

/**
 * Quét điểm Phục vụ Cộng đồng (PVCĐ / CTXH) từ kho Hoạt động nếu người dùng lưu kèm điểm PVCĐ.
 */
export function extractCommunityServicePointsFromItems(
  items: Array<{ title: string; scoreValue?: string | null; aiSummary?: string | null; note?: string | null }>
): number {
  let sum = 0;
  for (const item of items) {
    const raw = `${item.scoreValue ?? ""} ${item.title} ${item.aiSummary ?? ""} ${item.note ?? ""}`;
    const normalized = raw
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d");

    const isCommunity =
      normalized.includes("pvcd") ||
      normalized.includes("phuc vu cong dong") ||
      normalized.includes("ctxh") ||
      normalized.includes("cong tac xa hoi");

    if (!isCommunity) continue;

    const explicit =
      /(?:\+|cong\s*)?(\d+(?:[.,]\d+)?)\s*(?:diem\s*)?(?:pvcd|phuc vu cong dong|ctxh|ngay ctxh)/i.exec(
        normalized
      );
    if (explicit) {
      const val = Number(explicit[1].replace(",", "."));
      if (Number.isFinite(val) && val > 0 && val <= 100) {
        sum += val;
      }
    }
  }
  return Math.round(sum * 10) / 10;
}

export function computeMilestoneProgressPercent(m: GraduationMilestoneInput): number {
  if (m.status === "completed") return 100;
  if (m.targetValue <= 0) return m.status === "in_progress" ? 50 : 0;
  const ratio = Math.max(0, Math.min(1, m.currentValue / m.targetValue));
  return Math.round(ratio * 100);
}

export function computeGraduationReadiness(params: {
  academic: FourYearAcademicSummary;
  drl: DrlSummary;
  milestones: GraduationMilestoneInput[];
  vaultCommunityPoints?: number;
}): GraduationReadinessSummary {
  const { academic, drl, milestones } = params;
  const vaultCommunityPoints = params.vaultCommunityPoints ?? 0;

  const creditsDone = academic.earnedCredits >= academic.targetGraduationCredits;
  const gpaDone =
    academic.cumulativeGpa4 !== null && academic.cumulativeGpa4 >= 2.0;
  const drlDone = drl.totalScore >= 65;

  const autoPillars: AutoPillarStatus[] = [
    {
      key: "credits",
      title: "Tín chỉ tích lũy",
      currentText: `${academic.earnedCredits} TC`,
      targetText: `${academic.targetGraduationCredits} TC`,
      percent: academic.progressPercent,
      completed: creditsDone,
    },
    {
      key: "gpa",
      title: "GPA tích lũy (Hệ 4.0)",
      currentText:
        academic.cumulativeGpa4 !== null
          ? `${academic.cumulativeGpa4.toFixed(2)}/4.0`
          : "Chưa chốt",
      targetText: "≥ 2.00 (Giỏi ≥ 3.20)",
      percent:
        academic.cumulativeGpa4 !== null
          ? Math.min(100, Math.round((academic.cumulativeGpa4 / 4.0) * 100))
          : 0,
      completed: gpaDone,
    },
    {
      key: "drl",
      title: "Điểm Rèn Luyện (ĐRL)",
      currentText: `${drl.totalScore}/100 (${drl.rank})`,
      targetText: "≥ 65 (Tốt ≥ 80)",
      percent: drl.totalScore,
      completed: drlDone,
    },
  ];

  // Chuẩn hóa mốc Điểm Phục vụ Cộng đồng (kết hợp điểm ghi tay + điểm tự bóc từ kho Hoạt động nếu lớn hơn)
  const enrichedMilestones = milestones.map((m) => {
    if (m.key !== "community_service") return m;
    const effectiveCurrent = Math.max(m.currentValue, vaultCommunityPoints);
    const effectiveStatus: MilestoneStatus =
      effectiveCurrent >= m.targetValue && m.targetValue > 0
        ? "completed"
        : effectiveCurrent > 0
        ? "in_progress"
        : m.status;
    return {
      ...m,
      currentValue: effectiveCurrent,
      status: effectiveStatus,
    };
  });

  const pvcd = enrichedMilestones.find((m) => m.key === "community_service");
  const pvcdCurrent = pvcd?.currentValue ?? vaultCommunityPoints;
  const pvcdTarget = pvcd?.targetValue ?? 100;
  const pvcdPercent = pvcd
    ? computeMilestoneProgressPercent(pvcd)
    : Math.min(100, Math.round((pvcdCurrent / Math.max(1, pvcdTarget)) * 100));

  const milestonePercents = enrichedMilestones.map(computeMilestoneProgressPercent);
  const completedMilestones = enrichedMilestones.filter(
    (m) => m.status === "completed" || computeMilestoneProgressPercent(m) >= 100
  ).length;
  const completedAuto = autoPillars.filter((p) => p.completed).length;

  const totalItems = autoPillars.length + enrichedMilestones.length;
  const completedItems = completedAuto + completedMilestones;

  const allPercents = [
    ...autoPillars.map((p) => p.percent),
    ...milestonePercents,
  ];
  const overallPercent =
    allPercents.length > 0
      ? Math.round(
          allPercents.reduce((sum, p) => sum + p, 0) / allPercents.length
        )
      : 0;

  // Gợi ý hành động ưu tiên theo thứ tự năm học (Năm 1 -> Năm 4)
  const nextRecommendedActions: string[] = [];
  const pendingSorted = [...enrichedMilestones]
    .filter((m) => m.status !== "completed")
    .sort((a, b) => a.targetYear - b.targetYear);

  for (const m of pendingSorted.slice(0, 3)) {
    if (m.key === "community_service") {
      const rem = Math.max(0, Math.round((m.targetValue - m.currentValue) * 10) / 10);
      nextRecommendedActions.push(
        `Tích lũy thêm ${rem} ${m.unit} (mục tiêu hoàn thành trước Năm ${m.targetYear}).`
      );
    } else if (m.key === "english_cert") {
      nextRecommendedActions.push(
        `Lập lịch ôn ${m.title} (hiện ${m.currentValue}/${m.targetValue} ${m.unit}).`
      );
    } else {
      nextRecommendedActions.push(
        `Hoàn thành "${m.title}" (khuyến nghị Năm ${m.targetYear}).`
      );
    }
  }

  return {
    overallPercent,
    completedItems,
    totalItems,
    autoPillars,
    communityService: {
      currentPoints: pvcdCurrent,
      targetPoints: pvcdTarget,
      percent: pvcdPercent,
      remainingPoints: Math.max(0, Math.round((pvcdTarget - pvcdCurrent) * 10) / 10),
      completed: pvcdCurrent >= pvcdTarget && pvcdTarget > 0,
      vaultDetectedPoints: vaultCommunityPoints,
    },
    milestones: enrichedMilestones,
    nextRecommendedActions,
  };
}
