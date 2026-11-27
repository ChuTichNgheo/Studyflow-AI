import crypto from "node:crypto";
import { db, getOrCreatePreferences, toSchedulerPreferences } from "./index";
import {
  chatMessages,
  fixedBlocks,
  goals,
  notificationLogs,
  studySessions,
  subjectItems,
  subjects,
  tasks,
} from "./schema";
import { DAY_MS, planTasksDeterministically } from "@/lib/scheduler";

export async function seedDemoDataset(options?: { reset?: boolean }) {
  const now = Date.now();

  if (options?.reset) {
    db.delete(studySessions).run();
    db.delete(tasks).run();
    db.delete(goals).run();
    db.delete(fixedBlocks).run();
    db.delete(chatMessages).run();
    db.delete(notificationLogs).run();
    db.delete(subjectItems).run();
    db.delete(subjects).run();
  }

  const pref = await getOrCreatePreferences();

  // Seed danh sách môn học mẫu nếu chưa có
  const existingSubjects = db.select().from(subjects).all();
  if (existingSubjects.length === 0) {
    const mathId = crypto.randomUUID();
    const introId = crypto.randomUUID();
    const progId = crypto.randomUUID();

    db.insert(subjects)
      .values([
        {
          id: mathId,
          name: "Toán rời rạc",
          code: "MAT102",
          lecturer: "Thầy Nguyễn Văn A",
          room: "C302",
          credits: 3,
          color: "#7c3aed",
          notes: "Lên bảng giải bài tập được +0.5 đến +1 điểm quá trình. Nhớ chụp ảnh bài trên bảng lưu lại để cuối kỳ đối chiếu!",
          createdAt: new Date(now),
        },
        {
          id: introId,
          name: "Nhập môn ngành (LHU)",
          code: "IT101",
          lecturer: "Giảng viên Khoa CNTT",
          room: "B204",
          credits: 3,
          color: "#2563eb",
          notes: "Đồ án cuối môn gồm: Sản phẩm AI (30%), Báo cáo PDF (30%), Thuyết trình (20%), Quản lý nhóm (20%).",
          createdAt: new Date(now),
        },
        {
          id: progId,
          name: "Lập trình cơ bản",
          code: "IT102",
          lecturer: "Cô Trần Thị B",
          room: "Lab A105",
          credits: 4,
          color: "#059669",
          notes: "Thực hành hàng tuần trên phòng máy, chấm trực tiếp bài lab.",
          createdAt: new Date(now),
        },
      ])
      .run();

    db.insert(subjectItems)
      .values([
        {
          id: crypto.randomUUID(),
          subjectId: mathId,
          category: "bonus_point",
          title: "Lên bảng chứng minh mệnh đề tương đương",
          note: "Thầy chấm cộng điểm quá trình buổi thứ 4",
          aiSummary: "Chứng minh bảng chân trị và luật De Morgan — minh chứng điểm cộng môn Toán rời rạc.",
          scoreValue: "+1.0",
          tagsJson: JSON.stringify(["điểm cộng", "lên bảng", "logic", "de morgan"]),
          imagePath: null,
          capturedAt: new Date(now - 2 * DAY_MS),
          createdAt: new Date(now - 2 * DAY_MS),
        },
        {
          id: crypto.randomUUID(),
          subjectId: introId,
          category: "resource",
          title: "Tiêu chí Rubric chấm đồ án CLO 1–4",
          note: "Nhấn mạnh kiến trúc lai Hybrid AI + Deterministic Scheduler (0% trùng lịch).",
          aiSummary: "Ghi chú nhanh các đầu mục bắt buộc để đạt điểm tối đa 4 CLO.",
          scoreValue: null,
          tagsJson: JSON.stringify(["rubric", "clo", "đồ án"]),
          imagePath: null,
          capturedAt: new Date(now - DAY_MS),
          createdAt: new Date(now - DAY_MS),
        },
      ])
      .run();
  }

  const existingBlocks = db.select().from(fixedBlocks).all();
  let seededBlocks = existingBlocks;

  if (existingBlocks.length === 0) {
    const demoFixedBlocks = [
      {
        id: crypto.randomUUID(),
        title: "Nhập môn ngành (LHU)",
        category: "class" as const,
        isRecurring: true,
        dayOfWeek: 1, // Thứ 2
        specificDate: null,
        startTime: "07:30",
        endTime: "10:45",
        source: "manual" as const,
        createdAt: new Date(now),
      },
      {
        id: crypto.randomUUID(),
        title: "Lập trình cơ bản",
        category: "class" as const,
        isRecurring: true,
        dayOfWeek: 3, // Thứ 4
        specificDate: null,
        startTime: "13:00",
        endTime: "16:15",
        source: "manual" as const,
        createdAt: new Date(now),
      },
      {
        id: crypto.randomUUID(),
        title: "Toán rời rạc",
        category: "class" as const,
        isRecurring: true,
        dayOfWeek: 5, // Thứ 6
        specificDate: null,
        startTime: "07:30",
        endTime: "10:45",
        source: "manual" as const,
        createdAt: new Date(now),
      },
      {
        id: crypto.randomUUID(),
        title: "CLB Tin học / Họp nhóm",
        category: "personal" as const,
        isRecurring: true,
        dayOfWeek: 6, // Thứ 7
        specificDate: null,
        startTime: "14:00",
        endTime: "16:30",
        source: "manual" as const,
        createdAt: new Date(now),
      },
    ];

    db.insert(fixedBlocks).values(demoFixedBlocks).run();
    seededBlocks = db.select().from(fixedBlocks).all();
  }

  const existingGoals = db.select().from(goals).all();
  if (existingGoals.length === 0) {
    const goalId = crypto.randomUUID();
    const deadlineAt = now + 14 * DAY_MS;

    db.insert(goals)
      .values({
        id: goalId,
        title: "Thuyết trình đồ án Nhập môn ngành",
        description:
          "Hoàn thiện sản phẩm StudyFlow AI, hồ sơ báo cáo PDF chuẩn LHU và tập duyệt demo trước Hội đồng.",
        deadlineAt: new Date(deadlineAt),
        priority: "high",
        color: "#2563eb",
        status: "active",
        createdAt: new Date(now),
      })
      .run();

    const demoTasks = [
      {
        id: crypto.randomUUID(),
        goalId,
        title: "Khảo sát yêu cầu & vẽ sơ đồ kiến trúc Hybrid AI",
        description: "Chốt ERD 8 bảng, sơ đồ luồng LLM + Deterministic Scheduler.",
        estimatedMinutes: 90,
        orderIndex: 0,
        difficulty: "medium" as const,
        status: "todo" as const,
        createdAt: new Date(now),
      },
      {
        id: crypto.randomUUID(),
        goalId,
        title: "Hoàn thiện Demo sản phẩm & kiểm thử 0% trùng lịch",
        description: "Chạy bộ test tự động, kiểm tra Auto-Reschedule và Web Push.",
        estimatedMinutes: 180,
        orderIndex: 1,
        difficulty: "hard" as const,
        status: "todo" as const,
        createdAt: new Date(now),
      },
      {
        id: crypto.randomUUID(),
        goalId,
        title: "Viết báo cáo học thuật PDF chuẩn LHU (CLO 3)",
        description: "Trình bày cơ sở lý thuyết, kiến trúc hệ thống, kết quả thực nghiệm.",
        estimatedMinutes: 150,
        orderIndex: 2,
        difficulty: "medium" as const,
        status: "todo" as const,
        createdAt: new Date(now),
      },
      {
        id: crypto.randomUUID(),
        goalId,
        title: "Thiết kế Slide & tập duyệt thuyết trình phản biện",
        description: "Luyện demo 5 phút + chuẩn bị bộ câu hỏi phản biện CLO 1.",
        estimatedMinutes: 120,
        orderIndex: 3,
        difficulty: "easy" as const,
        status: "todo" as const,
        createdAt: new Date(now),
      },
    ];

    db.insert(tasks).values(demoTasks).run();

    // Dùng CHÍNH Deterministic Scheduler để xếp lịch dữ liệu mẫu -> bảo đảm 0% trùng lịch!
    const plan = planTasksDeterministically({
      nowMs: now,
      preferences: toSchedulerPreferences(pref),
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
      db.insert(studySessions)
        .values(
          plan.sessions.map((s) => ({
            id: crypto.randomUUID(),
            taskId: s.taskId,
            goalId: s.goalId,
            startAt: new Date(s.startAt),
            endAt: new Date(s.endAt),
            status: "scheduled" as const,
            aiMotivationNote: `Tập trung ${s.durationMinutes} phút cho "${s.taskTitle}" — xong phiên này bạn tiến gần hơn tới mục tiêu thuyết trình!`,
            remindedAt: null,
            rescheduleCount: 0,
            createdAt: new Date(now),
          }))
        )
        .run();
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

  return {
    fixedBlocksCount: seededBlocks.length,
    goalsCount: existingGoals.length,
    tasksCount: db.select().from(tasks).all().length,
    sessionsCount: db.select().from(studySessions).all().length,
    overload: null,
    invariantValid: true,
  };
}

// Cho phép chạy trực tiếp bằng `npm.cmd run db:seed`
const isDirectRun =
  typeof process !== "undefined" &&
  process.argv[1] &&
  process.argv[1].replace(/\\/g, "/").endsWith("src/db/seed.ts");

if (isDirectRun) {
  const shouldReset = process.argv.includes("--reset");
  seedDemoDataset({ reset: shouldReset })
    .then((summary) => {
      console.log("[StudyFlow AI] Seed completed:", JSON.stringify(summary, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error("[StudyFlow AI] Seed failed:", err);
      process.exit(1);
    });
}
