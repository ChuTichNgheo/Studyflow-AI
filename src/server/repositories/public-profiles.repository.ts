import { and, eq, inArray, ne, sql } from "drizzle-orm";
import type { PgExecutor } from "@/db/pg";
import {
  publicProfiles,
  studySessions,
  subjectItems,
  subjects,
  workspaces,
  type PublicProfile,
  type PublicProfileLink,
  type PublicShowcaseConfig,
} from "@/db/pg/schema";
import { conflictError, validationError } from "@/lib/http/errors";
import { isDrlSubjectName } from "@/lib/subjects/drl";
import type {
  PublicProfileTheme,
  PublicProfileVisibility,
  WorkspacePersona,
} from "@/types/studyflow";
import { getPgErrorCode, PG_ERROR_CODES } from "./pg-errors";

export interface UpsertPublicProfileValues {
  slug: string;
  visibility: PublicProfileVisibility;
  displayName: string;
  headline: string | null;
  bio: string | null;
  avatarAssetKey?: string | null;
  publicLinks: PublicProfileLink[];
  theme: PublicProfileTheme;
  showcaseConfig: PublicShowcaseConfig;
  pinEnabled: boolean;
  pinHash: string | null;
  expiresAt: Date | null;
  publishedAt: Date | null;
}

export interface PublicProfileWithWorkspace {
  profile: PublicProfile;
  persona: WorkspacePersona;
  timezone: string;
}

export async function getPublicProfileByWorkspace(
  db: PgExecutor,
  workspaceId: string
): Promise<PublicProfile | null> {
  const rows = await db
    .select()
    .from(publicProfiles)
    .where(eq(publicProfiles.workspaceId, workspaceId))
    .limit(1);

  return rows[0] ?? null;
}

export async function upsertPublicProfileInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  userId: string,
  values: UpsertPublicProfileValues
): Promise<PublicProfile> {
  const now = new Date();

  try {
    const existing = await getPublicProfileByWorkspace(db, workspaceId);

    if (existing) {
      const [updated] = await db
        .update(publicProfiles)
        .set({
          slug: values.slug,
          visibility: values.visibility,
          displayName: values.displayName,
          headline: values.headline,
          bio: values.bio,
          ...(values.avatarAssetKey !== undefined
            ? { avatarAssetKey: values.avatarAssetKey }
            : {}),
          publicLinks: values.publicLinks,
          theme: values.theme,
          showcaseConfig: values.showcaseConfig,
          pinEnabled: values.pinEnabled,
          pinHash: values.pinHash,
          expiresAt: values.expiresAt,
          publishedAt: values.publishedAt,
          updatedAt: now,
        })
        .where(
          and(
            eq(publicProfiles.id, existing.id),
            eq(publicProfiles.workspaceId, workspaceId)
          )
        )
        .returning();

      return updated;
    }

    const [created] = await db
      .insert(publicProfiles)
      .values({
        userId,
        workspaceId,
        slug: values.slug,
        visibility: values.visibility,
        displayName: values.displayName,
        headline: values.headline,
        bio: values.bio,
        avatarAssetKey: values.avatarAssetKey ?? null,
        publicLinks: values.publicLinks,
        theme: values.theme,
        showcaseConfig: values.showcaseConfig,
        pinEnabled: values.pinEnabled,
        pinHash: values.pinHash,
        expiresAt: values.expiresAt,
        publishedAt: values.publishedAt,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return created;
  } catch (error) {
    const pgCode = getPgErrorCode(error);
    if (pgCode === PG_ERROR_CODES.UNIQUE_VIOLATION) {
      throw conflictError(
        `Đường dẫn /p/${values.slug} đã có người sử dụng. Vui lòng chọn slug khác.`
      );
    }
    if (pgCode === PG_ERROR_CODES.CHECK_VIOLATION) {
      throw validationError(
        "Cấu hình hồ sơ công khai vi phạm định dạng (slug hoặc mã PIN không hợp lệ)."
      );
    }
    throw error;
  }
}

export async function updatePublicProfileAvatarInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  avatarAssetKey: string | null
): Promise<PublicProfile | null> {
  const rows = await db
    .update(publicProfiles)
    .set({
      avatarAssetKey,
      updatedAt: new Date(),
    })
    .where(eq(publicProfiles.workspaceId, workspaceId))
    .returning();

  return rows[0] ?? null;
}

/**
 * Looks up a public profile by slug along with non-PII workspace metadata (`persona`, `timezone`).
 * Intentionally does NOT join `users` so `email` / auth metadata is never fetched.
 */
export async function findPublicProfileWithWorkspaceBySlug(
  db: PgExecutor,
  slug: string
): Promise<PublicProfileWithWorkspace | null> {
  const normalizedSlug = slug.trim().toLowerCase();
  if (!normalizedSlug) return null;

  const rows = await db
    .select({
      profile: publicProfiles,
      persona: workspaces.persona,
      timezone: workspaces.timezone,
    })
    .from(publicProfiles)
    .innerJoin(workspaces, eq(publicProfiles.workspaceId, workspaces.id))
    .where(
      and(
        eq(publicProfiles.slug, normalizedSlug),
        ne(publicProfiles.visibility, "private")
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

export async function incrementPublicProfileViewCount(
  db: PgExecutor,
  profileId: string
): Promise<number> {
  const rows = await db
    .update(publicProfiles)
    .set({
      viewCount: sql`${publicProfiles.viewCount} + 1`,
    })
    .where(eq(publicProfiles.id, profileId))
    .returning({ viewCount: publicProfiles.viewCount });

  return rows[0]?.viewCount ?? 0;
}

/**
 * Strict column projection for aggregate study stats (only timestamps of completed sessions).
 */
export async function listCompletedSessionTimesForPublicStats(
  db: PgExecutor,
  workspaceId: string
): Promise<Array<{ startAt: Date; endAt: Date }>> {
  return db
    .select({
      startAt: studySessions.startAt,
      endAt: studySessions.endAt,
    })
    .from(studySessions)
    .where(
      and(
        eq(studySessions.workspaceId, workspaceId),
        eq(studySessions.status, "completed")
      )
    );
}

/**
 * Verifies in Postgres that an asset UUID belongs to an opted-in public `subject_items` proof
 * inside `workspaceId`, and that its parent subject is either `isPublic = true` or the Activities/DRL vault.
 */
export async function findPublicVerifiedProofAssetByUuid(
  db: PgExecutor,
  workspaceId: string,
  assetUuid: string
): Promise<{ assetKey: string; assetMimeType: string | null } | null> {
  const cleanWorkspaceId = workspaceId.trim().toLowerCase();
  const cleanUuid = assetUuid.trim().toLowerCase();

  const candidateKeys = [
    `workspaces/${cleanWorkspaceId}/subjects/${cleanUuid}.webp`,
    `workspaces/${cleanWorkspaceId}/subjects/${cleanUuid}.pdf`,
  ];

  const rows = await db
    .select({
      assetKey: subjectItems.assetKey,
      assetMimeType: subjectItems.assetMimeType,
      subjectName: subjects.name,
      subjectIsPublic: subjects.isPublic,
    })
    .from(subjectItems)
    .innerJoin(
      subjects,
      and(
        eq(subjectItems.workspaceId, subjects.workspaceId),
        eq(subjectItems.subjectId, subjects.id)
      )
    )
    .where(
      and(
        eq(subjectItems.workspaceId, workspaceId),
        eq(subjectItems.isPublic, true),
        inArray(subjectItems.assetKey, candidateKeys)
      )
    )
    .limit(1);

  const row = rows[0];
  if (!row || !row.assetKey) return null;

  if (!row.subjectIsPublic && !isDrlSubjectName(row.subjectName)) {
    return null;
  }

  return {
    assetKey: row.assetKey,
    assetMimeType: row.assetMimeType,
  };
}
