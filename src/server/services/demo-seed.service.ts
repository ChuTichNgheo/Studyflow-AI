import { eq } from "drizzle-orm";
import type { PgDatabase } from "@/db/pg";
import {
  chatMessages,
  fixedBlocks,
  goals,
  notificationLogs,
  studySessions,
  subjectItems,
  subjects,
  tasks,
} from "@/db/pg/schema";
import { DAY_MS, planTasksDeterministically } from "@/lib/scheduler";
import type { WorkspaceContext } from "@/server/auth/workspace-context";
import { getOrCreateGraduationMilestonesForWorkspace } from "@/server/repositories/graduation.repository";
import { getOrCreatePreferencesForWorkspace } from "@/server/repositories/preferences.repository";
import { createSessionsBatchInWorkspace } from "@/server/repositories/sessions.repository";
import { toPgSchedulerPreferences } from "./schedule.service";

export async function seedDemoDatasetForWorkspace(
  db: PgDatabase,
  ctx: Pick<WorkspaceContext, "workspaceId" | "userId" | "timezone">,
  options?: { reset?: boolean }
) {
  const now = Date.now();
  const nowDate = new Date(now);

  return db.transaction(async (tx) => {
    if (options?.reset) {
      // Strictly scoped to ctx.workspaceId — never touches any other workspace.
      await tx
        .delete(studySessions)
        .where(eq(studySessions.workspaceId, ctx.workspaceId));
      await tx.delete(tasks).where(eq(tasks.workspaceId, ctx.workspaceId));
      await tx.delete(goals).where(eq(goals.workspaceId, ctx.workspaceId));
      await tx
        .delete(fixedBlocks)
        .where(eq(fixedBlocks.workspaceId, ctx.workspaceId));
      await tx
        .delete(chatMessages)
        .where(eq(chatMessages.workspaceId, ctx.workspaceId));
      await tx
        .delete(notificationLogs)
        .where(eq(notificationLogs.workspaceId, ctx.workspaceId));
      await tx
        .delete(subjectItems)
        .where(eq(subjectItems.workspaceId, ctx.workspaceId));
      await tx
        .delete(subjects)
        .where(eq(subjects.workspaceId, ctx.workspaceId));
    }

    const pref = await getOrCreatePreferencesForWorkspace(
      tx,
      ctx.workspaceId,
      ctx.userId
    );
    await getOrCreateGraduationMilestonesForWorkspace(
      tx,
      ctx.workspaceId,
      ctx.userId
    );

    const existingSubjects = await tx
      .select()
      .from(subjects)
      .where(eq(subjects.workspaceId, ctx.workspaceId));

    if (existingSubjects.length === 0) {
      const insertedSubjects = await tx
        .insert(subjects)
        .values([
          {
            userId: ctx.userId,
            workspaceId: ctx.workspaceId,
            name: "Toán rời rạc",
            code: "MAT102",
            lecturer: "Thầy Nguyễn Văn A",
            room: "C302",
            credits: 3,
            color: "#7c3aed",
            notes:
              "Lên bảng giải bài tập được +0.5 đến +1 điểm quá trình. Nhớ chụp ảnh bài trên bảng lưu lại để cuối kỳ đối chiếu!",
            createdAt: nowDate,
            updatedAt: nowDate,
          },
          {
            userId: ctx.userId,
            workspaceId: ctx.workspaceId,
            name: "Nhập môn ngành (LHU)",
            code: "IT101",
            lecturer: "Giảng viên Khoa CNTT",
            room: "B204",
            credits: 3,
            color: "#2563eb",
            notes:
              "Đồ án cuối môn gồm: Sản phẩm AI (30%), Báo cáo PDF (30%), Thuyết trình (20%), Quản lý nhóm (20%).",
            createdAt: nowDate,
            updatedAt: nowDate,
          },
          {
            userId: ctx.userId,
            workspaceId: ctx.workspaceId,
            name: "Lập trình cơ bản",
            code: "IT102",
            lecturer: "Cô Trần Thị B",
            room: "Lab A105",
            credits: 4,
            color: "#059669",
            notes:
              "Thực hành hàng tuần trên phòng máy, chấm trực tiếp bài lab.",
            createdAt: nowDate,
            updatedAt: nowDate,
          },
        ])
        .returning();

      const mathSubj = insertedSubjects[0];
      const introSubj = insertedSubjects[1];

      if (mathSubj && introSubj) {
        await tx.insert(subjectItems).values([
          {
            userId: ctx.userId,
            workspaceId: ctx.workspaceId,
            subjectId: mathSubj.id,
            category: "bonus_point",
            title: "Lên bảng chứng minh mệnh đề tương đương",
            note: "Thầy chấm cộng điểm quá trình buổi thứ 4",
            aiSummary:
              "Chứng minh bảng chân trị và luật De Morgan — minh chứng điểm cộng môn Toán rời rạc.",
            scoreValue: "+1.0",
            tags: ["điểm cộng", "lên bảng", "logic", "de morgan"],
            assetKey: null,
            capturedAt: new Date(now - 2 * DAY_MS),
            createdAt: new Date(now - 2 * DAY_MS),
            updatedAt: new Date(now - 2 * DAY_MS),
          },
          {
            userId: ctx.userId,
            workspaceId: ctx.workspaceId,
            subjectId: introSubj.id,
            category: "resource",
            title: "Tiêu chí Rubric chấm đồ án CLO 1–4",
            note: "Nhấn mạnh kiến trúc lai Hybrid AI + Deterministic Scheduler (0% trùng lịch).",
            aiSummary:
              "Ghi chú nhanh các đầu mục bắt buộc để đạt điểm tối đa 4 CLO.",
            scoreValue: null,
            tags: ["rubric", "clo", "đồ án"],
            assetKey: null,
            capturedAt: new Date(now - DAY_MS),
            createdAt: new Date(now - DAY_MS),
            updatedAt: new Date(now - DAY_MS),
          },
        ]);
      }
    }

    let seededBlocks = await tx
      .select()
      .from(fixedBlocks)
      .where(eq(fixedBlocks.workspaceId, ctx.workspaceId));

    if (seededBlocks.length === 0) {
      seededBlocks = await tx
        .insert(fixedBlocks)
        .values([
          {
            userId: ctx.userId,
            workspaceId: ctx.workspaceId,
            title: "Nhập môn ngành (LHU)",
            category: "class",
            isRecurring: true,
            dayOfWeek: 1,
            specificDate: null,
            startTime: "07:30",
            endTime: "10:45",
            source: "manual",
            createdAt: nowDate,
            updatedAt: nowDate,
          },
          {
            userId: ctx.userId,
            workspaceId: ctx.workspaceId,
            title: "Lập trình cơ bản",
            category: "class",
            isRecurring: true,
            dayOfWeek: 3,
            specificDate: null,
            startTime: "13:00",
            endTime: "16:15",
            source: "manual",
            createdAt: nowDate,
            updatedAt: nowDate,
          },
          {
            userId: ctx.userId,
            workspaceId: ctx.workspaceId,
            title: "Toán rời rạc",
            category: "class",
            isRecurring: true,
            dayOfWeek: 5,
            specificDate: null,
            startTime: "07:30",
            endTime: "10:45",
            source: "manual",
            createdAt: nowDate,
            updatedAt: nowDate,
          },
          {
            userId: ctx.userId,
            workspaceId: ctx.workspaceId,
            title: "CLB Tin học / Họp nhóm",
            category: "personal",
            isRecurring: true,
            dayOfWeek: 6,
            specificDate: null,
            startTime: "14:00",
            endTime: "16:30",
            source: "manual",
            createdAt: nowDate,
            updatedAt: nowDate,
          },
        ])
        .returning();
    }

    const existingGoals = await tx
      .select()
      .from(goals)
      .where(eq(goals.workspaceId, ctx.workspaceId));

    if (existingGoals.length === 0) {
      const deadlineAt = now + 14 * DAY_MS;

      const [createdGoal] = await tx
        .insert(goals)
        .values({
          userId: ctx.userId,
          workspaceId: ctx.workspaceId,
          title: "Thuyết trình đồ án Nhập môn ngành",
          description:
            "Hoàn thiện sản phẩm StudyFlow AI, hồ sơ báo cáo PDF chuẩn LHU và tập duyệt demo trước Hội đồng.",
          deadlineAt: new Date(deadlineAt),
          priority: "high",
          color: "#2563eb",
          status: "active",
          createdAt: nowDate,
          updatedAt: nowDate,
        })
        .returning();

      const demoTasks = await tx
        .insert(tasks)
        .values([
          {
            userId: ctx.userId,
            workspaceId: ctx.workspaceId,
            goalId: createdGoal.id,
            title: "Khảo sát yêu cầu & vẽ sơ đồ kiến trúc Hybrid AI",
            description:
              "Chốt ERD, sơ đồ luồng LLM + Deterministic Scheduler.",
            estimatedMinutes: 90,
            orderIndex: 0,
            difficulty: "medium",
            status: "todo",
            createdAt: nowDate,
            updatedAt: nowDate,
          },
          {
            userId: ctx.userId,
            workspaceId: ctx.workspaceId,
            goalId: createdGoal.id,
            title: "Hoàn thiện Demo sản phẩm & kiểm thử 0% trùng lịch",
            description:
              "Chạy bộ test tự động, kiểm tra Auto-Reschedule và Web Push.",
            estimatedMinutes: 180,
            orderIndex: 1,
            difficulty: "hard",
            status: "todo",
            createdAt: nowDate,
            updatedAt: nowDate,
          },
          {
            userId: ctx.userId,
            workspaceId: ctx.workspaceId,
            goalId: createdGoal.id,
            title: "Viết báo cáo học thuật PDF chuẩn LHU (CLO 3)",
            description:
              "Trình bày cơ sở lý thuyết, kiến trúc hệ thống, kết quả thực nghiệm.",
            estimatedMinutes: 150,
            orderIndex: 2,
            difficulty: "medium",
            status: "todo",
            createdAt: nowDate,
            updatedAt: nowDate,
          },
          {
            userId: ctx.userId,
            workspaceId: ctx.workspaceId,
            goalId: createdGoal.id,
            title: "Thiết kế Slide & tập duyệt thuyết trình phản biện",
            description:
              "Luyện demo 5 phút + chuẩn bị bộ câu hỏi phản biện CLO 1.",
            estimatedMinutes: 120,
            orderIndex: 3,
            difficulty: "easy",
            status: "todo",
            createdAt: nowDate,
            updatedAt: nowDate,
          },
        ])
        .returning();

      const plan = planTasksDeterministically({
        nowMs: now,
        preferences: toPgSchedulerPreferences(pref, ctx.timezone),
        fixedBlocks: seededBlocks,
        existingSessions: [],
        tasks: demoTasks.map((t) => ({
          id: t.id,
          goalId: t.goalId,
          title: t.title,
          remainingMinutes: t.estimatedMinutes,
          orderIndex: t.orderIndex,
          priority: "high",
          difficulty: t.difficulty,
          deadlineAt,
        })),
      });

      if (!plan.invariantCheck.valid) {
        throw new Error(
          `Seed invariant check failed: ${plan.invariantCheck.violations
            .map((v) => v.message)
            .join("; ")}`
        );
      }

      if (plan.sessions.length > 0) {
        await createSessionsBatchInWorkspace(
          tx,
          ctx.workspaceId,
          ctx.userId,
          plan.sessions.map((s) => ({
            taskId: s.taskId,
            goalId: s.goalId,
            startAt: new Date(s.startAt),
            endAt: new Date(s.endAt),
            status: "scheduled",
            aiMotivationNote: `Tập trung ${s.durationMinutes} phút cho "${s.taskTitle}" — xong phiên này bạn tiến gần hơn tới mục tiêu thuyết trình!`,
            remindedAt: null,
            rescheduleCount: 0,
          }))
        );
      }

      return {
        fixedBlocksCount: seededBlocks.length,
        goalsCount: 1,
        tasksCount: demoTasks.length,
        sessionsCount: plan.sessions.length,
        overload: plan.overload,
        invariantValid: plan.invariantCheck.valid,
      };
    }

    const [allTasks, allSessions] = await Promise.all([
      tx.select().from(tasks).where(eq(tasks.workspaceId, ctx.workspaceId)),
      tx
        .select()
        .from(studySessions)
        .where(eq(studySessions.workspaceId, ctx.workspaceId)),
    ]);

    return {
      fixedBlocksCount: seededBlocks.length,
      goalsCount: existingGoals.length,
      tasksCount: allTasks.length,
      sessionsCount: allSessions.length,
      overload: null,
      invariantValid: true,
    };
  });
}
