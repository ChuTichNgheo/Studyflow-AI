import { asc, desc } from "drizzle-orm";
import { StudyFlowWorkspace } from "@/components/StudyFlowWorkspace";
import { db, getOrCreatePreferences } from "@/db";
import { getOrCreateGraduationMilestones } from "@/db/graduation";
import {
  chatMessages,
  fixedBlocks,
  goals,
  studySessions,
  subjectItems,
  subjects,
  tasks,
} from "@/db/schema";
import type {
  ChatMessageDTO,
  GraduationMilestoneDTO,
  ScheduleSnapshotDTO,
  SubjectDTO,
  ToolResultDTO,
} from "@/types/studyflow";

export const dynamic = "force-dynamic";

function parseToolMeta(raw: string | null): {
  usedModelId?: string;
  attachedImageUrl?: string | null;
  toolResults?: ToolResultDTO[];
} {
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function parseTags(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export default async function HomePage() {
  const pref = await getOrCreatePreferences();
  const allFixed = db
    .select()
    .from(fixedBlocks)
    .orderBy(asc(fixedBlocks.dayOfWeek), asc(fixedBlocks.startTime))
    .all();
  const allGoals = db
    .select()
    .from(goals)
    .orderBy(asc(goals.deadlineAt))
    .all();
  const allTasks = db
    .select()
    .from(tasks)
    .orderBy(asc(tasks.orderIndex))
    .all();
  const allSessions = db
    .select()
    .from(studySessions)
    .orderBy(asc(studySessions.startAt))
    .all();
  const rawMessages = db
    .select()
    .from(chatMessages)
    .orderBy(asc(chatMessages.createdAt))
    .all();
  const allSubjects = db
    .select()
    .from(subjects)
    .orderBy(asc(subjects.createdAt))
    .all();
  const allSubjectItems = db
    .select()
    .from(subjectItems)
    .orderBy(desc(subjectItems.capturedAt))
    .all();

  const taskMap = new Map(allTasks.map((t) => [t.id, t]));
  const goalMap = new Map(allGoals.map((g) => [g.id, g]));

  const initialSchedule: ScheduleSnapshotDTO = {
    preferences: {
      id: pref.id,
      displayName: pref.displayName,
      timezone: pref.timezone,
      sleepStart: pref.sleepStart,
      sleepEnd: pref.sleepEnd,
      preferredSlots: JSON.parse(pref.preferredSlotsJson),
      defaultSessionMinutes: pref.defaultSessionMinutes,
      maxDailyStudyMinutes: pref.maxDailyStudyMinutes,
      breakMinutes: pref.breakMinutes,
      remindBeforeMinutes: pref.remindBeforeMinutes,
      morningBriefTime: pref.morningBriefTime,
      eveningCheckinTime: pref.eveningCheckinTime,
    },
    fixedBlocks: allFixed.map((b) => ({
      id: b.id,
      title: b.title,
      category: b.category,
      isRecurring: b.isRecurring,
      dayOfWeek: b.dayOfWeek,
      specificDate: b.specificDate,
      startTime: b.startTime,
      endTime: b.endTime,
      source: b.source,
    })),
    goals: allGoals.map((g) => ({
      id: g.id,
      title: g.title,
      description: g.description,
      deadlineAt: g.deadlineAt.getTime(),
      priority: g.priority,
      color: g.color,
      status: g.status,
    })),
    tasks: allTasks.map((t) => ({
      id: t.id,
      goalId: t.goalId,
      title: t.title,
      description: t.description,
      estimatedMinutes: t.estimatedMinutes,
      orderIndex: t.orderIndex,
      difficulty: t.difficulty,
      status: t.status,
    })),
    sessions: allSessions.map((s) => {
      const task = taskMap.get(s.taskId);
      const goal = goalMap.get(s.goalId);
      return {
        id: s.id,
        taskId: s.taskId,
        goalId: s.goalId,
        startAt: s.startAt.getTime(),
        endAt: s.endAt.getTime(),
        status: s.status,
        aiMotivationNote: s.aiMotivationNote,
        rescheduleCount: s.rescheduleCount,
        taskTitle: task?.title ?? "Phiên tự học",
        goalTitle: goal?.title ?? "Mục tiêu",
        goalColor: goal?.color ?? "#2563eb",
        priority: goal?.priority ?? "medium",
      };
    }),
  };

  const initialMessages: ChatMessageDTO[] = rawMessages.map((m) => {
    const meta = parseToolMeta(m.toolCallsJson);
    return {
      id: m.id,
      role: m.role,
      content: m.content,
      createdAt: m.createdAt.getTime(),
      usedModelId: meta.usedModelId ?? null,
      attachedImageUrl: meta.attachedImageUrl ?? null,
      toolResults: meta.toolResults ?? [],
    };
  });

  const itemsBySubject = new Map<string, typeof allSubjectItems>();
  for (const item of allSubjectItems) {
    const list = itemsBySubject.get(item.subjectId) ?? [];
    list.push(item);
    itemsBySubject.set(item.subjectId, list);
  }

  const initialSubjects: SubjectDTO[] = allSubjects.map((subj) => {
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
  });

  const initialMilestones: GraduationMilestoneDTO[] =
    getOrCreateGraduationMilestones().map((m) => ({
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
    }));

  return (
    <StudyFlowWorkspace
      initialSchedule={initialSchedule}
      initialMessages={initialMessages}
      initialSubjects={initialSubjects}
      initialMilestones={initialMilestones}
    />
  );
}
