import { describe, expect, it } from "vitest";
import { computeFourYearAcademicSummary, score10ToGrade4 } from "./gpa";

describe("Deterministic 4-Year GPA & Credits Engine (Phase 8B)", () => {
  it("converts Vietnam/LHU 10-point scores to 4.0 letter grades accurately", () => {
    expect(score10ToGrade4(8.8)).toEqual({ letter: "A", gpa4: 4.0, passed: true });
    expect(score10ToGrade4(8.1)).toEqual({ letter: "B+", gpa4: 3.5, passed: true });
    expect(score10ToGrade4(7.2)).toEqual({ letter: "B", gpa4: 3.0, passed: true });
    expect(score10ToGrade4(5.5)).toEqual({ letter: "C", gpa4: 2.0, passed: true });
    expect(score10ToGrade4(3.8)).toEqual({ letter: "F", gpa4: 0.0, passed: false });
  });

  it("computes credit-weighted cumulative GPA, semester breakdown, and honors target", () => {
    const summary = computeFourYearAcademicSummary(
      [
        {
          id: "s1",
          name: "Nhập môn ngành",
          credits: 3,
          semester: "HK1 2026-2027",
          status: "completed",
          finalScore10: 8.8, // 4.0
          categoryGroup: "foundation",
        },
        {
          id: "s2",
          name: "Toán rời rạc",
          credits: 3,
          semester: "HK1 2026-2027",
          status: "completed",
          finalScore10: 7.2, // 3.0
          categoryGroup: "general",
        },
        {
          id: "s3",
          name: "Lập trình cơ bản",
          credits: 4,
          semester: "HK2 2026-2027",
          status: "active",
          finalScore10: null,
          categoryGroup: "major",
        },
        {
          id: "drl",
          name: "Hoạt động & Điểm rèn luyện",
          credits: null,
          semester: "HK1 2026-2027",
          status: "active",
          finalScore10: null,
          categoryGroup: "elective",
        },
      ],
      { targetGraduationCredits: 130 }
    );

    expect(summary.totalAcademicSubjects).toBe(3); // excludes ĐRL pseudo-subject
    expect(summary.earnedCredits).toBe(6);
    expect(summary.inProgressCredits).toBe(4);
    expect(summary.remainingCreditsToGraduate).toBe(124);
    expect(summary.cumulativeGpa4).toBe(3.5); // (4.0*3 + 3.0*3) / 6
    expect(summary.standing).toBe("Giỏi");
    expect(summary.bySemester).toHaveLength(2);
    expect(summary.byCategoryGroup.foundation.earned).toBe(3);
    expect(summary.byCategoryGroup.major.inProgress).toBe(4);
  });

  it("flags academic probation warning (< 2.0) and failed F subjects for retake", () => {
    const summary = computeFourYearAcademicSummary([
      {
        id: "f1",
        name: "Giải tích 1",
        credits: 3,
        semester: "HK1 2026-2027",
        status: "completed",
        finalScore10: 3.2, // F -> 0.0
        categoryGroup: "general",
      },
      {
        id: "p1",
        name: "Tin học đại cương",
        credits: 3,
        semester: "HK1 2026-2027",
        status: "completed",
        finalScore10: 5.5, // C -> 2.0
        categoryGroup: "general",
      },
    ]);

    expect(summary.cumulativeGpa4).toBe(1.0);
    expect(summary.standing).toBe("Cảnh báo học vụ");
    expect(summary.earnedCredits).toBe(3);
    expect(summary.failedCredits).toBe(3);
    expect(summary.failedSubjectNames).toEqual(["Giải tích 1"]);
    expect(summary.alerts.length).toBeGreaterThanOrEqual(2);
  });
});
