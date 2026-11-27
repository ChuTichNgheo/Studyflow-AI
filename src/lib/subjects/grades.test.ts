import { describe, expect, it } from "vitest";
import { computeSubjectGradeSummary, parseScoreValue } from "./grades";

describe("Subject Grade & Bonus Calculator (5B)", () => {
  it("1. Parse chuẩn các định dạng điểm tiếng Việt (+1, +0,5, 8.5/10, 18/20)", () => {
    expect(parseScoreValue("+1", "bonus_point")?.value).toBe(1);
    expect(parseScoreValue("+0,5đ", "bonus_point")?.value).toBe(0.5);
    expect(parseScoreValue("8.5/10", "exam_score")?.value).toBe(8.5);
    expect(parseScoreValue("18/20", "exam_score")?.value).toBe(9);
    expect(parseScoreValue("7,25 điểm", "exam_score")?.value).toBe(7.25);
    expect(parseScoreValue(null, "bonus_point")).toBeNull();
  });

  it("2. Cộng điểm cộng vào TB bài kiểm tra & tính chính xác điểm thi cuối kỳ (40/60)", () => {
    const summary = computeSubjectGradeSummary(
      [
        { id: "1", title: "Lên bảng tích phân", category: "bonus_point", scoreValue: "+1.0" },
        { id: "2", title: "Lên bảng De Morgan", category: "bonus_point", scoreValue: "+0.5" },
        { id: "3", title: "Kiểm tra giữa kỳ", category: "exam_score", scoreValue: "7.0/10" },
      ],
      { processWeight: 0.4 }
    );

    expect(summary.bonusTotal).toBe(1.5);
    expect(summary.examAverage).toBe(7.0);
    expect(summary.estimatedProcessScore).toBe(8.5);
    // Qua môn 4.0: (4.0 - 8.5 * 0.4) / 0.6 = 0.6 / 0.6 = 1.0
    expect(summary.targets[0].neededFinalScore).toBe(1.0);
    // Khá 7.0: (7.0 - 3.4) / 0.6 = 6.0
    expect(summary.targets[1].neededFinalScore).toBe(6.0);
    // Giỏi 8.5: (8.5 - 3.4) / 0.6 = 8.5
    expect(summary.targets[2].neededFinalScore).toBe(8.5);
    expect(summary.riskLevel).toBe("safe");
  });

  it("3. Cảnh báo nguy cơ rớt môn khi điểm quá trình thấp", () => {
    const summary = computeSubjectGradeSummary(
      [{ id: "e1", title: "Giữa kỳ", category: "exam_score", scoreValue: "2.0" }],
      { processWeight: 0.5 }
    );
    // Qua môn 4.0: (4.0 - 2.0 * 0.5) / 0.5 = 6.0 -> danger
    expect(summary.targets[0].neededFinalScore).toBe(6.0);
    expect(summary.riskLevel).toBe("danger");
    // Giỏi 8.5: (8.5 - 1.0) / 0.5 = 15.0 -> không khả thi (>10)
    expect(summary.targets[2].achievable).toBe(false);
  });
});
