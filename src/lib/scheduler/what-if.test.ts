import { describe, expect, it } from "vitest";
import { DAY_MS, fromVNDateTime, type ExistingSessionInput, type SchedulerPreferences } from "./index";
import { simulateExternalEventImpact } from "./what-if";

const PREFS: SchedulerPreferences = {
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

describe("What-If Dry-Run External Event Simulator (7A)", () => {
  it("1. Báo 'Đi được' và tính đúng số phiên cần dời khi vẫn còn đủ giờ trống trước deadline", () => {
    const now = fromVNDateTime("2026-11-28", "07:00");
    const deadline = now + 5 * DAY_MS;

    const existing: ExistingSessionInput[] = [
      {
        id: "s1",
        taskId: "t1",
        goalId: "g1",
        taskTitle: "Thiết kế slide đồ án",
        startAt: fromVNDateTime("2026-11-28", "09:00"),
        endAt: fromVNDateTime("2026-11-28", "10:30"),
        status: "scheduled",
      },
    ];

    const res = simulateExternalEventImpact({
      nowMs: now,
      event: {
        title: "Hội thảo AI LHU",
        dateStr: "2026-11-28",
        startTime: "08:00",
        endTime: "11:30",
        location: "Hội trường A301",
      },
      preferences: PREFS,
      fixedBlocks: [],
      allSessions: existing,
      tasks: [
        {
          id: "t1",
          goalId: "g1",
          title: "Thiết kế slide đồ án",
          orderIndex: 0,
          priority: "high",
          difficulty: "medium",
          deadlineAt: deadline,
        },
      ],
    });

    expect(res.canAttendSafely).toBe(true);
    expect(res.invariantValid).toBe(true);
    expect(res.conflictingSessionsCount).toBe(1);
    expect(res.shortfallMinutes).toBe(0);
    expect(res.movedPreview).toHaveLength(1);
  });

  it("2. Cảnh báo quá tải chính xác khi đi sự kiện làm không đủ giờ trước deadline gấp", () => {
    const now = fromVNDateTime("2026-11-28", "13:00");
    // Deadline 18:00 cùng ngày, đang có phiên 4 tiếng (13:30-17:30)
    const tightDeadline = fromVNDateTime("2026-11-28", "18:00");

    const existing: ExistingSessionInput[] = [
      {
        id: "s-tight",
        taskId: "t-tight",
        goalId: "g-tight",
        taskTitle: "Nộp báo cáo gấp",
        startAt: fromVNDateTime("2026-11-28", "13:30"),
        endAt: fromVNDateTime("2026-11-28", "17:30"),
        status: "scheduled",
      },
    ];

    const res = simulateExternalEventImpact({
      nowMs: now,
      event: {
        title: "Sự kiện ngoại khóa",
        dateStr: "2026-11-28",
        startTime: "14:00",
        endTime: "17:00",
      },
      preferences: PREFS,
      fixedBlocks: [],
      allSessions: existing,
      tasks: [
        {
          id: "t-tight",
          goalId: "g-tight",
          title: "Nộp báo cáo gấp",
          orderIndex: 0,
          priority: "high",
          difficulty: "hard",
          deadlineAt: tightDeadline,
        },
      ],
    });

    expect(res.canAttendSafely).toBe(false);
    expect(res.shortfallMinutes).toBeGreaterThan(0);
    expect(res.overload.isOverloaded).toBe(true);
  });
});
