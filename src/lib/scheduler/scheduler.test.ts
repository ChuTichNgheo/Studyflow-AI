import { describe, expect, it } from "vitest";
import {
  DAY_MS,
  MINUTE_MS,
  computeFreeSlots,
  computeReschedulePlan,
  expandBusyIntervals,
  fromVNDateTime,
  getVNDateString,
  planTasksDeterministically,
  splitTaskIntoChunks,
  toVNDateParts,
  verifyScheduleInvariants,
  type ExistingSessionInput,
  type FixedBlockInput,
  type SchedulableTask,
  type SchedulerPreferences,
} from "./index";

const DEFAULT_PREFS: SchedulerPreferences = {
  timezone: "Asia/Ho_Chi_Minh",
  sleepStart: "23:00",
  sleepEnd: "06:30",
  preferredSlots: ["evening", "morning", "afternoon"],
  defaultSessionMinutes: 60,
  minSessionMinutes: 30,
  maxSessionMinutes: 90,
  maxDailyStudyMinutes: 180,
  breakMinutes: 15,
};

// Thứ 2, ngày 2026-11-30 08:00 giờ Việt Nam (UTC+7)
const MONDAY_0800 = fromVNDateTime("2026-11-30", "08:00");

const SAMPLE_TKB: FixedBlockInput[] = [
  {
    id: "tkb-1",
    title: "Nhập môn ngành",
    category: "class",
    isRecurring: true,
    dayOfWeek: 1, // Thứ 2
    specificDate: null,
    startTime: "07:30",
    endTime: "11:00",
  },
  {
    id: "tkb-2",
    title: "Lập trình cơ bản",
    category: "class",
    isRecurring: true,
    dayOfWeek: 2, // Thứ 3
    specificDate: null,
    startTime: "13:00",
    endTime: "17:00",
  },
  {
    id: "tkb-3",
    title: "Làm thêm tối Thứ 4",
    category: "work",
    isRecurring: true,
    dayOfWeek: 3, // Thứ 4
    specificDate: null,
    startTime: "18:00",
    endTime: "22:00",
  },
];

describe("Deterministic Scheduler Engine (StudyFlow AI)", () => {
  it("1. Không bao giờ xếp vào giờ ngủ vắt qua nửa đêm (23:00 -> 06:30)", () => {
    const start = fromVNDateTime("2026-11-30", "04:00");
    const end = fromVNDateTime("2026-12-02", "10:00");

    const busy = expandBusyIntervals(start, end, DEFAULT_PREFS, [], []);
    const free = computeFreeSlots(start, end, busy, 30);

    for (const slot of free) {
      const s = toVNDateParts(slot.startAt);
      const e = toVNDateParts(slot.endAt);
      const sMin = s.hour * 60 + s.minute;
      const eMin = e.hour * 60 + e.minute;
      // Mọi khung trống phải nằm hoàn toàn trong [06:30, 23:00]
      expect(sMin).toBeGreaterThanOrEqual(6 * 60 + 30);
      expect(eMin).toBeLessThanOrEqual(23 * 60);
    }
  });

  it("2. Chia nhỏ task dài hợp lý & không để lại mẩu vụn dưới minSessionMinutes", () => {
    expect(splitTaskIntoChunks(180, 60, 30, 90)).toEqual([60, 60, 60]);
    expect(splitTaskIntoChunks(75, 60, 30, 90)).toEqual([75]);
    expect(splitTaskIntoChunks(110, 60, 30, 90)).toEqual([60, 50]);
    expect(splitTaskIntoChunks(80, 60, 30, 75)).toEqual([40, 40]);
    expect(splitTaskIntoChunks(150, 60, 30, 90)).toEqual([60, 90]);
  });

  it("3. Xếp kế hoạch Backward Planning 2 tuần: 0% trùng TKB/ngủ & giữ đúng thứ tự phụ thuộc", () => {
    const deadline = MONDAY_0800 + 14 * DAY_MS;
    const tasks: SchedulableTask[] = [
      {
        id: "t1",
        goalId: "g1",
        title: "Bước 1: Nghiên cứu & thiết kế kiến trúc",
        remainingMinutes: 90,
        orderIndex: 0,
        priority: "high",
        difficulty: "medium",
        deadlineAt: deadline,
      },
      {
        id: "t2",
        goalId: "g1",
        title: "Bước 2: Lập trình lõi hệ thống",
        remainingMinutes: 180,
        orderIndex: 1,
        priority: "high",
        difficulty: "hard",
        deadlineAt: deadline,
      },
      {
        id: "t3",
        goalId: "g1",
        title: "Bước 3: Viết báo cáo PDF",
        remainingMinutes: 120,
        orderIndex: 2,
        priority: "high",
        difficulty: "medium",
        deadlineAt: deadline,
      },
      {
        id: "t4",
        goalId: "g1",
        title: "Bước 4: Làm Slide & tập thuyết trình",
        remainingMinutes: 90,
        orderIndex: 3,
        priority: "high",
        difficulty: "easy",
        deadlineAt: deadline,
      },
    ];

    const result = planTasksDeterministically({
      nowMs: MONDAY_0800,
      preferences: DEFAULT_PREFS,
      fixedBlocks: SAMPLE_TKB,
      existingSessions: [],
      tasks,
    });

    expect(result.invariantCheck.valid).toBe(true);
    expect(result.invariantCheck.violations).toHaveLength(0);
    expect(result.overload.isOverloaded).toBe(false);
    expect(result.stats.totalMinutesScheduled).toBe(480);
    // Phân bổ lành mạnh trên nhiều ngày thay vì dồn hết vào ngày 1
    expect(result.stats.daysUsed).toBeGreaterThanOrEqual(3);

    // Xác minh thứ tự phụ thuộc nghiêm ngặt: t1 < t2 < t3 < t4
    const maxEnd = (taskId: string) =>
      Math.max(...result.sessions.filter((s) => s.taskId === taskId).map((s) => s.endAt));
    const minStart = (taskId: string) =>
      Math.min(...result.sessions.filter((s) => s.taskId === taskId).map((s) => s.startAt));

    expect(maxEnd("t1")).toBeLessThanOrEqual(minStart("t2"));
    expect(maxEnd("t2")).toBeLessThanOrEqual(minStart("t3"));
    expect(maxEnd("t3")).toBeLessThanOrEqual(minStart("t4"));
  });

  it("4. Cảnh báo quá tải (Overload Guard): tính chính xác số phút thiếu & không xếp bừa quá deadline", () => {
    // Chỉ còn từ 18:00 -> 23:00 cùng ngày (tối đa 300 phút, có nghỉ 15p giữa các phiên)
    const now = fromVNDateTime("2026-11-30", "18:00");
    const tightDeadline = fromVNDateTime("2026-11-30", "23:00");

    const tasks: SchedulableTask[] = [
      {
        id: "overload-1",
        goalId: "g-urgent",
        title: "Ôn thi cấp tốc 8 tiếng trong 1 buổi tối",
        remainingMinutes: 480,
        orderIndex: 0,
        priority: "high",
        difficulty: "hard",
        deadlineAt: tightDeadline,
      },
    ];

    const result = planTasksDeterministically({
      nowMs: now,
      preferences: DEFAULT_PREFS,
      fixedBlocks: [],
      existingSessions: [],
      tasks,
    });

    expect(result.invariantCheck.valid).toBe(true);
    expect(result.overload.isOverloaded).toBe(true);
    expect(result.overload.shortfallMinutes).toBeGreaterThan(0);
    expect(
      result.overload.totalScheduledMinutes + result.overload.shortfallMinutes
    ).toBe(480);
    expect(result.overload.affectedTasks).toHaveLength(1);
    expect(result.overload.suggestions.length).toBeGreaterThan(0);
    // Tuyệt đối không có phiên nào vượt quá deadline 23:00
    for (const s of result.sessions) {
      expect(s.endAt).toBeLessThanOrEqual(tightDeadline);
    }
  });

  it("5. Auto-Reschedule 1 chạm ('Tối nay bận 18:00-23:00'): tự dời sang ngày sau không trùng lịch", () => {
    const deadline = MONDAY_0800 + 7 * DAY_MS;
    const taskMeta = [
      {
        id: "r1",
        goalId: "g-resched",
        title: "Code giao diện lịch",
        orderIndex: 0,
        priority: "high" as const,
        difficulty: "hard" as const,
        deadlineAt: deadline,
      },
      {
        id: "r2",
        goalId: "g-resched",
        title: "Viết test tự động",
        orderIndex: 1,
        priority: "high" as const,
        difficulty: "medium" as const,
        deadlineAt: deadline,
      },
    ];

    // Giả lập lịch đang có 2 phiên vào tối Thứ 2 (19:00-20:00 và 20:15-21:15)
    const initialSessions: ExistingSessionInput[] = [
      {
        id: "s-old-1",
        taskId: "r1",
        goalId: "g-resched",
        taskTitle: "Code giao diện lịch",
        startAt: fromVNDateTime("2026-11-30", "19:00"),
        endAt: fromVNDateTime("2026-11-30", "20:00"),
        status: "scheduled",
      },
      {
        id: "s-old-2",
        taskId: "r2",
        goalId: "g-resched",
        taskTitle: "Viết test tự động",
        startAt: fromVNDateTime("2026-11-30", "20:15"),
        endAt: fromVNDateTime("2026-11-30", "21:15"),
        status: "scheduled",
      },
    ];

    // Sinh viên báo: "Tối nay 18:00-23:00 mình bận/mệt không học nổi"
    const updatedFixed: FixedBlockInput[] = [
      ...SAMPLE_TKB,
      {
        id: "busy-tonight",
        title: "Nghỉ / Bận đột xuất tối nay",
        category: "busy_once",
        isRecurring: false,
        dayOfWeek: null,
        specificDate: "2026-11-30",
        startTime: "18:00",
        endTime: "23:00",
      },
    ];

    const resched = computeReschedulePlan({
      nowMs: fromVNDateTime("2026-11-30", "17:30"),
      mode: "affected_only",
      preferences: DEFAULT_PREFS,
      fixedBlocks: updatedFixed,
      allSessions: initialSessions,
      tasks: taskMeta,
    });

    expect(resched.invariantCheck.valid).toBe(true);
    expect(resched.overload.isOverloaded).toBe(false);
    expect(resched.cancelledSessionIds).toEqual(["s-old-1", "s-old-2"]);
    expect(resched.newSessions).toHaveLength(2);
    expect(resched.changes).toHaveLength(2);

    // Không có phiên mới nào nằm trong tối 2026-11-30 (đã bận 18:00-23:00)
    for (const ns of resched.newSessions) {
      expect(getVNDateString(ns.startAt)).not.toBe("2026-11-30");
    }

    // Thứ tự phụ thuộc r1 -> r2 vẫn giữ nguyên
    const newR1 = resched.newSessions.find((s) => s.taskId === "r1")!;
    const newR2 = resched.newSessions.find((s) => s.taskId === "r2")!;
    expect(newR1.endAt).toBeLessThanOrEqual(newR2.startAt);
  });

  it("6. Stress Test 60 kịch bản ngẫu nhiên (Minh chứng CLO 3): 0% trùng lịch, 0 vi phạm bất biến", () => {
    // PRNG tuyến tính tất định (seeded) để kết quả test tái lặp 100%
    let seed = 20261127;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    const randInt = (min: number, max: number) =>
      Math.floor(rand() * (max - min + 1)) + min;

    let totalSessionsVerified = 0;

    for (let trial = 0; trial < 60; trial++) {
      // Sinh ngẫu nhiên 3-7 môn TKB cố định
      const blocks: FixedBlockInput[] = [];
      const blockCount = randInt(3, 7);
      for (let b = 0; b < blockCount; b++) {
        const startHour = randInt(7, 19);
        const durHour = randInt(1, 3);
        const startTime = `${String(startHour).padStart(2, "0")}:00`;
        const endTime = `${String(Math.min(22, startHour + durHour)).padStart(2, "0")}:00`;
        blocks.push({
          id: `b-${trial}-${b}`,
          title: `Môn ${b + 1}`,
          category: "class",
          isRecurring: true,
          dayOfWeek: randInt(0, 6),
          specificDate: null,
          startTime,
          endTime,
        });
      }

      // Sinh ngẫu nhiên 1-3 mục tiêu, mỗi mục tiêu 2-4 task phụ thuộc
      const tasks: SchedulableTask[] = [];
      const goalCount = randInt(1, 3);
      for (let g = 0; g < goalCount; g++) {
        const deadlineDays = randInt(2, 14);
        const deadlineAt = MONDAY_0800 + deadlineDays * DAY_MS;
        const priorities = ["high", "medium", "low"] as const;
        const diffs = ["easy", "medium", "hard"] as const;
        const priority = priorities[randInt(0, 2)];
        const taskCount = randInt(2, 4);

        for (let t = 0; t < taskCount; t++) {
          tasks.push({
            id: `trial-${trial}-g${g}-t${t}`,
            goalId: `trial-${trial}-g${g}`,
            title: `Task ${g}.${t}`,
            remainingMinutes: randInt(1, 4) * 45,
            orderIndex: t,
            priority,
            difficulty: diffs[randInt(0, 2)],
            deadlineAt,
          });
        }
      }

      const plan = planTasksDeterministically({
        nowMs: MONDAY_0800 + randInt(0, 12) * 30 * MINUTE_MS,
        preferences: DEFAULT_PREFS,
        fixedBlocks: blocks,
        existingSessions: [],
        tasks,
      });

      const independentVerify = verifyScheduleInvariants(
        plan.sessions,
        tasks,
        blocks,
        [],
        DEFAULT_PREFS
      );

      expect(plan.invariantCheck.valid).toBe(true);
      expect(independentVerify.valid).toBe(true);
      expect(independentVerify.violations).toHaveLength(0);
      totalSessionsVerified += plan.sessions.length;
    }

    expect(totalSessionsVerified).toBeGreaterThan(100);
  });
});
