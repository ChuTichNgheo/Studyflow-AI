/**
 * Phase 8D: AI Portfolio & Xuất CV Thực tập / Tốt nghiệp 4 năm (Zero-Hallucination).
 * - Toàn bộ số liệu (GPA 4.0, tín chỉ, môn học nổi bật, đồ án, ĐRL, Điểm PVCĐ, chứng chỉ)
 *   được gom 100% tất định từ SQLite.
 * - AI (Gemini) chỉ được phép viết đoạn "Mục tiêu nghề nghiệp & Tóm tắt bản thân" dựa đúng
 *   trên sự thật đã cung cấp — TUYỆT ĐỐI không bịa chứng chỉ, điểm số hay dự án không có thật.
 */

import { generateText } from "ai";
import { isApiKeyConfigured, withModelFallback } from "@/lib/ai/provider";
import type { GraduationReadinessSummary } from "./readiness";
import type { DrlSummary } from "@/lib/subjects/drl";
import { score10ToGrade4, type FourYearAcademicSummary } from "@/lib/subjects/gpa";

export interface PortfolioSubjectFact {
  name: string;
  semester: string;
  credits: number;
  finalScore10: number | null;
  letterGrade: string | null;
  bonusCount: number;
}

export interface PortfolioProjectFact {
  title: string;
  description: string | null;
  status: string;
  deadlineDate: string;
}

export interface PortfolioActivityFact {
  title: string;
  points: number;
  dateStr: string | null;
  hasProofPhoto: boolean;
}

export interface GroundedPortfolioFacts {
  studentName: string;
  university: string;
  majorName: string;
  targetRole: string;
  generatedDateVN: string;
  academic: FourYearAcademicSummary;
  drl: DrlSummary;
  readiness: GraduationReadinessSummary;
  highlightedSubjects: PortfolioSubjectFact[];
  projects: PortfolioProjectFact[];
  activities: PortfolioActivityFact[];
  certificates: Array<{
    title: string;
    status: string;
    progressText: string;
  }>;
}

export function buildDefaultProfessionalSummary(
  facts: GroundedPortfolioFacts
): string {
  const gpaClause =
    facts.academic.cumulativeGpa4 !== null
      ? `GPA tích lũy đạt ${facts.academic.cumulativeGpa4.toFixed(2)}/4.0 (${facts.academic.standing})`
      : `đã hoàn thiện nền tảng chuyên ngành và đang tích lũy ${facts.academic.earnedCredits + facts.academic.inProgressCredits} tín chỉ`;
  return `Sinh viên ngành ${facts.majorName} tại ${facts.university}, ${gpaClause}, Điểm Rèn Luyện ${facts.drl.totalScore}/100 (${facts.drl.rank}) và ${facts.readiness.communityService.currentPoints}/${facts.readiness.communityService.targetPoints} điểm KN-PVCĐ. Mong muốn ứng tuyển vị trí ${facts.targetRole} để vận dụng kiến thức nền tảng, tư duy giải quyết vấn đề và tinh thần học hỏi chủ động vào các dự án thực tế.`;
}

export function buildGroundedPortfolioMarkdown(
  facts: GroundedPortfolioFacts,
  professionalSummary?: string | null
): string {
  const lines: string[] = [];

  lines.push(`# ${facts.studentName.toUpperCase()}`);
  lines.push(`**Vị trí ứng tuyển:** ${facts.targetRole}`);
  lines.push(
    `**Đơn vị đào tạo:** ${facts.university} — Ngành ${facts.majorName}`
  );
  lines.push(
    `*Hồ sơ năng lực tự động tổng hợp từ dữ liệu thực tế trên WorkAgent (${facts.generatedDateVN})*`
  );
  lines.push("");

  // 1. Tóm tắt năng lực
  lines.push("## 1. TÓM TẮT NĂNG LỰC & MỤC TIÊU NGHỀ NGHIỆP");
  if (professionalSummary && professionalSummary.trim().length >= 20) {
    lines.push(professionalSummary.trim());
  } else {
    const gpaClause =
      facts.academic.cumulativeGpa4 !== null
        ? `GPA tích lũy đạt **${facts.academic.cumulativeGpa4.toFixed(2)}/4.0 (${facts.academic.standing})**`
        : `đã hoàn thiện nền tảng chuyên ngành và đang tích lũy **${facts.academic.earnedCredits + facts.academic.inProgressCredits} tín chỉ**`;
    lines.push(
      `Sinh viên ngành ${facts.majorName} tại ${facts.university}, ${gpaClause}, Điểm Rèn Luyện **${facts.drl.totalScore}/100 (${facts.drl.rank})** và **${facts.readiness.communityService.currentPoints}/${facts.readiness.communityService.targetPoints} điểm Phục vụ Cộng đồng**. Mong muốn ứng tuyển vị trí **${facts.targetRole}** để vận dụng kiến thức nền tảng, tư duy giải quyết vấn đề và tinh thần học hỏi chủ động vào các dự án thực tế.`
    );
  }
  lines.push("");

  // 2. Học vấn & Kết quả nổi bật
  lines.push("## 2. HỌC VẤN & THÀNH TÍCH HỌC TẬP");
  lines.push(`- **Trường:** ${facts.university} — Ngành ${facts.majorName}`);
  lines.push(
    `- **Tiến độ tín chỉ:** ${facts.academic.earnedCredits}/${facts.academic.targetGraduationCredits} TC đã tích lũy${
      facts.academic.inProgressCredits > 0
        ? ` (+${facts.academic.inProgressCredits} TC đang theo học)`
        : ""
    }`
  );
  if (facts.academic.cumulativeGpa4 !== null) {
    lines.push(
      `- **GPA tích lũy:** **${facts.academic.cumulativeGpa4.toFixed(2)} / 4.00** (Hệ 10: ${facts.academic.cumulativeGpa10?.toFixed(2)}/10 · Xếp loại **${facts.academic.standing}**)`
    );
  }
  lines.push(
    `- **Điểm Rèn Luyện:** **${facts.drl.totalScore}/100 (${facts.drl.rank})** · **Điểm Phục vụ Cộng đồng:** **${facts.readiness.communityService.currentPoints}/${facts.readiness.communityService.targetPoints}**`
  );

  if (facts.highlightedSubjects.length > 0) {
    lines.push("");
    lines.push("### Các môn học tiêu biểu");
    for (const s of facts.highlightedSubjects.slice(0, 8)) {
      const scorePart =
        s.finalScore10 !== null && s.letterGrade
          ? ` — **${s.finalScore10}/10 (${s.letterGrade})**`
          : " — Đang theo học";
      const bonusPart =
        s.bonusCount > 0 ? ` · ${s.bonusCount} lần điểm cộng trên lớp` : "";
      lines.push(
        `- **${s.name}** (${s.semester} · ${s.credits} TC)${scorePart}${bonusPart}`
      );
    }
  }
  lines.push("");

  // 3. Đồ án & Dự án học tập
  lines.push("## 3. ĐỒ ÁN MÔN HỌC & DỰ ÁN THỰC CHIẾN");
  if (facts.projects.length === 0) {
    lines.push(
      "- *Chưa có đồ án/mục tiêu nào được ghi nhận — hãy thêm mục tiêu trên WorkAgent để tự động đưa vào CV.*"
    );
  } else {
    for (const p of facts.projects.slice(0, 8)) {
      const desc = p.description ? `: ${p.description}` : "";
      lines.push(`- **${p.title}** (Mốc ${p.deadlineDate})${desc}`);
    }
  }
  lines.push("");

  // 4. Chứng chỉ & Chuẩn đầu ra
  lines.push("## 4. CHỨNG CHỈ & CHUẨN ĐẦU RA");
  for (const c of facts.certificates) {
    const icon = c.status === "completed" ? "✅" : "⏳";
    lines.push(`- ${icon} **${c.title}:** ${c.progressText}`);
  }
  lines.push("");

  // 5. Hoạt động ngoại khóa & Phục vụ Cộng đồng
  lines.push("## 5. HOẠT ĐỘNG NGOẠI KHÓA & PHỤC VỤ CỘNG ĐỒNG");
  if (facts.activities.length === 0) {
    lines.push(
      `- Điểm Rèn Luyện hiện tại: **${facts.drl.totalScore}/100 (${facts.drl.rank})** · Điểm Phục vụ Cộng đồng: **${facts.readiness.communityService.currentPoints}/${facts.readiness.communityService.targetPoints}**.`
    );
  } else {
    for (const a of facts.activities.slice(0, 10)) {
      const ptsPart = a.points > 0 ? ` (+${a.points} ĐRL)` : "";
      const datePart = a.dateStr ? ` — ${a.dateStr}` : "";
      const proofPart = a.hasProofPhoto ? " · Có minh chứng check-in" : "";
      lines.push(`- **${a.title}**${ptsPart}${datePart}${proofPart}`);
    }
  }
  lines.push("");

  return lines.join("\n");
}

export function buildHighlightedSubjects(
  subjects: Array<{
    name: string;
    semester: string;
    credits: number | null;
    finalScore10: number | null;
    bonusCount: number;
  }>
): PortfolioSubjectFact[] {
  return [...subjects]
    .sort((a, b) => {
      const sa = a.finalScore10 ?? -1;
      const sb = b.finalScore10 ?? -1;
      if (sb !== sa) return sb - sa;
      return b.bonusCount - a.bonusCount;
    })
    .map((s) => ({
      name: s.name,
      semester: s.semester,
      credits: s.credits ?? 3,
      finalScore10: s.finalScore10,
      letterGrade:
        typeof s.finalScore10 === "number"
          ? score10ToGrade4(s.finalScore10).letter
          : null,
      bonusCount: s.bonusCount,
    }));
}

export async function generateGroundedStudentPortfolio(params: {
  facts: GroundedPortfolioFacts;
  useAiPolish?: boolean;
  apiKey?: string;
  keySource?: "managed" | "byok";
}): Promise<{
  markdown: string;
  professionalSummary: string;
  usedModelId: string | null;
  fallbackUsed: boolean;
  usage: { promptTokens: number; completionTokens: number; totalTokens: number };
}> {
  const { facts, useAiPolish = true, apiKey, keySource } = params;
  const fallbackSummary = buildDefaultProfessionalSummary(facts);

  if (!useAiPolish || (!apiKey && !isApiKeyConfigured())) {
    return {
      markdown: buildGroundedPortfolioMarkdown(facts, null),
      professionalSummary: fallbackSummary,
      usedModelId: null,
      fallbackUsed: false,
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
    };
  }

  const factBullets = [
    `Sinh viên: ${facts.studentName}, Trường: ${facts.university}, Ngành: ${facts.majorName}`,
    `Vị trí ứng tuyển: ${facts.targetRole}`,
    facts.academic.cumulativeGpa4 !== null
      ? `GPA tích lũy thật: ${facts.academic.cumulativeGpa4.toFixed(2)}/4.0 (${facts.academic.standing}), đã tích lũy ${facts.academic.earnedCredits}/${facts.academic.targetGraduationCredits} TC`
      : `Đang học ${facts.academic.inProgressCredits} TC, chưa chốt điểm tổng kết kỳ đầu`,
    `ĐRL: ${facts.drl.totalScore}/100 (${facts.drl.rank}), Điểm PVCĐ: ${facts.readiness.communityService.currentPoints}/${facts.readiness.communityService.targetPoints}`,
    `Đồ án thật: ${facts.projects.map((p) => p.title).slice(0, 5).join("; ") || "Chưa ghi nhận"}`,
    `Môn tiêu biểu thật: ${facts.highlightedSubjects.map((s) => `${s.name}${s.finalScore10 !== null ? ` (${s.finalScore10})` : ""}`).slice(0, 5).join("; ") || "Chưa có"}`,
  ].join("\n");

  const { result, usedModelId, fallbackUsed } = await withModelFallback(
    ["primary", "fast", "fallback"],
    async (model, _id, _tier, abortSignal) =>
      generateText({
        model,
        maxRetries: 0,
        abortSignal,
        temperature: 0.45,
        prompt: `Bạn là chuyên gia tuyển dụng CNTT tại Việt Nam. Hãy viết ĐÚNG 1 đoạn văn ngắn (3–4 câu, tối đa 85 từ, tiếng Việt chuyên nghiệp, sắc sảo) làm phần "Tóm tắt năng lực & Mục tiêu nghề nghiệp" trong CV của sinh viên dựa TUYỆT ĐỐI trên dữ liệu thật dưới đây.

QUY TẮC BẮT BUỘC:
- KHÔNG BAO GIỜ bịa thêm công nghệ, chứng chỉ, điểm GPA hay kinh nghiệm không có trong dữ liệu.
- Chỉ trả về đúng 1 đoạn văn thuần, không tiêu đề, không ngoặc kép.

DỮ LIỆU THẬT:
${factBullets}`,
      }),
    { timeoutMs: 12_000, apiKey, keySource }
  );

  const polished = result.text.trim().replace(/^["'“”]+|["'“”]+$/g, "");
  return {
    markdown: buildGroundedPortfolioMarkdown(facts, polished),
    professionalSummary: polished || fallbackSummary,
    usedModelId,
    fallbackUsed,
    usage: {
      promptTokens: result.usage?.promptTokens ?? 0,
      completionTokens: result.usage?.completionTokens ?? 0,
      totalTokens: result.usage?.totalTokens ?? 0,
    },
  };
}
