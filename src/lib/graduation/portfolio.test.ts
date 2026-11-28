import { describe, expect, it } from "vitest";
import { computeDrlSummary } from "@/lib/subjects/drl";
import { computeFourYearAcademicSummary } from "@/lib/subjects/gpa";
import {
  buildGroundedPortfolioMarkdown,
  buildHighlightedSubjects,
} from "./portfolio";
import {
  computeGraduationReadiness,
  DEFAULT_LHU_GRADUATION_MILESTONES,
} from "./readiness";

describe("Phase 8D: Grounded 4-Year Portfolio & CV Builder", () => {
  it("generates accurate CV Markdown grounded strictly in real GPA, PVCD, projects and certificates", () => {
    const academic = computeFourYearAcademicSummary([
      {
        id: "s1",
        name: "Nhập môn ngành",
        credits: 3,
        semester: "HK1 2026-2027",
        status: "completed",
        finalScore10: 9.0,
        categoryGroup: "foundation",
      },
      {
        id: "s2",
        name: "Toán rời rạc",
        credits: 3,
        semester: "HK1 2026-2027",
        status: "completed",
        finalScore10: 8.2,
        categoryGroup: "general",
      },
    ]);

    const drl = computeDrlSummary([
      {
        id: "a1",
        title: "Hội thảo AI Ứng dụng LHU",
        category: "bonus_point",
        scoreValue: "+5 ĐRL",
        imagePath: "/api/uploads/a1.jpg",
        capturedAt: Date.UTC(2026, 10, 28, 3, 0),
      },
    ]);

    const milestones = DEFAULT_LHU_GRADUATION_MILESTONES.map((m, i) => ({
      ...m,
      id: `m-${i}`,
      updatedAt: Date.now(),
      ...(m.key === "community_service" ? { currentValue: 45 } : {}),
      ...(m.key === "it_cert" ? { status: "completed" as const, currentValue: 1 } : {}),
    }));

    const readiness = computeGraduationReadiness({
      academic,
      drl,
      milestones,
    });

    const md = buildGroundedPortfolioMarkdown({
      studentName: "Nguyễn Văn A",
      university: "Đại học Lạc Hồng (LHU)",
      majorName: "Công nghệ Thông tin",
      targetRole: "Thực tập sinh Full-stack / AI",
      generatedDateVN: "2026-11-28",
      academic,
      drl,
      readiness,
      highlightedSubjects: buildHighlightedSubjects([
        {
          name: "Nhập môn ngành",
          semester: "HK1 2026-2027",
          credits: 3,
          finalScore10: 9.0,
          bonusCount: 2,
        },
        {
          name: "Toán rời rạc",
          semester: "HK1 2026-2027",
          credits: 3,
          finalScore10: 8.2,
          bonusCount: 1,
        },
      ]),
      projects: [
        {
          title: "StudyFlow AI — Trợ lý Lập kế hoạch Học tập",
          description: "Web App PWA Hybrid AI + Deterministic Scheduler",
          status: "active",
          deadlineDate: "2026-12-10",
        },
      ],
      activities: drl.activities,
      certificates: [
        {
          title: "Tin học chuẩn đầu ra (MOS)",
          status: "completed",
          progressText: "Đã hoàn thành (1/1 chứng chỉ)",
        },
      ],
    });

    expect(md).toContain("NGUYỄN VĂN A");
    expect(md).toContain("3.75 / 4.00");
    expect(md).toContain("45/100");
    expect(md).toContain("StudyFlow AI");
    expect(md).toContain("9/10 (A)");
    expect(md).toContain("✅ **Tin học chuẩn đầu ra (MOS):**");
  });

  it("does not fabricate GPA when no subject has been graded yet", () => {
    const academic = computeFourYearAcademicSummary([
      {
        id: "s1",
        name: "Lập trình cơ bản",
        credits: 4,
        semester: "HK1 2026-2027",
        status: "active",
        finalScore10: null,
        categoryGroup: "major",
      },
    ]);
    const drl = computeDrlSummary([]);
    const readiness = computeGraduationReadiness({
      academic,
      drl,
      milestones: DEFAULT_LHU_GRADUATION_MILESTONES.map((m, i) => ({
        ...m,
        id: `m-${i}`,
        updatedAt: Date.now(),
      })),
    });

    const md = buildGroundedPortfolioMarkdown({
      studentName: "Sinh viên LHU",
      university: "Đại học Lạc Hồng (LHU)",
      majorName: "Công nghệ Thông tin",
      targetRole: "Thực tập sinh CNTT",
      generatedDateVN: "2026-11-28",
      academic,
      drl,
      readiness,
      highlightedSubjects: [],
      projects: [],
      activities: [],
      certificates: [],
    });

    expect(md).not.toContain("/ 4.00");
    expect(md).toContain("0/130 TC");
  });
});
