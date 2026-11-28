import crypto from "node:crypto";
import { db } from "@/db";
import { graduationMilestones, type GraduationMilestone } from "@/db/schema";
import { DEFAULT_LHU_GRADUATION_MILESTONES } from "@/lib/graduation/readiness";

const KEY_ORDER = new Map(
  DEFAULT_LHU_GRADUATION_MILESTONES.map((m, idx) => [m.key, idx])
);

/**
 * Đảm bảo 7 mốc Chuẩn đầu ra 4 năm (bao gồm Điểm Phục vụ Cộng đồng PVCĐ, TOEIC, MOS, GDQP, GDTC, Thực tập, Đồ án TN)
 * luôn tồn tại trong SQLite mà không ghi đè tiến độ sinh viên đã cập nhật.
 */
export function getOrCreateGraduationMilestones(): GraduationMilestone[] {
  const existing = db.select().from(graduationMilestones).all();
  const existingKeys = new Set(existing.map((m) => m.key));

  const now = new Date();
  let insertedAny = false;
  for (const def of DEFAULT_LHU_GRADUATION_MILESTONES) {
    if (existingKeys.has(def.key)) continue;
    db.insert(graduationMilestones)
      .values({
        id: crypto.randomUUID(),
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
      })
      .onConflictDoNothing()
      .run();
    insertedAny = true;
  }

  const all = insertedAny
    ? db.select().from(graduationMilestones).all()
    : existing;

  return all.sort(
    (a, b) => (KEY_ORDER.get(a.key) ?? 99) - (KEY_ORDER.get(b.key) ?? 99)
  );
}
