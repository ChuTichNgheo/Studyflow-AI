/**
 * Bộ tính GPA tích lũy (Hệ 4.0 & Hệ 10), Tiến độ Tín chỉ tốt nghiệp 4 năm
 * và Cảnh báo học vụ / Học bổng thuần TypeScript (Deterministic).
 * Chuẩn quy chế đào tạo tín chỉ đại học Việt Nam / ĐH Lạc Hồng (LHU).
 */

import { isDrlSubjectName } from "./drl";

export type SubjectStatus = "active" | "completed" | "archived";
export type SubjectCategoryGroup = "general" | "foundation" | "major" | "elective";

export const DEFAULT_SEMESTERS_4_YEARS = [
  "HK1 2026-2027",
  "HK2 2026-2027",
  "HK1 2027-2028",
  "HK2 2027-2028",
  "HK1 2028-2029",
  "HK2 2028-2029",
  "HK1 2029-2030",
  "HK2 2029-2030",
] as const;

export const CATEGORY_GROUP_LABELS: Record<SubjectCategoryGroup, string> = {
  general: "Đại cương",
  foundation: "Cơ sở ngành",
  major: "Chuyên ngành",
  elective: "Tự chọn",
};

export interface AcademicSubjectInput {
  id: string;
  name: string;
  credits: number | null;
  semester: string;
  status: SubjectStatus;
  finalScore10: number | null;
  categoryGroup: SubjectCategoryGroup;
}

export interface LetterGradeConversion {
  letter: "A" | "B+" | "B" | "C+" | "C" | "D+" | "D" | "F";
  gpa4: number;
  passed: boolean;
}

export interface SemesterGpaSummary {
  semester: string;
  subjectCount: number;
  totalCredits: number;
  earnedCredits: number;
  gradedCredits: number;
  semesterGpa4: number | null;
  activeCount: number;
  completedCount: number;
}

export type AcademicStanding =
  | "Xuất sắc"
  | "Giỏi"
  | "Khá"
  | "Trung bình"
  | "Cảnh báo học vụ"
  | "Chưa có điểm tổng kết";

export interface FourYearAcademicSummary {
  targetGraduationCredits: number;
  totalAcademicSubjects: number;
  earnedCredits: number;
  inProgressCredits: number;
  failedCredits: number;
  remainingCreditsToGraduate: number;
  progressPercent: number;
  cumulativeGpa4: number | null;
  cumulativeGpa10: number | null;
  standing: AcademicStanding;
  requiredFutureGpaForGood: number | null; // Mốc Khá 2.5
  requiredFutureGpaForHonors: number | null; // Mốc Giỏi / Học bổng 3.2
  requiredFutureGpaForExcellent: number | null; // Mốc Xuất sắc 3.6
  failedSubjectNames: string[];
  alerts: string[];
  bySemester: SemesterGpaSummary[];
  byCategoryGroup: Record<SubjectCategoryGroup, { earned: number; inProgress: number }>;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Quy đổi điểm tổng kết hệ 10 sang thang chữ & hệ 4.0 chuẩn đào tạo tín chỉ VN/LHU.
 */
export function score10ToGrade4(score10: number): LetterGradeConversion {
  const s = Math.max(0, Math.min(10, Math.round(score10 * 10) / 10));
  if (s >= 8.5) return { letter: "A", gpa4: 4.0, passed: true };
  if (s >= 8.0) return { letter: "B+", gpa4: 3.5, passed: true };
  if (s >= 7.0) return { letter: "B", gpa4: 3.0, passed: true };
  if (s >= 6.5) return { letter: "C+", gpa4: 2.5, passed: true };
  if (s >= 5.5) return { letter: "C", gpa4: 2.0, passed: true };
  if (s >= 5.0) return { letter: "D+", gpa4: 1.5, passed: true };
  if (s >= 4.0) return { letter: "D", gpa4: 1.0, passed: true };
  return { letter: "F", gpa4: 0.0, passed: false };
}

export function classifyAcademicStanding(gpa4: number | null): AcademicStanding {
  if (gpa4 === null) return "Chưa có điểm tổng kết";
  if (gpa4 >= 3.6) return "Xuất sắc";
  if (gpa4 >= 3.2) return "Giỏi";
  if (gpa4 >= 2.5) return "Khá";
  if (gpa4 >= 2.0) return "Trung bình";
  return "Cảnh báo học vụ";
}

function computeRequiredFutureGpa(
  targetGpa4: number,
  currentWeightedPoints: number,
  gradedCredits: number,
  targetGraduationCredits: number
): number | null {
  const remainingCredits = Math.max(0, targetGraduationCredits - gradedCredits);
  if (remainingCredits === 0) return null;
  const neededPoints = targetGpa4 * targetGraduationCredits - currentWeightedPoints;
  const required = neededPoints / remainingCredits;
  if (required <= 0) return 0;
  return round2(required);
}

export function computeFourYearAcademicSummary(
  allSubjects: AcademicSubjectInput[],
  options?: { targetGraduationCredits?: number }
): FourYearAcademicSummary {
  const targetGraduationCredits = options?.targetGraduationCredits ?? 130;

  // Chỉ tính các môn học thuật (loại trừ kho Hoạt động & ĐRL)
  const academic = allSubjects.filter((s) => !isDrlSubjectName(s.name));

  let earnedCredits = 0;
  let inProgressCredits = 0;
  let failedCredits = 0;
  let gradedCredits = 0;
  let weightedGpa4Sum = 0;
  let weightedScore10Sum = 0;
  const failedSubjectNames: string[] = [];

  const byCategoryGroup: Record<
    SubjectCategoryGroup,
    { earned: number; inProgress: number }
  > = {
    general: { earned: 0, inProgress: 0 },
    foundation: { earned: 0, inProgress: 0 },
    major: { earned: 0, inProgress: 0 },
    elective: { earned: 0, inProgress: 0 },
  };

  const semesterBuckets = new Map<
    string,
    {
      subjectCount: number;
      totalCredits: number;
      earnedCredits: number;
      gradedCredits: number;
      weightedGpa4: number;
      activeCount: number;
      completedCount: number;
    }
  >();

  for (const subj of academic) {
    const credits =
      typeof subj.credits === "number" && subj.credits > 0 ? subj.credits : 3;
    const sem = subj.semester?.trim() || "HK1 2026-2027";
    const group: SubjectCategoryGroup = subj.categoryGroup || "major";

    const bucket = semesterBuckets.get(sem) ?? {
      subjectCount: 0,
      totalCredits: 0,
      earnedCredits: 0,
      gradedCredits: 0,
      weightedGpa4: 0,
      activeCount: 0,
      completedCount: 0,
    };

    bucket.subjectCount += 1;
    bucket.totalCredits += credits;
    if (subj.status === "active") bucket.activeCount += 1;
    else bucket.completedCount += 1;

    const hasScore =
      typeof subj.finalScore10 === "number" &&
      Number.isFinite(subj.finalScore10);

    if (hasScore) {
      const conv = score10ToGrade4(subj.finalScore10!);
      gradedCredits += credits;
      weightedGpa4Sum += conv.gpa4 * credits;
      weightedScore10Sum += subj.finalScore10! * credits;

      bucket.gradedCredits += credits;
      bucket.weightedGpa4 += conv.gpa4 * credits;

      if (conv.passed) {
        earnedCredits += credits;
        bucket.earnedCredits += credits;
        byCategoryGroup[group].earned += credits;
      } else {
        failedCredits += credits;
        failedSubjectNames.push(subj.name);
      }
    } else if (subj.status === "active") {
      inProgressCredits += credits;
      byCategoryGroup[group].inProgress += credits;
    }

    semesterBuckets.set(sem, bucket);
  }

  const cumulativeGpa4 =
    gradedCredits > 0 ? round2(weightedGpa4Sum / gradedCredits) : null;
  const cumulativeGpa10 =
    gradedCredits > 0 ? round2(weightedScore10Sum / gradedCredits) : null;
  const standing = classifyAcademicStanding(cumulativeGpa4);
  const remainingCreditsToGraduate = Math.max(
    0,
    targetGraduationCredits - earnedCredits
  );
  const progressPercent = Math.min(
    100,
    Math.round((earnedCredits / Math.max(1, targetGraduationCredits)) * 100)
  );

  const requiredFutureGpaForGood =
    gradedCredits > 0
      ? computeRequiredFutureGpa(
          2.5,
          weightedGpa4Sum,
          gradedCredits,
          targetGraduationCredits
        )
      : null;
  const requiredFutureGpaForHonors =
    gradedCredits > 0
      ? computeRequiredFutureGpa(
          3.2,
          weightedGpa4Sum,
          gradedCredits,
          targetGraduationCredits
        )
      : null;
  const requiredFutureGpaForExcellent =
    gradedCredits > 0
      ? computeRequiredFutureGpa(
          3.6,
          weightedGpa4Sum,
          gradedCredits,
          targetGraduationCredits
        )
      : null;

  const alerts: string[] = [];
  if (cumulativeGpa4 !== null && cumulativeGpa4 < 2.0) {
    alerts.push(
      `Cảnh báo học vụ: GPA tích lũy hiện là ${cumulativeGpa4.toFixed(2)}/4.0 (dưới ngưỡng 2.0). Cần ưu tiên kéo điểm ngay kỳ này!`
    );
  } else if (
    cumulativeGpa4 !== null &&
    cumulativeGpa4 < 3.2 &&
    requiredFutureGpaForHonors !== null
  ) {
    alerts.push(
      requiredFutureGpaForHonors <= 4.0
        ? `Để đạt mốc Giỏi / Học bổng (≥ 3.20), các tín chỉ còn lại cần GPA trung bình ≥ ${requiredFutureGpaForHonors.toFixed(2)}/4.0.`
        : `Mốc Giỏi (3.20) cần cải thiện điểm các môn điểm thấp (học cải thiện).`
    );
  }

  if (failedSubjectNames.length > 0) {
    alerts.push(
      `Có ${failedSubjectNames.length} môn điểm F (${failedCredits} TC) cần đăng ký học lại: ${failedSubjectNames.join(", ")}.`
    );
  }

  const bySemester: SemesterGpaSummary[] = Array.from(semesterBuckets.entries())
    .map(([semester, b]) => ({
      semester,
      subjectCount: b.subjectCount,
      totalCredits: b.totalCredits,
      earnedCredits: b.earnedCredits,
      gradedCredits: b.gradedCredits,
      semesterGpa4:
        b.gradedCredits > 0 ? round2(b.weightedGpa4 / b.gradedCredits) : null,
      activeCount: b.activeCount,
      completedCount: b.completedCount,
    }))
    .sort((a, b) => a.semester.localeCompare(b.semester));

  return {
    targetGraduationCredits,
    totalAcademicSubjects: academic.length,
    earnedCredits,
    inProgressCredits,
    failedCredits,
    remainingCreditsToGraduate,
    progressPercent,
    cumulativeGpa4,
    cumulativeGpa10,
    standing,
    requiredFutureGpaForGood,
    requiredFutureGpaForHonors,
    requiredFutureGpaForExcellent,
    failedSubjectNames,
    alerts,
    bySemester,
    byCategoryGroup,
  };
}
