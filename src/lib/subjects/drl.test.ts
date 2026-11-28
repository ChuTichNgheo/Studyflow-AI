import { describe, expect, it } from "vitest";
import { computeDrlSummary, isDrlSubjectName, parseDrlPoints } from "./drl";

describe("Deterministic ĐRL Tracker Engine (Phase 7B)", () => {
  it("recognizes ĐRL subject names and extracts points accurately", () => {
    expect(isDrlSubjectName("Hoạt động & Điểm rèn luyện")).toBe(true);
    expect(isDrlSubjectName("ĐRL Học kỳ 1")).toBe(true);
    expect(isDrlSubjectName("Toán rời rạc")).toBe(false);

    expect(parseDrlPoints("+5 ĐRL")).toBe(5);
    expect(parseDrlPoints("3.5")).toBe(3.5);
    expect(parseDrlPoints(null, "Hội thảo AI (cộng 5 điểm rèn luyện)")).toBe(5);
    expect(parseDrlPoints(null, "Ghi chú bài giảng bình thường")).toBeNull();
  });

  it("computes total ĐRL score, rank, target gaps, and missing proof count", () => {
    const summary = computeDrlSummary([
      {
        id: "a1",
        title: "Hội thảo AI Ứng dụng LHU",
        category: "bonus_point",
        scoreValue: "+5 ĐRL",
        imagePath: "/api/uploads/checkin1.jpg",
        capturedAt: Date.UTC(2026, 10, 28, 3, 0),
      },
      {
        id: "a2",
        title: "Ngày hội Hiến máu tình nguyện",
        category: "bonus_point",
        scoreValue: "+10 ĐRL",
        imagePath: null,
        capturedAt: Date.UTC(2026, 10, 29, 3, 0),
      },
    ]);

    expect(summary.baseScore).toBe(70);
    expect(summary.earnedPoints).toBe(15);
    expect(summary.totalScore).toBe(85);
    expect(summary.rank).toBe("Tốt");
    expect(summary.pointsToGood).toBe(0);
    expect(summary.pointsToExcellent).toBe(5);
    expect(summary.verifiedProofCount).toBe(1);
    expect(summary.missingProofCount).toBe(1);
  });

  it("caps ĐRL score at 100 and classifies Xuất sắc at >= 90", () => {
    const summary = computeDrlSummary([
      { id: "a1", title: "Tình nguyện mùa hè xanh", category: "bonus_point", scoreValue: "+20 ĐRL", imagePath: "/a.jpg" },
      { id: "a2", title: "Nghiên cứu khoa học", category: "bonus_point", scoreValue: "+15 ĐRL", imagePath: "/b.jpg" },
    ]);

    expect(summary.totalScore).toBe(100);
    expect(summary.rank).toBe("Xuất sắc");
    expect(summary.pointsToExcellent).toBe(0);
  });
});
