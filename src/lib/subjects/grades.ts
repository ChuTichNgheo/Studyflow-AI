import type { SubjectItemCategory } from "@/types/studyflow";

export interface GradeItemInput {
  id: string;
  title: string;
  category: SubjectItemCategory;
  scoreValue: string | null;
}

export interface ParsedScore {
  kind: "bonus" | "exam";
  value: number;
  raw: string;
}

export interface FinalExamTarget {
  label: string;
  gradeLetter: string;
  targetTotal: number;
  neededFinalScore: number; // Có thể < 0 (đã dư) hoặc > 10 (khó đạt)
  achievable: boolean;
  statusText: string;
}

export interface SubjectGradeSummary {
  processWeight: number; // VD: 0.4
  finalWeight: number; // VD: 0.6
  bonusCount: number;
  bonusTotal: number;
  examCount: number;
  examAverage: number | null;
  hasExamScore: boolean;
  estimatedProcessScore: number;
  assumptionNote: string | null;
  riskLevel: "safe" | "watch" | "danger";
  targets: FinalExamTarget[];
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Parse chuỗi điểm tiếng Việt linh hoạt: "+1", "+0,5", "8.5/10", "7,25đ", "1 điểm"...
 */
export function parseScoreValue(
  raw: string | null | undefined,
  category: SubjectItemCategory
): ParsedScore | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/,/g, ".");
  if (!cleaned) return null;

  const hasPlus = cleaned.startsWith("+");
  const slashMatch = /^([+-]?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/.exec(cleaned);

  let numeric: number | null = null;
  if (slashMatch) {
    const num = Number(slashMatch[1]);
    const denom = Number(slashMatch[2]);
    if (Number.isFinite(num) && Number.isFinite(denom) && denom > 0) {
      // Quy đổi về thang 10 nếu mẫu số khác 10 (VD: 18/20 -> 9.0)
      numeric = denom === 10 ? num : (num / denom) * 10;
    }
  } else {
    const numMatch = /([+-]?\d+(?:\.\d+)?)/.exec(cleaned);
    if (numMatch) {
      const parsed = Number(numMatch[1]);
      if (Number.isFinite(parsed)) numeric = parsed;
    }
  }

  if (numeric === null || numeric < 0) return null;

  const isBonus = category === "bonus_point" || hasPlus;
  if (isBonus) {
    return {
      kind: "bonus",
      value: Math.min(10, round2(Math.abs(numeric))),
      raw,
    };
  }

  if (category === "exam_score") {
    return {
      kind: "exam",
      value: Math.min(10, round2(numeric)),
      raw,
    };
  }

  return null;
}

function buildTarget(
  label: string,
  gradeLetter: string,
  targetTotal: number,
  estimatedProcessScore: number,
  processWeight: number,
  finalWeight: number
): FinalExamTarget {
  const rawNeeded =
    (targetTotal - estimatedProcessScore * processWeight) / finalWeight;
  const needed = round1(rawNeeded);

  if (needed <= 0) {
    return {
      label,
      gradeLetter,
      targetTotal,
      neededFinalScore: 0,
      achievable: true,
      statusText: "An toàn (tránh điểm liệt)",
    };
  }

  if (needed > 10) {
    return {
      label,
      gradeLetter,
      targetTotal,
      neededFinalScore: needed,
      achievable: false,
      statusText: `Cần ${needed.toFixed(1)} (>10, rất khó)`,
    };
  }

  return {
    label,
    gradeLetter,
    targetTotal,
    neededFinalScore: needed,
    achievable: true,
    statusText: `≥ ${needed.toFixed(1)}`,
  };
}

/**
 * Thuật toán tính điểm quá trình & mốc điểm thi cuối kỳ cần đạt (100% tất định, không dùng LLM tính toán).
 * Mặc định tỷ trọng chuẩn đại học: 40% Quá trình + 60% Cuối kỳ (hỗ trợ tùy chỉnh 30/70, 50/50...).
 */
export function computeSubjectGradeSummary(
  items: GradeItemInput[],
  options?: { processWeight?: number; baselineIfNoExam?: number }
): SubjectGradeSummary {
  const processWeight =
    options?.processWeight !== undefined
      ? Math.max(0.1, Math.min(0.8, options.processWeight))
      : 0.4;
  const finalWeight = round2(1 - processWeight);
  const baselineIfNoExam = options?.baselineIfNoExam ?? 7.0;

  let bonusTotal = 0;
  let bonusCount = 0;
  const examValues: number[] = [];

  for (const item of items) {
    const parsed = parseScoreValue(item.scoreValue, item.category);
    if (!parsed) {
      // Nếu là mục bonus_point không ghi số cụ thể nhưng có lưu minh chứng -> vẫn đếm số lần
      if (item.category === "bonus_point") {
        bonusCount++;
      }
      continue;
    }

    if (parsed.kind === "bonus") {
      bonusCount++;
      bonusTotal = round2(bonusTotal + parsed.value);
    } else if (parsed.kind === "exam") {
      examValues.push(parsed.value);
    }
  }

  const hasExamScore = examValues.length > 0;
  const examAverage = hasExamScore
    ? round2(examValues.reduce((s, v) => s + v, 0) / examValues.length)
    : null;

  const baseProcess = hasExamScore ? examAverage! : baselineIfNoExam;
  const estimatedProcessScore = round1(Math.min(10, baseProcess + bonusTotal));

  const assumptionNote = hasExamScore
    ? bonusTotal > 0
      ? `TB ${examValues.length} bài KT (${examAverage?.toFixed(1)}) + ${bonusTotal} điểm cộng (tối đa 10.0).`
      : `Tính từ TB ${examValues.length} bài kiểm tra quá trình đã lưu.`
    : bonusTotal > 0
    ? `Chưa có bài KT giữa kỳ — tạm ước tính từ nền ${baselineIfNoExam.toFixed(1)} + ${bonusTotal} điểm cộng.`
    : `Chưa có điểm KT/điểm cộng — tạm ước tính với nền quá trình ${baselineIfNoExam.toFixed(1)}.`;

  const targets: FinalExamTarget[] = [
    buildTarget(
      "Qua môn",
      "D",
      4.0,
      estimatedProcessScore,
      processWeight,
      finalWeight
    ),
    buildTarget(
      "Khá",
      "B",
      7.0,
      estimatedProcessScore,
      processWeight,
      finalWeight
    ),
    buildTarget(
      "Giỏi",
      "A",
      8.5,
      estimatedProcessScore,
      processWeight,
      finalWeight
    ),
  ];

  const passTarget = targets[0];
  let riskLevel: "safe" | "watch" | "danger" = "safe";
  if (!passTarget.achievable || passTarget.neededFinalScore >= 6.0) {
    riskLevel = "danger";
  } else if (passTarget.neededFinalScore >= 4.0) {
    riskLevel = "watch";
  }

  return {
    processWeight,
    finalWeight,
    bonusCount,
    bonusTotal,
    examCount: examValues.length,
    examAverage,
    hasExamScore,
    estimatedProcessScore,
    assumptionNote,
    riskLevel,
    targets,
  };
}
