import { eq } from "drizzle-orm";
import { BRAND_CONFIG } from "@/config/brand";
import { sanitizeLhuSelfAssessmentConfig } from "@/config/lhu-rules";
import type { PgDatabase } from "@/db/pg";
import { publicProfiles } from "@/db/pg/schema";
import type { CvStructuredPayload } from "@/lib/cv/templates";
import {
  buildDefaultProfessionalSummary,
  buildGroundedPortfolioMarkdown,
  buildHighlightedSubjects,
  generateGroundedStudentPortfolio,
  type GroundedPortfolioFacts,
} from "@/lib/graduation/portfolio";
import { ApiError } from "@/lib/http/errors";
import {
  computeGraduationReadiness,
  extractCommunityServicePointsFromItems,
} from "@/lib/graduation/readiness";
import { getVNDateString } from "@/lib/scheduler/timezone";
import { resolveAssetServeUrl } from "@/lib/storage/asset-url";
import { computeDrlSummary, isDrlSubjectName } from "@/lib/subjects/drl";
import {
  computeFourYearAcademicSummary,
  DEFAULT_SEMESTERS_4_YEARS,
} from "@/lib/subjects/gpa";
import { listGoalsByWorkspace } from "@/server/repositories/goals.repository";
import {
  getOrCreateGraduationMilestonesForWorkspace,
  toGraduationMilestoneDTO,
} from "@/server/repositories/graduation.repository";
import { getOrCreatePreferencesForWorkspace } from "@/server/repositories/preferences.repository";
import { listSubjectItemsByWorkspace } from "@/server/repositories/subject-items.repository";
import { listSubjectsByWorkspace } from "@/server/repositories/subjects.repository";
import { findOwnedWorkspaceById } from "@/server/repositories/workspaces.repository";
import {
  runGuardedAiExecution,
  type GuardedAiContext,
  type QuotaMetaPayload,
} from "@/server/services/ai-guard.service";

export interface GeneratePortfolioInput {
  studentName?: string;
  majorName: string;
  targetRole: string;
  useAiPolish: boolean;
}

export async function generatePortfolioForWorkspace(
  db: PgDatabase,
  ctx: GuardedAiContext,
  input: GeneratePortfolioInput
) {
  const [pref, allSubjects, allItems, allGoals, milestoneRows, wsRow, pubRows] =
    await Promise.all([
      getOrCreatePreferencesForWorkspace(db, ctx.workspaceId, ctx.userId),
      listSubjectsByWorkspace(db, ctx.workspaceId),
      listSubjectItemsByWorkspace(db, ctx.workspaceId),
      listGoalsByWorkspace(db, ctx.workspaceId),
      getOrCreateGraduationMilestonesForWorkspace(
        db,
        ctx.workspaceId,
        ctx.userId
      ),
      findOwnedWorkspaceById(db, ctx.userId, ctx.workspaceId),
      db
        .select()
        .from(publicProfiles)
        .where(eq(publicProfiles.workspaceId, ctx.workspaceId))
        .limit(1),
    ]);

  const pubProfile = pubRows[0] ?? null;
  const rawDrlMap =
    wsRow?.personaConfig &&
    typeof wsRow.personaConfig === "object" &&
    wsRow.personaConfig.lhuDrlBySemester &&
    typeof wsRow.personaConfig.lhuDrlBySemester === "object"
      ? (wsRow.personaConfig.lhuDrlBySemester as Record<string, unknown>)
      : {};
  const selfAssessment = sanitizeLhuSelfAssessmentConfig(rawDrlMap.default);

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
      tags: Array.isArray(i.tags) ? i.tags.map(String) : [],
      imagePath: resolveAssetServeUrl(i.assetKey),
      capturedAt: i.capturedAt,
    })),
    { selfAssessment }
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
    milestones: milestoneRows.map(toGraduationMilestoneDTO),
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

  const sortedGoals = [...allGoals].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
  );

  const facts: GroundedPortfolioFacts = {
    studentName:
      input.studentName?.trim() || pref.displayName || "Sinh viên LHU",
    university: BRAND_CONFIG.defaultInstitution,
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
    projects: sortedGoals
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
            : `${m.currentValue}/${m.targetValue} ${m.unit} (${
                m.status === "in_progress"
                  ? "Đang thực hiện"
                  : "Dự kiến Năm " + m.targetYear
              })`,
      })),
  };

  let markdown = buildGroundedPortfolioMarkdown(facts, null);
  let professionalSummary = buildDefaultProfessionalSummary(facts);
  let usedModelId: string | null = null;
  let quotaMeta: QuotaMetaPayload | null = null;

  if (input.useAiPolish) {
    try {
      const guarded = await runGuardedAiExecution(db, ctx, {
        actionType: "portfolio_summary",
        quotaBucket: "ai_credits_monthly",
        execute: async (runtime) => {
          const out = await generateGroundedStudentPortfolio({
            facts,
            useAiPolish: true,
            apiKey: runtime.apiKey,
            keySource: runtime.keySource,
          });
          return {
            result: out,
            usedModelId: out.usedModelId ?? "deterministic",
            fallbackUsed: out.fallbackUsed,
          };
        },
      });
      markdown = guarded.result.markdown;
      professionalSummary = guarded.result.professionalSummary;
      usedModelId = guarded.result.usedModelId;
      quotaMeta = guarded.quota;
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === "QUOTA_EXCEEDED" || err.code === "RATE_LIMITED")
      ) {
        throw err;
      }
      // Upstream failure already refunded quota; fall back to deterministic portfolio markdown
      markdown = buildGroundedPortfolioMarkdown(facts, null);
      professionalSummary = buildDefaultProfessionalSummary(facts);
      usedModelId = null;
    }
  }

  const structuredData: CvStructuredPayload = {
    studentName: facts.studentName,
    university: facts.university,
    majorName: facts.majorName,
    targetRole: facts.targetRole,
    generatedDateVN: facts.generatedDateVN,
    professionalSummary,
    avatarUrl: pubProfile?.avatarAssetKey
      ? resolveAssetServeUrl(pubProfile.avatarAssetKey)
      : null,
    publicLinks: Array.isArray(pubProfile?.publicLinks)
      ? pubProfile.publicLinks
      : [],
    gpa4: academic.cumulativeGpa4,
    gpa10: academic.cumulativeGpa10,
    standing: academic.standing,
    earnedCredits: academic.earnedCredits,
    inProgressCredits: academic.inProgressCredits,
    targetGraduationCredits: academic.targetGraduationCredits,
    drlScore: drl.totalScore,
    drlRank: drl.rank,
    pvcdCurrent: readiness.communityService.currentPoints,
    pvcdTarget: readiness.communityService.targetPoints,
    highlightedSubjects: facts.highlightedSubjects,
    projects: facts.projects,
    activities: facts.activities,
    certificates: facts.certificates,
  };

  return {
    markdown,
    structuredData,
    usedModelId,
    quota: quotaMeta,
    stats: {
      subjectsCount: academicSubjects.length,
      projectsCount: facts.projects.length,
      activitiesCount: facts.activities.length,
      gpa4: academic.cumulativeGpa4,
      earnedCredits: academic.earnedCredits,
      drlScore: drl.totalScore,
      pvcdPoints: readiness.communityService.currentPoints,
    },
  };
}
