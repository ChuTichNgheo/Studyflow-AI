import { getPersonaConfig, slugifyWorkspaceName } from "@/config/personas";
import type { PgExecutor } from "@/db/pg";
import type { PublicProfile, PublicShowcaseConfig } from "@/db/pg/schema";
import {
  hashPinScrypt,
  verifyPublicCvUnlockToken,
} from "@/lib/crypto/pin";
import {
  computeGraduationReadiness,
  computeMilestoneProgressPercent,
  extractCommunityServicePointsFromItems,
} from "@/lib/graduation/readiness";
import { validationError } from "@/lib/http/errors";
import { getVNDateString } from "@/lib/scheduler/timezone";
import { resolveAssetServeUrl } from "@/lib/storage/asset-url";
import { parseWorkspaceAssetKey } from "@/lib/storage/media-validator";
import { getStorageObject } from "@/lib/storage/r2";
import { computeDrlSummary, isDrlSubjectName } from "@/lib/subjects/drl";
import {
  computeFourYearAcademicSummary,
  DEFAULT_SEMESTERS_4_YEARS,
  score10ToGrade4,
} from "@/lib/subjects/gpa";
import type { WorkspaceContext } from "@/server/auth/workspace-context";
import {
  getOrCreateGraduationMilestonesForWorkspace,
  toGraduationMilestoneDTO,
} from "@/server/repositories/graduation.repository";
import { getOrCreatePreferencesForWorkspace } from "@/server/repositories/preferences.repository";
import {
  findPublicProfileWithWorkspaceBySlug,
  findPublicVerifiedProofAssetByUuid,
  getPublicProfileByWorkspace,
  incrementPublicProfileViewCount,
  listCompletedSessionTimesForPublicStats,
  upsertPublicProfileInWorkspace,
} from "@/server/repositories/public-profiles.repository";
import { listSubjectItemsByWorkspace } from "@/server/repositories/subject-items.repository";
import { listSubjectsByWorkspace } from "@/server/repositories/subjects.repository";
import { findOwnedWorkspaceById } from "@/server/repositories/workspaces.repository";
import type {
  PublicPortfolioDTO,
  PublicProfileLinkDTO,
  PublicProfileOwnerDTO,
  PublicProfileTheme,
  PublicProfileVisibility,
  PublicShowcaseConfigDTO,
} from "@/types/studyflow";

export const PUBLIC_SLUG_REGEX = /^[a-z0-9][a-z0-9-]{2,48}[a-z0-9]$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const RESERVED_PUBLIC_SLUGS = new Set([
  "admin",
  "api",
  "app",
  "assets",
  "auth",
  "callback",
  "cron",
  "cv",
  "dashboard",
  "demo",
  "docs",
  "favicon",
  "health",
  "help",
  "icons",
  "login",
  "logout",
  "manifest",
  "new",
  "onboarding",
  "preview",
  "privacy",
  "private",
  "profile",
  "public",
  "robots",
  "settings",
  "signup",
  "sitemap",
  "static",
  "studyflow",
  "support",
  "terms",
  "uploads",
  "workspace",
  "workspaces",
]);

export const DEFAULT_SHOWCASE_CONFIG: PublicShowcaseConfigDTO = {
  showGpa: true,
  showSubjects: true,
  showMilestones: true,
  showStudyStats: true,
  showProofImages: true,
};

export function normalizeShowcaseConfig(
  raw?: PublicShowcaseConfig | null
): PublicShowcaseConfigDTO {
  return {
    showGpa: raw?.showGpa ?? DEFAULT_SHOWCASE_CONFIG.showGpa,
    showSubjects: raw?.showSubjects ?? DEFAULT_SHOWCASE_CONFIG.showSubjects,
    showMilestones:
      raw?.showMilestones ?? DEFAULT_SHOWCASE_CONFIG.showMilestones,
    showStudyStats:
      raw?.showStudyStats ?? DEFAULT_SHOWCASE_CONFIG.showStudyStats,
    showProofImages:
      raw?.showProofImages ?? DEFAULT_SHOWCASE_CONFIG.showProofImages,
  };
}

export function validateAndNormalizePublicSlug(rawSlug: string): string {
  const normalized = rawSlug.trim().toLowerCase();
  if (!PUBLIC_SLUG_REGEX.test(normalized)) {
    throw validationError(
      "Đường dẫn (slug) phải dài 4–50 ký tự, chỉ gồm chữ thường a-z, số 0-9 và dấu gạch ngang (-), không bắt đầu/kết thúc bằng dấu gạch ngang."
    );
  }
  if (normalized.includes("--")) {
    throw validationError("Đường dẫn (slug) không được chứa hai dấu gạch ngang liên tiếp (--).");
  }
  if (RESERVED_PUBLIC_SLUGS.has(normalized)) {
    throw validationError(
      `Đường dẫn "${normalized}" là từ khóa hệ thống. Vui lòng chọn đường dẫn khác.`
    );
  }
  return normalized;
}

export function sanitizePublicLinks(
  links?: Array<{ label: string; url: string }> | null
): PublicProfileLinkDTO[] {
  if (!Array.isArray(links)) return [];

  const result: PublicProfileLinkDTO[] = [];
  for (const item of links.slice(0, 6)) {
    const label = item.label.trim().slice(0, 40);
    const rawUrl = item.url.trim();
    if (!label || !rawUrl) continue;

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      throw validationError(`Liên kết "${label}" không đúng định dạng URL.`);
    }

    if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
      throw validationError(
        `Liên kết "${label}" chỉ được phép dùng giao thức http:// hoặc https://.`
      );
    }

    result.push({
      label,
      url: parsedUrl.toString(),
    });
  }

  return result;
}

function buildSuggestedSlug(displayName: string, workspaceSlug: string, workspaceId: string): string {
  const base = slugifyWorkspaceName(displayName || workspaceSlug, "ho-so")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  const suffix = workspaceId.replace(/-/g, "").slice(0, 4).toLowerCase();
  const combined = `${base.slice(0, 38) || "ho-so"}-${suffix}`;
  if (PUBLIC_SLUG_REGEX.test(combined) && !RESERVED_PUBLIC_SLUGS.has(combined)) {
    return combined;
  }
  return `cv-${workspaceId.replace(/-/g, "").slice(0, 10).toLowerCase()}`;
}

export function toOwnerPublicProfileDTO(
  row: PublicProfile
): PublicProfileOwnerDTO {
  return {
    exists: true,
    slug: row.slug,
    visibility: row.visibility,
    displayName: row.displayName,
    headline: row.headline,
    bio: row.bio,
    avatarUrl: resolveAssetServeUrl(row.avatarAssetKey),
    publicLinks: Array.isArray(row.publicLinks) ? row.publicLinks : [],
    theme: row.theme,
    showcaseConfig: normalizeShowcaseConfig(row.showcaseConfig),
    pinEnabled: row.pinEnabled,
    hasPin: Boolean(row.pinHash),
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    viewCount: row.viewCount,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export interface SaveOwnerPublicProfileInput {
  slug: string;
  visibility: PublicProfileVisibility;
  displayName: string;
  headline?: string | null;
  bio?: string | null;
  publicLinks?: PublicProfileLinkDTO[];
  theme?: PublicProfileTheme;
  showcaseConfig?: Partial<PublicShowcaseConfigDTO>;
  pinEnabled: boolean;
  /** Optional new PIN when enabling or rotating PIN. Leave omitted/empty to keep existing PIN. */
  pin?: string | null;
  expiresAt?: string | null;
}

export async function getOwnerPublicProfileState(
  db: PgExecutor,
  ctx: Pick<WorkspaceContext, "userId" | "workspaceId" | "persona">
): Promise<{
  profile: PublicProfileOwnerDTO;
  curationStats: {
    publicSubjectsCount: number;
    totalSubjectsCount: number;
    publicMilestonesCount: number;
    totalMilestonesCount: number;
    publicProofsCount: number;
    totalProofsCount: number;
  };
}> {
  const [existing, pref, ws, allSubjects, allItems, allMilestones] =
    await Promise.all([
      getPublicProfileByWorkspace(db, ctx.workspaceId),
      getOrCreatePreferencesForWorkspace(db, ctx.workspaceId, ctx.userId),
      findOwnedWorkspaceById(db, ctx.userId, ctx.workspaceId),
      listSubjectsByWorkspace(db, ctx.workspaceId),
      listSubjectItemsByWorkspace(db, ctx.workspaceId),
      getOrCreateGraduationMilestonesForWorkspace(
        db,
        ctx.workspaceId,
        ctx.userId,
        ctx.persona
      ),
    ]);

  const academicSubjects = allSubjects.filter((s) => !isDrlSubjectName(s.name));
  const proofItems = allItems.filter((item) => Boolean(item.assetKey));

  const profile: PublicProfileOwnerDTO = existing
    ? toOwnerPublicProfileDTO(existing)
    : {
        exists: false,
        slug: buildSuggestedSlug(
          pref.displayName,
          ws?.slug ?? "ho-so",
          ctx.workspaceId
        ),
        visibility: "private",
        displayName: pref.displayName || "Người dùng",
        headline: null,
        bio: null,
        avatarUrl: null,
        publicLinks: [],
        theme: "modern",
        showcaseConfig: { ...DEFAULT_SHOWCASE_CONFIG },
        pinEnabled: false,
        hasPin: false,
        expiresAt: null,
        viewCount: 0,
        publishedAt: null,
        updatedAt: null,
      };

  return {
    profile,
    curationStats: {
      publicSubjectsCount: academicSubjects.filter((s) => s.isPublic).length,
      totalSubjectsCount: academicSubjects.length,
      publicMilestonesCount: allMilestones.filter((m) => m.isPublic).length,
      totalMilestonesCount: allMilestones.length,
      publicProofsCount: proofItems.filter((i) => i.isPublic).length,
      totalProofsCount: proofItems.length,
    },
  };
}

export async function saveOwnerPublicProfile(
  db: PgExecutor,
  ctx: Pick<WorkspaceContext, "userId" | "workspaceId">,
  input: SaveOwnerPublicProfileInput
): Promise<PublicProfileOwnerDTO> {
  const slug = validateAndNormalizePublicSlug(input.slug);
  const displayName = input.displayName.trim();
  if (!displayName) {
    throw validationError("Tên hiển thị trên Public CV không được để trống.");
  }

  const publicLinks = sanitizePublicLinks(input.publicLinks ?? []);
  const existing = await getPublicProfileByWorkspace(db, ctx.workspaceId);

  let nextPinHash: string | null = existing?.pinHash ?? null;
  if (!input.pinEnabled) {
    nextPinHash = null;
  } else if (input.pin && input.pin.trim().length > 0) {
    nextPinHash = await hashPinScrypt(input.pin);
  } else if (!existing?.pinHash) {
    throw validationError(
      "Vui lòng nhập mã PIN (4–12 ký tự) khi bật bảo vệ bằng mã PIN."
    );
  }

  let parsedExpiresAt: Date | null = null;
  if (input.expiresAt && input.expiresAt.trim().length > 0) {
    const dt = new Date(input.expiresAt);
    if (Number.isNaN(dt.getTime())) {
      throw validationError("Ngày hết hạn liên kết không hợp lệ.");
    }
    parsedExpiresAt = dt;
  }

  const nextShowcase = normalizeShowcaseConfig({
    ...(existing?.showcaseConfig ?? DEFAULT_SHOWCASE_CONFIG),
    ...(input.showcaseConfig ?? {}),
  });

  const nextPublishedAt =
    input.visibility === "private"
      ? existing?.publishedAt ?? null
      : existing?.publishedAt ?? new Date();

  const saved = await upsertPublicProfileInWorkspace(
    db,
    ctx.workspaceId,
    ctx.userId,
    {
      slug,
      visibility: input.visibility,
      displayName: displayName.slice(0, 100),
      headline: input.headline?.trim() ? input.headline.trim().slice(0, 140) : null,
      bio: input.bio?.trim() ? input.bio.trim().slice(0, 600) : null,
      publicLinks,
      theme: input.theme ?? existing?.theme ?? "modern",
      showcaseConfig: nextShowcase,
      pinEnabled: input.pinEnabled,
      pinHash: nextPinHash,
      expiresAt: parsedExpiresAt,
      publishedAt: nextPublishedAt,
    }
  );

  return toOwnerPublicProfileDTO(saved);
}

export async function ensureDraftPublicProfileForAvatar(
  db: PgExecutor,
  ctx: Pick<WorkspaceContext, "userId" | "workspaceId">,
  avatarAssetKey: string
): Promise<{ profile: PublicProfileOwnerDTO; previousAvatarAssetKey: string | null }> {
  const existing = await getPublicProfileByWorkspace(db, ctx.workspaceId);
  if (existing) {
    const saved = await upsertPublicProfileInWorkspace(
      db,
      ctx.workspaceId,
      ctx.userId,
      {
        slug: existing.slug,
        visibility: existing.visibility,
        displayName: existing.displayName,
        headline: existing.headline,
        bio: existing.bio,
        avatarAssetKey,
        publicLinks: existing.publicLinks,
        theme: existing.theme,
        showcaseConfig: existing.showcaseConfig,
        pinEnabled: existing.pinEnabled,
        pinHash: existing.pinHash,
        expiresAt: existing.expiresAt,
        publishedAt: existing.publishedAt,
      }
    );
    return {
      profile: toOwnerPublicProfileDTO(saved),
      previousAvatarAssetKey: existing.avatarAssetKey ?? null,
    };
  }

  const [pref, ws] = await Promise.all([
    getOrCreatePreferencesForWorkspace(db, ctx.workspaceId, ctx.userId),
    findOwnedWorkspaceById(db, ctx.userId, ctx.workspaceId),
  ]);

  const suggestedSlug = buildSuggestedSlug(
    pref.displayName,
    ws?.slug ?? "ho-so",
    ctx.workspaceId
  );

  const created = await upsertPublicProfileInWorkspace(
    db,
    ctx.workspaceId,
    ctx.userId,
    {
      slug: suggestedSlug,
      visibility: "private",
      displayName: pref.displayName || "Người dùng",
      headline: null,
      bio: null,
      avatarAssetKey,
      publicLinks: [],
      theme: "modern",
      showcaseConfig: { ...DEFAULT_SHOWCASE_CONFIG },
      pinEnabled: false,
      pinHash: null,
      expiresAt: null,
      publishedAt: null,
    }
  );

  return {
    profile: toOwnerPublicProfileDTO(created),
    previousAvatarAssetKey: null,
  };
}

export type PublicPortfolioResolution =
  | { status: "not_found" }
  | {
      status: "pin_required";
      slug: string;
      visibility: "unlisted" | "public";
    }
  | {
      status: "ok";
      visibility: "unlisted" | "public";
      pinProtected: boolean;
      data: PublicPortfolioDTO;
    };

function isExpired(expiresAt: Date | null, nowMs: number): boolean {
  return Boolean(expiresAt && expiresAt.getTime() <= nowMs);
}

/**
 * Resolves a Public CV `/p/[slug]` with full PII Firewall enforcement:
 * - Returns `not_found` for unknown slugs, `private` profiles, or expired links.
 * - Returns `pin_required` (ZERO personal/academic data) when PIN is enabled and cookie is missing/invalid.
 * - Returns Strict Allowlist `PublicPortfolioDTO` when authorized.
 */
export async function resolvePublicPortfolioForVisitor(
  db: PgExecutor,
  rawSlug: string,
  options?: {
    unlockCookieToken?: string | null;
    incrementView?: boolean;
    nowMs?: number;
  }
): Promise<PublicPortfolioResolution> {
  const nowMs = options?.nowMs ?? Date.now();
  const normalizedSlug = rawSlug.trim().toLowerCase();
  if (!PUBLIC_SLUG_REGEX.test(normalizedSlug)) {
    return { status: "not_found" };
  }

  const found = await findPublicProfileWithWorkspaceBySlug(db, normalizedSlug);
  if (!found) {
    return { status: "not_found" };
  }

  const { profile, persona } = found;

  if (profile.visibility === "private" || isExpired(profile.expiresAt, nowMs)) {
    return { status: "not_found" };
  }

  if (profile.pinEnabled) {
    const unlocked = verifyPublicCvUnlockToken(options?.unlockCookieToken, {
      slug: profile.slug,
      pinHash: profile.pinHash,
      nowMs,
    });
    if (!unlocked) {
      return {
        status: "pin_required",
        slug: profile.slug,
        visibility: profile.visibility,
      };
    }
  }

  const showcaseConfig = normalizeShowcaseConfig(profile.showcaseConfig);
  const personaDef = getPersonaConfig(persona);

  const [allSubjects, allItems, allMilestones, completedSessions] =
    await Promise.all([
      listSubjectsByWorkspace(db, profile.workspaceId),
      listSubjectItemsByWorkspace(db, profile.workspaceId),
      getOrCreateGraduationMilestonesForWorkspace(
        db,
        profile.workspaceId,
        profile.userId,
        persona
      ),
      showcaseConfig.showStudyStats
        ? listCompletedSessionTimesForPublicStats(db, profile.workspaceId)
        : Promise.resolve([]),
    ]);

  let viewCount = profile.viewCount;
  if (options?.incrementView) {
    viewCount = await incrementPublicProfileViewCount(db, profile.id).catch(
      () => profile.viewCount
    );
  }

  const drlSubject = allSubjects.find((s) => isDrlSubjectName(s.name)) ?? null;
  const academicSubjects = allSubjects.filter((s) => !isDrlSubjectName(s.name));
  const drlItems = drlSubject
    ? allItems.filter((i) => i.subjectId === drlSubject.id)
    : [];

  // 1. Aggregate Academic KPIs (pure aggregate numbers, zero hidden subject names or notes)
  let academicSummary: PublicPortfolioDTO["academicSummary"] = null;
  if (showcaseConfig.showGpa && personaDef.modules.showGpaTracker) {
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
        imagePath: null,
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
      milestones: allMilestones.map(toGraduationMilestoneDTO),
      vaultCommunityPoints,
    });

    academicSummary = {
      cumulativeGpa4: academic.cumulativeGpa4,
      cumulativeGpa10: academic.cumulativeGpa10,
      standing: academic.standing,
      earnedCredits: academic.earnedCredits,
      inProgressCredits: academic.inProgressCredits,
      targetGraduationCredits: academic.targetGraduationCredits,
      drlScore: drl.totalScore,
      drlRank: drl.rank,
      pvcdCurrent: readiness.communityService.currentPoints,
      pvcdTarget: readiness.communityService.targetPoints,
    };
  }

  // 2. Aggregate Study Proof-of-Work Stats (zero session titles or personal timestamps)
  let studyStats: PublicPortfolioDTO["studyStats"] = null;
  if (showcaseConfig.showStudyStats) {
    let totalMinutes = 0;
    const activeDays = new Set<string>();
    const cutoffMs = nowMs - 30 * 24 * 60 * 60 * 1000;

    for (const sess of completedSessions) {
      const durationMin = Math.max(
        0,
        (sess.endAt.getTime() - sess.startAt.getTime()) / 60_000
      );
      totalMinutes += durationMin;
      if (sess.startAt.getTime() >= cutoffMs) {
        activeDays.add(getVNDateString(sess.startAt.getTime()));
      }
    }

    studyStats = {
      completedSessions: completedSessions.length,
      totalFocusHours: Math.round((totalMinutes / 60) * 10) / 10,
      activeDaysLast30d: activeDays.size,
    };
  }

  // 3. Opt-in Public Subjects / Projects (STRICT ALLOWLIST: no id, no notes, no lecturer, no room)
  const bonusCountBySubject = new Map<string, number>();
  for (const item of allItems) {
    if (item.category === "bonus_point") {
      bonusCountBySubject.set(
        item.subjectId,
        (bonusCountBySubject.get(item.subjectId) ?? 0) + 1
      );
    }
  }

  const publicSubjects: PublicPortfolioDTO["subjects"] = showcaseConfig.showSubjects
    ? academicSubjects
        .filter((s) => s.isPublic)
        .sort((a, b) => (b.finalScore10 ?? -1) - (a.finalScore10 ?? -1))
        .map((s) => ({
          name: s.name,
          code: s.code,
          credits: s.credits,
          semester: s.semester || DEFAULT_SEMESTERS_4_YEARS[0],
          status: s.status || "active",
          finalScore10: s.finalScore10 ?? null,
          letterGrade:
            typeof s.finalScore10 === "number"
              ? score10ToGrade4(s.finalScore10).letter
              : null,
          categoryGroup: s.categoryGroup || "major",
          bonusCount: bonusCountBySubject.get(s.id) ?? 0,
        }))
    : [];

  // 4. Opt-in Public Milestones (STRICT ALLOWLIST: no id, no notes, no deadlineDate)
  const publicMilestones: PublicPortfolioDTO["milestones"] =
    showcaseConfig.showMilestones
      ? allMilestones
          .filter((m) => m.isPublic)
          .map((m) => {
            const dto = toGraduationMilestoneDTO(m);
            return {
              key: m.key,
              title: m.title,
              category: m.category,
              status: m.status,
              currentValue: m.currentValue,
              targetValue: m.targetValue,
              unit: m.unit,
              targetYear: m.targetYear,
              progressPercent: computeMilestoneProgressPercent(dto),
            };
          })
      : [];

  // 5. Opt-in Verified Proof Media (STRICT ALLOWLIST: no id, no note, no aiSummary, no workspaceId)
  const subjectById = new Map(allSubjects.map((s) => [s.id, s]));
  const publicProofs: PublicPortfolioDTO["proofs"] = [];

  if (showcaseConfig.showProofImages) {
    for (const item of allItems) {
      if (!item.isPublic || !item.assetKey) continue;
      const parentSubject = subjectById.get(item.subjectId);
      if (!parentSubject) continue;
      if (!parentSubject.isPublic && !isDrlSubjectName(parentSubject.name)) {
        continue;
      }

      const parsedAsset = parseWorkspaceAssetKey(item.assetKey);
      if (
        !parsedAsset ||
        parsedAsset.workspaceId !== profile.workspaceId.toLowerCase() ||
        parsedAsset.category !== "subjects"
      ) {
        continue;
      }

      publicProofs.push({
        proofToken: parsedAsset.assetUuid,
        title: item.title,
        subjectName: parentSubject.name,
        category: item.category,
        scoreValue: item.scoreValue,
        tags: Array.isArray(item.tags) ? item.tags.map(String).slice(0, 6) : [],
        capturedDate: getVNDateString(item.capturedAt.getTime()),
        imageUrl: `/api/public/cv/${encodeURIComponent(profile.slug)}/assets/${parsedAsset.assetUuid}`,
        contentType: parsedAsset.contentType,
      });
    }
  }

  // Safe avatar URL (never exposes raw R2 assetKey or workspaceId)
  const parsedAvatar = parseWorkspaceAssetKey(profile.avatarAssetKey);
  const safeAvatarUrl =
    parsedAvatar &&
    parsedAvatar.workspaceId === profile.workspaceId.toLowerCase()
      ? `/api/public/cv/${encodeURIComponent(profile.slug)}/assets/avatar`
      : null;

  // Sanitize links defensively on read as well
  const safeLinks: PublicProfileLinkDTO[] = [];
  if (Array.isArray(profile.publicLinks)) {
    for (const l of profile.publicLinks.slice(0, 6)) {
      try {
        const u = new URL(l.url);
        if (u.protocol === "https:" || u.protocol === "http:") {
          safeLinks.push({ label: String(l.label).slice(0, 40), url: u.toString() });
        }
      } catch {
        // Skip invalid stored URL
      }
    }
  }

  const dto: PublicPortfolioDTO = {
    slug: profile.slug,
    persona,
    theme: profile.theme,
    displayName: profile.displayName,
    headline: profile.headline,
    bio: profile.bio,
    avatarUrl: safeAvatarUrl,
    publicLinks: safeLinks,
    publishedAt: profile.publishedAt ? profile.publishedAt.toISOString() : null,
    updatedAt: profile.updatedAt.toISOString(),
    viewCount,
    showcaseConfig,
    academicSummary,
    studyStats,
    subjects: publicSubjects,
    milestones: publicMilestones,
    proofs: publicProofs,
  };

  return {
    status: "ok",
    visibility: profile.visibility,
    pinProtected: profile.pinEnabled,
    data: dto,
  };
}

/**
 * Convenience alias matching SECURITY_TENANCY.md §5 (`getPublicPortfolioDTO(slug)`).
 */
export async function getPublicPortfolioDTO(
  db: PgExecutor,
  slug: string,
  unlockCookieToken?: string | null
): Promise<PublicPortfolioDTO | null> {
  const res = await resolvePublicPortfolioForVisitor(db, slug, {
    unlockCookieToken,
    incrementView: false,
  });
  return res.status === "ok" ? res.data : null;
}

export interface PublicReadableAsset {
  bytes: Uint8Array;
  contentType: string;
  contentLength: number;
  etag?: string;
  visibility: "unlisted" | "public";
  pinProtected: boolean;
}

/**
 * Zero-workspaceId public media proxy reader for `/api/public/cv/[slug]/assets/[token]`.
 * Enforces visibility, expiration, PIN cookie, showcaseConfig, and `isPublic = true`.
 */
export async function readPublicPortfolioAsset(
  db: PgExecutor,
  rawSlug: string,
  rawToken: string,
  unlockCookieToken?: string | null,
  nowMs: number = Date.now()
): Promise<PublicReadableAsset | null> {
  const normalizedSlug = rawSlug.trim().toLowerCase();
  const token = rawToken.trim().toLowerCase();
  if (!PUBLIC_SLUG_REGEX.test(normalizedSlug) || !token) {
    return null;
  }

  const found = await findPublicProfileWithWorkspaceBySlug(db, normalizedSlug);
  if (!found) return null;

  const { profile } = found;
  if (profile.visibility === "private" || isExpired(profile.expiresAt, nowMs)) {
    return null;
  }

  if (profile.pinEnabled) {
    const unlocked = verifyPublicCvUnlockToken(unlockCookieToken, {
      slug: profile.slug,
      pinHash: profile.pinHash,
      nowMs,
    });
    if (!unlocked) return null;
  }

  let resolvedAssetKey: string | null = null;

  if (token === "avatar") {
    const parsedAvatar = parseWorkspaceAssetKey(profile.avatarAssetKey);
    if (
      parsedAvatar &&
      parsedAvatar.workspaceId === profile.workspaceId.toLowerCase()
    ) {
      resolvedAssetKey = parsedAvatar.key;
    }
  } else if (UUID_REGEX.test(token)) {
    const showcase = normalizeShowcaseConfig(profile.showcaseConfig);
    if (!showcase.showProofImages) {
      return null;
    }
    const verifiedProof = await findPublicVerifiedProofAssetByUuid(
      db,
      profile.workspaceId,
      token
    );
    if (verifiedProof) {
      resolvedAssetKey = verifiedProof.assetKey;
    }
  }

  if (!resolvedAssetKey) return null;

  const stored = await getStorageObject(resolvedAssetKey);
  if (!stored) return null;

  return {
    bytes: stored.bytes,
    contentType: stored.contentType,
    contentLength: stored.contentLength,
    etag: stored.etag,
    visibility: profile.visibility,
    pinProtected: profile.pinEnabled,
  };
}
