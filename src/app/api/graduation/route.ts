import { NextResponse } from "next/server";
import { getOrCreateGraduationMilestones } from "@/db/graduation";

export async function GET() {
  const rows = getOrCreateGraduationMilestones();
  return NextResponse.json({
    milestones: rows.map((m) => ({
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
  });
}
