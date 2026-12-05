import { describe, expect, it } from "vitest";
import { CV_TEMPLATES, type CvStructuredPayload } from "@/lib/cv/templates";
import { renderCvTemplateHtml } from "@/lib/cv/render-cv-html";

const MOCK_PAYLOAD: CvStructuredPayload = {
  studentName: 'Nguyễn Văn An <script>alert("xss")</script>',
  university: "Đại học Lạc Hồng (LHU)",
  majorName: "Công nghệ Thông tin",
  targetRole: "Thực tập sinh Full-stack / AI",
  generatedDateVN: "2026-12-04",
  professionalSummary:
    "Sinh viên CNTT Đại học Lạc Hồng với GPA 3.55/4.0 và điểm rèn luyện Xuất sắc.",
  avatarUrl: null,
  publicLinks: [{ label: "GitHub", url: "https://github.com/student-lhu" }],
  gpa4: 3.55,
  gpa10: 8.6,
  standing: "Giỏi",
  earnedCredits: 96,
  inProgressCredits: 15,
  targetGraduationCredits: 130,
  drlScore: 95,
  drlRank: "Xuất sắc",
  pvcdCurrent: 60,
  pvcdTarget: 100,
  highlightedSubjects: [
    {
      name: "Nhập môn ngành CNTT",
      semester: "HK1 2026-2027",
      credits: 3,
      finalScore10: 9.0,
      letterGrade: "A",
      bonusCount: 2,
    },
  ],
  projects: [
    {
      title: "StudyFlow AI — Trợ lý Học tập 0% Trùng Lịch",
      description: "Xây dựng ứng dụng Next.js + Gemini Vision + Deterministic Scheduler.",
      status: "completed",
      deadlineDate: "2026-12-04",
    },
  ],
  activities: [
    {
      title: "Hiến máu nhân đạo LHU",
      points: 20,
      dateStr: "2026-10-15",
      hasProofPhoto: true,
    },
  ],
  certificates: [
    {
      title: "TOEIC 550+",
      status: "completed",
      progressText: "Đã hoàn thành (650/550 điểm TOEIC)",
    },
  ],
};

describe("4 TikTok CV Templates A4 Renderer", () => {
  it("exposes exactly the 4 chosen TikTok templates", () => {
    expect(CV_TEMPLATES.map((t) => t.id)).toEqual([
      "sky-blue-pill",
      "warm-beige-pill",
      "monochrome-capsule",
      "navy-wave-split",
    ]);
  });

  it("renders valid A4 print HTML for all 4 templates and escapes XSS payloads", () => {
    for (const tpl of CV_TEMPLATES) {
      const html = renderCvTemplateHtml(MOCK_PAYLOAD, {
        templateId: tpl.id,
        contact: {
          phone: "0982547304",
          email: "sv@lhu.edu.vn",
          location: "Biên Hòa, Đồng Nai",
        },
        showQr: true,
        qrPayload: {
          svg: "<svg><rect width='10' height='10'/></svg>",
          url: "https://workagent.app/p/nguyen-van-an",
          slug: "nguyen-van-an",
          pinEnabled: false,
        },
      });

      expect(html).toContain("@page { size: A4; margin: 0; }");
      expect(html).toContain("VERIFIED PROOF");
      expect(html).toContain("/p/nguyen-van-an");
      expect(html).not.toContain("<script>alert");
      expect(html).toContain("&lt;script&gt;alert");
    }
  });
});
