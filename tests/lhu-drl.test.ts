import { describe, expect, it } from "vitest";
import { inferLhuPvcdPreset } from "@/config/lhu-rules";
import { classifyDrlRank, computeDrlSummary } from "@/lib/subjects/drl";
import { extractCommunityServicePointsFromItems } from "@/lib/graduation/readiness";

describe("LHU Official 3-Section ĐRL & KN-PVCĐ Rules", () => {
  it("classifies all 6 official LHU rank tiers accurately", () => {
    expect(classifyDrlRank(100)).toBe("Xuất sắc");
    expect(classifyDrlRank(90)).toBe("Xuất sắc");
    expect(classifyDrlRank(89.9)).toBe("Tốt");
    expect(classifyDrlRank(80)).toBe("Tốt");
    expect(classifyDrlRank(79.9)).toBe("Khá");
    expect(classifyDrlRank(65)).toBe("Khá");
    expect(classifyDrlRank(64.9)).toBe("Trung bình");
    expect(classifyDrlRank(50)).toBe("Trung bình");
    expect(classifyDrlRank(49.9)).toBe("Yếu");
    expect(classifyDrlRank(35)).toBe("Yếu");
    expect(classifyDrlRank(34.9)).toBe("Kém");
    expect(classifyDrlRank(0)).toBe("Kém");
  });

  it("infers +10 for attendance/seminars and +20 for blood donation/health checkups", () => {
    expect(inferLhuPvcdPreset("Hội thảo kỹ năng viết CV").points).toBe(10);
    expect(inferLhuPvcdPreset("Hiến máu nhân đạo đợt 1").points).toBe(20);
    expect(inferLhuPvcdPreset("Khám sức khỏe cộng đồng tại xã").points).toBe(20);
  });

  it("computes Section I (40) + Section II overflow bonus (max 45) + Section III (0-20) capped at 100", () => {
    // 1 seminar (+10) + 2 blood donations/health checkups (+20 each) = 50 raw KN-PVCD
    // Section II: 40 base + 5 overflow cap = 45; Section I = 40; Section III = 0 => 85 (Tốt)
    const summaryNoSec3 = computeDrlSummary([
      {
        id: "1",
        title: "Hội thảo AI ứng dụng",
        category: "bonus_point",
        scoreValue: null,
        imagePath: "/api/uploads/1.webp",
      },
      {
        id: "2",
        title: "Hiến máu nhân đạo LHU",
        category: "bonus_point",
        scoreValue: null,
        imagePath: "/api/uploads/2.webp",
      },
      {
        id: "3",
        title: "Khám sức khỏe cộng đồng",
        category: "bonus_point",
        scoreValue: "+20 KN-PVCĐ",
        imagePath: null,
      },
    ]);

    expect(summaryNoSec3.section1Score).toBe(40);
    expect(summaryNoSec3.section2RawPvcd).toBe(50);
    expect(summaryNoSec3.section2BaseScore).toBe(40);
    expect(summaryNoSec3.section2OverflowBonus).toBe(5);
    expect(summaryNoSec3.section2Score).toBe(45);
    expect(summaryNoSec3.section3Score).toBe(0);
    expect(summaryNoSec3.totalScore).toBe(85);
    expect(summaryNoSec3.rank).toBe("Tốt");

    // With Section III (+20đ) -> 40 + 45 + 20 = 105 capped at 100 (Xuất sắc)
    const summaryWithSec3 = computeDrlSummary(
      [
        {
          id: "1",
          title: "Hiến máu nhân đạo",
          category: "bonus_point",
          scoreValue: "+20 KN-PVCĐ",
        },
        {
          id: "2",
          title: "Khám sức khỏe cộng đồng",
          category: "bonus_point",
          scoreValue: "+20 KN-PVCĐ",
        },
        {
          id: "3",
          title: "Hội thảo chuyên đề",
          category: "bonus_point",
          scoreValue: "+10 KN-PVCĐ",
        },
      ],
      {
        selfAssessment: {
          noLawViolation: true,
          noSchoolViolation: true,
          section3Option: "class_officer",
          section3Points: 20,
        },
      }
    );

    expect(summaryWithSec3.totalScore).toBe(100);
    expect(summaryWithSec3.rank).toBe("Xuất sắc");
  });

  it("extracts full KN-PVCĐ points automatically for 4N graduation tracker", () => {
    const pts = extractCommunityServicePointsFromItems([
      { title: "Hiến máu nhân đạo", scoreValue: null },
      { title: "Hội thảo khởi nghiệp", scoreValue: null },
      { title: "Tiếp sức mùa thi", scoreValue: "+15 KN-PVCĐ" },
    ]);
    expect(pts).toBe(45); // 20 + 10 + 15
  });
});
