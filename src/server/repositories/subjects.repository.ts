import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { PgDatabase, PgExecutor } from "@/db/pg";
import {
  subjectItems,
  subjects,
  type Subject,
  type SubjectItem,
} from "@/db/pg/schema";
import { normalizeVietnameseText } from "@/lib/subjects/normalize";
import type { SubjectDTO } from "@/types/studyflow";
import { listClassBlocksByWorkspace } from "./fixed-blocks.repository";
import { toSubjectItemDTO } from "./subject-items.repository";

const SUBJECT_PALETTE = [
  "#7c3aed",
  "#2563eb",
  "#059669",
  "#d97706",
  "#e11d48",
  "#0891b2",
  "#4f46e5",
];

export type SubjectStatus = "active" | "completed" | "archived";
export type SubjectCategoryGroup =
  | "general"
  | "foundation"
  | "major"
  | "elective";

export interface CreateSubjectInput {
  name: string;
  code?: string | null;
  lecturer?: string | null;
  room?: string | null;
  credits?: number | null;
  semester?: string;
  status?: SubjectStatus;
  finalScore10?: number | null;
  categoryGroup?: SubjectCategoryGroup;
  color?: string;
  notes?: string | null;
  isPublic?: boolean;
}

export interface UpdateSubjectPatch {
  name?: string;
  code?: string | null;
  lecturer?: string | null;
  room?: string | null;
  credits?: number | null;
  semester?: string;
  status?: SubjectStatus;
  finalScore10?: number | null;
  categoryGroup?: SubjectCategoryGroup;
  color?: string;
  notes?: string | null;
  isPublic?: boolean;
}

export async function pickNextSubjectColorInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  preferred?: string
): Promise<string> {
  if (preferred && /^#[0-9a-fA-F]{6}$/.test(preferred)) return preferred;
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(subjects)
    .where(eq(subjects.workspaceId, workspaceId));
  const count = rows[0]?.count ?? 0;
  return SUBJECT_PALETTE[count % SUBJECT_PALETTE.length];
}

export async function listSubjectsByWorkspace(
  db: PgExecutor,
  workspaceId: string
): Promise<Subject[]> {
  return db
    .select()
    .from(subjects)
    .where(eq(subjects.workspaceId, workspaceId))
    .orderBy(asc(subjects.createdAt));
}

export async function listSubjectsWithItemsByWorkspace(
  db: PgExecutor,
  workspaceId: string
): Promise<SubjectDTO[]> {
  const [allSubjects, allItems] = await Promise.all([
    listSubjectsByWorkspace(db, workspaceId),
    db
      .select()
      .from(subjectItems)
      .where(eq(subjectItems.workspaceId, workspaceId))
      .orderBy(desc(subjectItems.capturedAt)),
  ]);

  const itemsBySubject = new Map<string, SubjectItem[]>();
  for (const item of allItems) {
    const list = itemsBySubject.get(item.subjectId) ?? [];
    list.push(item);
    itemsBySubject.set(item.subjectId, list);
  }

  return allSubjects.map((subj) => {
    const list = itemsBySubject.get(subj.id) ?? [];
    return {
      id: subj.id,
      name: subj.name,
      code: subj.code,
      lecturer: subj.lecturer,
      room: subj.room,
      credits: subj.credits,
      semester: subj.semester || "HK1 2026-2027",
      status: subj.status || "active",
      finalScore10: subj.finalScore10 ?? null,
      categoryGroup: subj.categoryGroup || "major",
      color: subj.color,
      notes: subj.notes,
      isPublic: subj.isPublic,
      createdAt: subj.createdAt.getTime(),
      counts: {
        total: list.length,
        bonusPoints: list.filter((i) => i.category === "bonus_point").length,
        photos: list.filter((i) => Boolean(i.assetKey)).length,
      },
      items: list.map(toSubjectItemDTO),
    };
  });
}

export async function getSubjectByIdInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  subjectId: string
): Promise<Subject | null> {
  const rows = await db
    .select()
    .from(subjects)
    .where(
      and(eq(subjects.id, subjectId), eq(subjects.workspaceId, workspaceId))
    )
    .limit(1);

  return rows[0] ?? null;
}

export async function createSubjectInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  userId: string,
  input: CreateSubjectInput
): Promise<Subject> {
  const color = await pickNextSubjectColorInWorkspace(
    db,
    workspaceId,
    input.color
  );

  const status: SubjectStatus =
    input.status ??
    (input.finalScore10 !== null && input.finalScore10 !== undefined
      ? "completed"
      : "active");

  const [created] = await db
    .insert(subjects)
    .values({
      userId,
      workspaceId,
      name: input.name,
      code: input.code ?? null,
      lecturer: input.lecturer ?? null,
      room: input.room ?? null,
      credits: input.credits ?? 3,
      semester: input.semester || "HK1 2026-2027",
      status,
      finalScore10: input.finalScore10 ?? null,
      categoryGroup: input.categoryGroup ?? "major",
      color,
      notes: input.notes ?? null,
      isPublic: input.isPublic ?? false,
    })
    .returning();

  return created;
}

export async function updateSubjectInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  subjectId: string,
  patch: UpdateSubjectPatch
): Promise<Subject | null> {
  const rows = await db
    .update(subjects)
    .set({
      ...patch,
      updatedAt: new Date(),
    })
    .where(
      and(eq(subjects.id, subjectId), eq(subjects.workspaceId, workspaceId))
    )
    .returning();

  return rows[0] ?? null;
}

export async function deleteSubjectInWorkspace(
  db: PgDatabase,
  workspaceId: string,
  subjectId: string
): Promise<{
  deletedId: string;
  assetKeys: string[];
  assets: Array<{ assetKey: string; assetSizeBytes: number | null }>;
} | null> {
  return db.transaction(async (tx) => {
    const existing = await getSubjectByIdInWorkspace(tx, workspaceId, subjectId);
    if (!existing) return null;

    const items = await tx
      .select({
        assetKey: subjectItems.assetKey,
        assetSizeBytes: subjectItems.assetSizeBytes,
      })
      .from(subjectItems)
      .where(
        and(
          eq(subjectItems.workspaceId, workspaceId),
          eq(subjectItems.subjectId, subjectId)
        )
      );

    await tx
      .delete(subjects)
      .where(
        and(eq(subjects.id, subjectId), eq(subjects.workspaceId, workspaceId))
      );

    const assets = items
      .filter((i): i is { assetKey: string; assetSizeBytes: number | null } =>
        Boolean(i.assetKey)
      )
      .map((i) => ({
        assetKey: i.assetKey,
        assetSizeBytes: i.assetSizeBytes,
      }));

    return {
      deletedId: subjectId,
      assetKeys: assets.map((a) => a.assetKey),
      assets,
    };
  });
}

export async function findOrCreateSubjectByNameInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  userId: string,
  rawName: string,
  metadata?: {
    room?: string | null;
    lecturer?: string | null;
    code?: string | null;
  }
): Promise<{ subject: Subject; createdNew: boolean; updatedExisting: boolean }> {
  const cleanedName = rawName.replace(/^(môn|mon)\s+/i, "").trim();
  const targetNorm = normalizeVietnameseText(cleanedName);
  const allSubjects = await listSubjectsByWorkspace(db, workspaceId);

  let matched = allSubjects.find(
    (s) => normalizeVietnameseText(s.name) === targetNorm
  );

  if (!matched && targetNorm.length >= 2) {
    const partialMatches = allSubjects.filter((s) => {
      const sNorm = normalizeVietnameseText(s.name);
      return sNorm.includes(targetNorm) || targetNorm.includes(sNorm);
    });
    if (partialMatches.length === 1) {
      matched = partialMatches[0];
    }
  }

  if (matched) {
    const patch: UpdateSubjectPatch = {};
    if (metadata?.room && metadata.room !== matched.room) {
      patch.room = metadata.room;
    }
    if (metadata?.lecturer && metadata.lecturer !== matched.lecturer) {
      patch.lecturer = metadata.lecturer;
    }
    if (metadata?.code && metadata.code !== matched.code) {
      patch.code = metadata.code;
    }

    if (Object.keys(patch).length > 0) {
      const updated = await updateSubjectInWorkspace(
        db,
        workspaceId,
        matched.id,
        patch
      );
      return {
        subject: updated ?? matched,
        createdNew: false,
        updatedExisting: true,
      };
    }

    return { subject: matched, createdNew: false, updatedExisting: false };
  }

  const created = await createSubjectInWorkspace(db, workspaceId, userId, {
    name: cleanedName || "Môn học chung",
    room: metadata?.room ?? null,
    lecturer: metadata?.lecturer ?? null,
    code: metadata?.code ?? null,
  });

  return { subject: created, createdNew: true, updatedExisting: false };
}

export async function syncSubjectsFromTimetableInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  userId: string
): Promise<{ createdCount: number }> {
  const classBlocks = await listClassBlocksByWorkspace(db, workspaceId);

  let createdCount = 0;
  const seenTitles = new Set<string>();

  for (const b of classBlocks) {
    const clean = b.title.trim();
    const key = clean.toLowerCase();
    if (!clean || seenTitles.has(key)) continue;
    seenTitles.add(key);

    const res = await findOrCreateSubjectByNameInWorkspace(
      db,
      workspaceId,
      userId,
      clean
    );
    if (res.createdNew) createdCount++;
  }

  return { createdCount };
}

export async function archiveSemesterInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  semester: string
): Promise<{ updatedCount: number }> {
  const updated = await db
    .update(subjects)
    .set({
      status: "completed",
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(subjects.workspaceId, workspaceId),
        eq(subjects.semester, semester),
        eq(subjects.status, "active")
      )
    )
    .returning({ id: subjects.id });

  return { updatedCount: updated.length };
}
