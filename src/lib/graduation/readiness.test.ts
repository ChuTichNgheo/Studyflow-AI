import { describe, expect, it } from "vitest";
import { computeDrlSummary } from "@/lib/subjects/drl";
import { computeFourYearAcademicSummary } from "@/lib/subjects/gpa";
import {
  computeGraduationReadiness,
  DEFAULT_LHU_GRADUATION_MILESTONES,
  extractCommunityServicePointsFromItems,
} from "./readiness";

describe("Deterministic 4-Year Graduation Readiness & PVCD Engine (Phase 8C)", () => {
  it("extracts community service (KN-PVCĐ) points from all LHU activity items accurately", () => {
    const pts = extractCommunityServicePointsFromItems([
      {
        title: "Tiếp sức mùa thi LHU (+15 PVCĐ)",
        scoreValue: "+15 PVCĐ",
      },
      {
        title: "Hiến máu nhân đạo",
        aiSummary: "Ghi nhận cộng 20 điểm phục vụ cộng đồng",
      },
      {
        title: "Hội thảo AI (+10 KN-PVCĐ)",
        scoreValue: "+10 KN-PVCĐ",
      },
    ]);

    expect(pts).toBe(45);
  });

  it("computes overall graduation readiness combining live GPA/Credits/DRL and PVCD + certificates", () => {
    const academic = computeFourYearAcademicSummary([
      {
        id: "s1",
        name: "Nhập môn ngành",
        credits: 3,
        semester: "HK1 2026-2027",
        status: "completed",
        finalScore10: 8.5,
        categoryGroup: "foundation",
      },
    ]);
    const drl = computeDrlSummary([
      {
        id: "d1",
        title: "Hội thảo LHU",
        category: "bonus_point",
        scoreValue: "+10 KN-PVCĐ",
        imagePath: "/a.jpg",
      },
      {
        id: "d2",
        title: "Hiến máu nhân đạo LHU",
        category: "bonus_point",
        scoreValue: "+20 KN-PVCĐ",
        imagePath: "/b.jpg",
      },
    ]);

    const milestones = DEFAULT_LHU_GRADUATION_MILESTONES.map((m, idx) => ({
      ...m,
      id: `m-${idx}`,
      updatedAt: Date.now(),
      ...(m.key === "defense_ed" ? { status: "completed" as const, currentValue: 1 } : {}),
      ...(m.key === "community_service" ? { currentValue: 40 } : {}),
    }));

    const summary = computeGraduationReadiness({
      academic,
      drl,
      milestones,
      vaultCommunityPoints: 55, // Higher than 40 -> engine picks 55
    });

    expect(summary.totalItems).toBe(10); // 3 auto pillars + 7 milestones
    expect(summary.completedItems).toBe(3); // GPA >= 2.0, DRL >= 65, GDQP completed
    expect(summary.communityService.currentPoints).toBe(55);
    expect(summary.communityService.remainingPoints).toBe(45);
    expect(summary.communityService.percent).toBe(55);
    expect(summary.nextRecommendedActions.length).toBeGreaterThan(0);
  });
});
