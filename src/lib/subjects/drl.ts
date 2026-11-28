/**
 * Bộ tính Điểm Rèn Luyện (ĐRL) & Kiểm soát Minh chứng thuần TypeScript (Deterministic).
 * - Không để LLM tự cộng nhẩm điểm rèn luyện hay bịa xếp loại.
 * - Chuẩn khung ĐH Việt Nam / ĐH Lạc Hồng (LHU): nền mặc định 70đ (tham gia học tập, không vi phạm),
 *   cộng điểm từ hoạt động ngoại khóa/hội thảo/CLB (tối đa 100đ).
 */

import { getVNDateString } from "@/lib/scheduler/timezone";

export interface DrlItemInput {
  id: string;
  title: string;
  category: string;
  scoreValue?: string | null;
  aiSummary?: string | null;
  note?: string | null;
  imagePath?: string | null;
  capturedAt?: number | Date | null;
}

export interface DrlActivityEntry {
  id: string;
  title: string;
  points: number;
  hasProofPhoto: boolean;
  dateStr: string | null;
}

export type DrlRank = "Xuất sắc" | "Tốt" | "Khá" | "Trung bình" | "Yếu";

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
    n.includes("ngoai khoa")
  );
}

/**
 * Trích xuất điểm rèn luyện (số dương <= 30) từ trường scoreValue hoặc mô tả/tiêu đề.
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
      if (Number.isFinite(val) && val > 0 && val <= 30) {
        return Math.round(val * 10) / 10;
      }
    }
  }

  const combined = `${title ?? ""} ${summary ?? ""}`.replace(/,/g, ".");
  const explicitMatch =
    /(?:\+|cộng\s*|cong\s*)?(\d+(?:\.\d+)?)\s*(?:đrl|drl|điểm\s*rèn\s*luyện|diem\s*ren\s*luyen)/i.exec(
      combined
    );
  if (explicitMatch) {
    const val = Number(explicitMatch[1]);
    if (Number.isFinite(val) && val > 0 && val <= 30) {
      return Math.round(val * 10) / 10;
    }
  }

  return null;
}

export function classifyDrlRank(score: number): DrlRank {
  if (score >= 90) return "Xuất sắc";
  if (score >= 80) return "Tốt";
  if (score >= 65) return "Khá";
  if (score >= 50) return "Trung bình";
  return "Yếu";
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function computeDrlSummary(
  items: DrlItemInput[],
  options?: { baseScore?: number }
): DrlSummary {
  const baseScore = options?.baseScore ?? 70;
  const maxScore = 100;

  const activities: DrlActivityEntry[] = [];
  let earnedPoints = 0;

  for (const item of items) {
    const pts =
      parseDrlPoints(item.scoreValue, item.title, item.aiSummary ?? item.note) ?? 0;
    const hasProofPhoto = Boolean(item.imagePath);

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
      points: pts,
      hasProofPhoto,
      dateStr,
    });
    earnedPoints += pts;
  }

  const roundedEarned = round1(earnedPoints);
  const totalScore = Math.min(maxScore, round1(baseScore + roundedEarned));
  const rank = classifyDrlRank(totalScore);
  const verifiedProofCount = activities.filter((a) => a.hasProofPhoto).length;
  const missingProofCount = activities.length - verifiedProofCount;

  return {
    baseScore,
    earnedPoints: roundedEarned,
    totalScore,
    maxScore,
    rank,
    pointsToGood: Math.max(0, round1(80 - totalScore)),
    pointsToExcellent: Math.max(0, round1(90 - totalScore)),
    activitiesCount: activities.length,
    verifiedProofCount,
    missingProofCount,
    activities,
    transparencyNote: `Tạm tính từ nền mặc định ${baseScore}đ (không vi phạm quy chế) + ${roundedEarned}đ từ ${activities.length} hoạt động đã lưu trong kho.`,
  };
}
