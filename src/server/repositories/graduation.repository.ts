import { and, eq } from "drizzle-orm";
import { getPersonaConfig, type PersonaId } from "@/config/personas";
import type { PgExecutor } from "@/db/pg";
import {
  graduationMilestones,
  type GraduationMilestone,
} from "@/db/pg/schema";
import { DEFAULT_LHU_GRADUATION_MILESTONES } from "@/lib/graduation/readiness";
import type { GraduationMilestoneDTO } from "@/types/studyflow";

const KEY_ORDER = new Map(
  DEFAULT_LHU_GRADUATION_MILESTONES.map((m, idx) => [m.key, idx])
);

function buildKeyOrderForPersona(persona: PersonaId): Map<string, number> {
  const seeds = getPersonaConfig(persona).defaultMilestones;
  const map = new Map<string, number>();
  seeds.forEach((m, idx) => map.set(m.key, idx));
  KEY_ORDER.forEach((idx, key) => {
    if (!map.has(key)) map.set(key, 50 + idx);
  });
  return map;
}

export type MilestoneStatus = "not_started" | "in_progress" | "completed";

export interface UpdateGraduationMilestonePatch {
  status?: MilestoneStatus;
  currentValue?: number;
  targetValue?: number;
  unit?: string;
  deadlineDate?: string | null;
  notes?: string | null;
  isPublic?: boolean;
}

export function toGraduationMilestoneDTO(
  row: GraduationMilestone
): GraduationMilestoneDTO {
  return {
    id: row.id,
    key: row.key,
    title: row.title,
    category: row.category,
    status: row.status,
    currentValue: row.currentValue,
    targetValue: row.targetValue,
    unit: row.unit,
    targetYear: row.targetYear,
    deadlineDate: row.deadlineDate,
    notes: row.notes,
    isPublic: row.isPublic,
    updatedAt: row.updatedAt.getTime(),
  };
}

/**
 * Đảm bảo bộ cột mốc mặc định theo Persona (Student: 7 mốc LHU; Educator/Pro/Team: 4 mốc chuyên biệt)
 * luôn tồn tại trong workspace mà không ghi đè tiến độ người dùng đã cập nhật.
 */
export async function getOrCreateGraduationMilestonesForWorkspace(
  db: PgExecutor,
  workspaceId: string,
  userId: string,
  persona: PersonaId = "student"
): Promise<GraduationMilestone[]> {
  const existing = await db
    .select()
    .from(graduationMilestones)
    .where(eq(graduationMilestones.workspaceId, workspaceId));

  const personaSeeds = getPersonaConfig(persona).defaultMilestones;
  const existingKeys = new Set(existing.map((m) => m.key));
  const shouldSeedMissing =
    existing.length === 0 || persona === "student";
  const missingDefs = shouldSeedMissing
    ? personaSeeds.filter((def) => !existingKeys.has(def.key))
    : [];

  let rows = existing;
  if (missingDefs.length > 0) {
    const now = new Date();
    await db
      .insert(graduationMilestones)
      .values(
        missingDefs.map((def) => ({
          userId,
          workspaceId,
          key: def.key,
          title: def.title,
          category: def.category,
          status: def.status,
          currentValue: def.currentValue,
          targetValue: def.targetValue,
          unit: def.unit,
          targetYear: def.targetYear,
          deadlineDate: def.deadlineDate,
          notes: def.notes,
          updatedAt: now,
        }))
      )
      .onConflictDoNothing({
        target: [graduationMilestones.workspaceId, graduationMilestones.key],
      });

    rows = await db
      .select()
      .from(graduationMilestones)
      .where(eq(graduationMilestones.workspaceId, workspaceId));
  }

  const orderMap = buildKeyOrderForPersona(persona);
  return [...rows].sort(
    (a, b) => (orderMap.get(a.key) ?? 99) - (orderMap.get(b.key) ?? 99)
  );
}

/**
 * Khi người dùng đổi Persona (trong lúc Onboarding hoặc trên Workspace chưa có tiến độ),
 * chỉ thay bộ mốc mặc định nếu 100% mốc hiện có chưa bị người dùng chỉnh tiến độ.
 */
export async function reseedUntouchedMilestonesForPersona(
  db: PgExecutor,
  workspaceId: string,
  userId: string,
  nextPersona: PersonaId
): Promise<GraduationMilestone[]> {
  const existing = await db
    .select()
    .from(graduationMilestones)
    .where(eq(graduationMilestones.workspaceId, workspaceId));

  const isUntouched = existing.every(
    (m) => m.currentValue === 0 && m.status !== "completed" && !m.deadlineDate
  );

  if (existing.length > 0 && !isUntouched) {
    const orderMap = buildKeyOrderForPersona(nextPersona);
    return [...existing].sort(
      (a, b) => (orderMap.get(a.key) ?? 99) - (orderMap.get(b.key) ?? 99)
    );
  }

  if (existing.length > 0) {
    await db
      .delete(graduationMilestones)
      .where(eq(graduationMilestones.workspaceId, workspaceId));
  }

  return getOrCreateGraduationMilestonesForWorkspace(
    db,
    workspaceId,
    userId,
    nextPersona
  );
}

export async function getGraduationMilestoneByIdInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  milestoneId: string
): Promise<GraduationMilestone | null> {
  const rows = await db
    .select()
    .from(graduationMilestones)
    .where(
      and(
        eq(graduationMilestones.id, milestoneId),
        eq(graduationMilestones.workspaceId, workspaceId)
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

export async function updateGraduationMilestoneInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  milestoneId: string,
  patch: UpdateGraduationMilestonePatch
): Promise<GraduationMilestone | null> {
  const existing = await getGraduationMilestoneByIdInWorkspace(
    db,
    workspaceId,
    milestoneId
  );
  if (!existing) return null;

  const nextCurrent = patch.currentValue ?? existing.currentValue;
  const nextTarget = patch.targetValue ?? existing.targetValue;
  let nextStatus: MilestoneStatus = patch.status ?? existing.status;

  if (patch.status === undefined && patch.currentValue !== undefined) {
    if (nextCurrent >= nextTarget && nextTarget > 0) {
      nextStatus = "completed";
    } else if (nextCurrent > 0) {
      nextStatus = "in_progress";
    } else {
      nextStatus = "not_started";
    }
  }

  const rows = await db
    .update(graduationMilestones)
    .set({
      ...patch,
      status: nextStatus,
      currentValue: nextCurrent,
      targetValue: nextTarget,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(graduationMilestones.id, milestoneId),
        eq(graduationMilestones.workspaceId, workspaceId)
      )
    )
    .returning();

  return rows[0] ?? null;
}
