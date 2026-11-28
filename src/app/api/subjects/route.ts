import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { fixedBlocks, subjectItems, subjects } from "@/db/schema";
import {
  findOrCreateSubjectByName,
  pickSubjectColor,
} from "@/lib/ai/subject-vault";

const createSubjectSchema = z.object({
  action: z
    .enum(["create", "sync_from_timetable", "archive_semester"])
    .default("create"),
  name: z.string().trim().min(1).max(120).optional(),
  code: z.string().trim().max(30).nullable().optional(),
  lecturer: z.string().trim().max(80).nullable().optional(),
  room: z.string().trim().max(50).nullable().optional(),
  credits: z.number().int().min(1).max(15).nullable().optional(),
  semester: z.string().trim().min(2).max(40).optional(),
  status: z.enum(["active", "completed", "archived"]).optional(),
  finalScore10: z.number().min(0).max(10).nullable().optional(),
  categoryGroup: z
    .enum(["general", "foundation", "major", "elective"])
    .optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  notes: z.string().max(500).nullable().optional(),
});

function parseTags(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export async function GET() {
  const allSubjects = db
    .select()
    .from(subjects)
    .orderBy(asc(subjects.createdAt))
    .all();

  const allItems = db
    .select()
    .from(subjectItems)
    .orderBy(desc(subjectItems.capturedAt))
    .all();

  const itemsBySubject = new Map<string, typeof allItems>();
  for (const item of allItems) {
    const list = itemsBySubject.get(item.subjectId) ?? [];
    list.push(item);
    itemsBySubject.set(item.subjectId, list);
  }

  return NextResponse.json({
    subjects: allSubjects.map((subj) => {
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
        createdAt: subj.createdAt.getTime(),
        counts: {
          total: list.length,
          bonusPoints: list.filter((i) => i.category === "bonus_point").length,
          photos: list.filter((i) => Boolean(i.imagePath)).length,
        },
        items: list.map((item) => ({
          id: item.id,
          subjectId: item.subjectId,
          category: item.category,
          title: item.title,
          note: item.note,
          aiSummary: item.aiSummary,
          scoreValue: item.scoreValue,
          tags: parseTags(item.tagsJson),
          imagePath: item.imagePath,
          capturedAt: item.capturedAt.getTime(),
          createdAt: item.createdAt.getTime(),
        })),
      };
    }),
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = createSubjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Thông tin môn học không hợp lệ", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    if (parsed.data.action === "sync_from_timetable") {
      const classBlocks = db
        .select()
        .from(fixedBlocks)
        .where(eq(fixedBlocks.category, "class"))
        .all();

      let createdCount = 0;
      const seenTitles = new Set<string>();
      for (const b of classBlocks) {
        const clean = b.title.trim();
        if (!clean || seenTitles.has(clean.toLowerCase())) continue;
        seenTitles.add(clean.toLowerCase());
        const res = findOrCreateSubjectByName(clean);
        if (res.createdNew) createdCount++;
      }

      return NextResponse.json({
        synced: true,
        createdCount,
        message:
          createdCount > 0
            ? `Đã đồng bộ thêm ${createdCount} môn học mới từ Thời khóa biểu!`
            : "Toàn bộ các môn trong Thời khóa biểu đã có sẵn trong danh sách.",
      });
    }

    if (parsed.data.action === "archive_semester") {
      const targetSemester = parsed.data.semester?.trim();
      if (!targetSemester) {
        return NextResponse.json(
          { error: "Vui lòng chọn học kỳ cần kết thúc." },
          { status: 400 }
        );
      }

      const activeInSemester = db
        .select()
        .from(subjects)
        .where(
          and(eq(subjects.semester, targetSemester), eq(subjects.status, "active"))
        )
        .all();

      for (const s of activeInSemester) {
        db.update(subjects)
          .set({ status: "completed" })
          .where(eq(subjects.id, s.id))
          .run();
      }

      return NextResponse.json({
        archived: true,
        semester: targetSemester,
        updatedCount: activeInSemester.length,
        message:
          activeInSemester.length > 0
            ? `Đã kết thúc ${targetSemester} (${activeInSemester.length} môn chuyển sang Đã hoàn thành — dữ liệu & điểm vẫn được lưu giữ nguyên vẹn!).`
            : `Tất cả môn trong ${targetSemester} đã được đóng gói trước đó.`,
      });
    }

    if (!parsed.data.name) {
      return NextResponse.json(
        { error: "Vui lòng nhập tên môn học." },
        { status: 400 }
      );
    }

    const row = {
      id: crypto.randomUUID(),
      name: parsed.data.name,
      code: parsed.data.code || null,
      lecturer: parsed.data.lecturer || null,
      room: parsed.data.room || null,
      credits: parsed.data.credits ?? 3,
      semester: parsed.data.semester || "HK1 2026-2027",
      status:
        parsed.data.status ||
        (parsed.data.finalScore10 !== null &&
        parsed.data.finalScore10 !== undefined
          ? ("completed" as const)
          : ("active" as const)),
      finalScore10: parsed.data.finalScore10 ?? null,
      categoryGroup: parsed.data.categoryGroup || ("major" as const),
      color: parsed.data.color || pickSubjectColor(),
      notes: parsed.data.notes || null,
      createdAt: new Date(),
    };

    db.insert(subjects).values(row).run();
    return NextResponse.json(
      { subject: { ...row, createdAt: row.createdAt.getTime() } },
      { status: 201 }
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Không thể tạo môn học.",
      },
      { status: 500 }
    );
  }
}
