import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { z } from "zod";
import { db, getOrCreatePreferences } from "@/db";
import { getOrCreateGraduationMilestones } from "@/db/graduation";
import { goals, subjectItems, subjects } from "@/db/schema";
import {
  buildHighlightedSubjects,
  generateGroundedStudentPortfolio,
  type GroundedPortfolioFacts,
} from "@/lib/graduation/portfolio";
import {
  computeGraduationReadiness,
  extractCommunityServicePointsFromItems,
} from "@/lib/graduation/readiness";
import { getVNDateString } from "@/lib/scheduler/timezone";
import { computeDrlSummary, isDrlSubjectName } from "@/lib/subjects/drl";
import { computeFourYearAcademicSummary, DEFAULT_SEMESTERS_4_YEARS } from "@/lib/subjects/gpa";

const portfolioRequestSchema = z.object({
  studentName: z.string().trim().max(80).optional(),
  majorName: z.string().trim().max(100).default("Công nghệ Thông tin"),
  targetRole: z
    .string()
    .trim()
    .max(100)
    .default("Thực tập sinh Full-stack / AI Software Engineer"),
  useAiPolish: z.boolean().default(true),
});

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const parsed = portfolioRequestSchema.safeParse(body);
    const input = parsed.success
      ? parsed.data
      : {
          majorName: "Công nghệ Thông tin",
          targetRole: "Thực tập sinh Full-stack / AI Software Engineer",
          useAiPolish: true,
        };

    const pref = await getOrCreatePreferences();
    const allSubjects = db.select().from(subjects).all();
    const allItems = db.select().from(subjectItems).all();
    const allGoals = db
      .select()
      .from(goals)
      .orderBy(desc(goals.createdAt))
      .all();
    const milestoneRows = getOrCreateGraduationMilestones();

    const drlSubject =
      allSubjects.find((s) => isDrlSubjectName(s.name)) ?? null;
    const drlItems = drlSubject
      ? allItems.filter((i) => i.subjectId === drlSubject.id)
      : [];

    const academicSubjects = allSubjects.filter(
      (s) => !isDrlSubjectName(s.name)
    );

    const academic = computeFourYearAcademicSummary(
      academicSubjects.map((s) => ({
        id: s.id,
        name: s.name,
        credits: s.credits,
        semester: s.semester || DEFAULT_SEMESTERS_4_YEARS[0],
        status: s.status || "active",
        finalScore10: s.finalScore10 ?? null,
        categoryGroup: s.categoryGroup || "major",
      }))
    );

    const drl = computeDrlSummary(
      drlItems.map((i) => ({
        id: i.id,
        title: i.title,
        category: i.category,
        scoreValue: i.scoreValue,
        aiSummary: i.aiSummary,
        note: i.note,
        imagePath: i.imagePath,
        capturedAt: i.capturedAt,
      }))
    );

    const vaultCommunityPoints = extractCommunityServicePointsFromItems(
      drlItems.map((i) => ({
        title: i.title,
        scoreValue: i.scoreValue,
        aiSummary: i.aiSummary,
        note: i.note,
      }))
    );

    const readiness = computeGraduationReadiness({
      academic,
      drl,
      milestones: milestoneRows.map((m) => ({
        id: m.id,
        key: m.key,
        title: m.title,
        category: m.category,
        status: m.status,
        currentValue: m.currentValue,
        targetValue: m.targetValue,
        unit: m.unit,
        targetYear: m.targetYear,
        deadlineDate: m.deadlineDate,
        notes: m.notes,
        updatedAt: m.updatedAt.getTime(),
      })),
      vaultCommunityPoints,
    });

    const bonusCountBySubject = new Map<string, number>();
    for (const item of allItems) {
      if (item.category === "bonus_point") {
        bonusCountBySubject.set(
          item.subjectId,
          (bonusCountBySubject.get(item.subjectId) ?? 0) + 1
        );
      }
    }

    const facts: GroundedPortfolioFacts = {
      studentName: input.studentName?.trim() || pref.displayName || "Sinh viên LHU",
      university: "Đại học Lạc Hồng (LHU)",
      majorName: input.majorName,
      targetRole: input.targetRole,
      generatedDateVN: getVNDateString(Date.now()),
      academic,
      drl,
      readiness,
      highlightedSubjects: buildHighlightedSubjects(
        academicSubjects.map((s) => ({
          name: s.name,
          semester: s.semester || DEFAULT_SEMESTERS_4_YEARS[0],
          credits: s.credits,
          finalScore10: s.finalScore10 ?? null,
          bonusCount: bonusCountBySubject.get(s.id) ?? 0,
        }))
      ),
      projects: allGoals
        .filter((g) => g.status !== "archived")
        .map((g) => ({
          title: g.title,
          description: g.description,
          status: g.status,
          deadlineDate: getVNDateString(g.deadlineAt.getTime()),
        })),
      activities: drl.activities,
      certificates: readiness.milestones
        .filter((m) => m.key !== "community_service")
        .map((m) => ({
          title: m.title,
          status: m.status,
          progressText:
            m.status === "completed"
              ? `Đã hoàn thành (${m.currentValue}/${m.targetValue} ${m.unit})`
              : `${m.currentValue}/${m.targetValue} ${m.unit} (${m.status === "in_progress" ? "Đang thực hiện" : "Dự kiến Năm " + m.targetYear})`,
        })),
    };

    const { markdown, usedModelId } = await generateGroundedStudentPortfolio({
      facts,
      useAiPolish: input.useAiPolish,
    });

    return NextResponse.json({
      ok: true,
      markdown,
      usedModelId,
      stats: {
        subjectsCount: academicSubjects.length,
        projectsCount: facts.projects.length,
        activitiesCount: facts.activities.length,
        gpa4: academic.cumulativeGpa4,
        earnedCredits: academic.earnedCredits,
        drlScore: drl.totalScore,
        pvcdPoints: readiness.communityService.currentPoints,
      },
    });
  } catch (error) {
    console.error("[StudyFlow AI] /api/graduation/portfolio error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tổng hợp CV / Portfolio.",
      },
      { status: 500 }
    );
  }
}
