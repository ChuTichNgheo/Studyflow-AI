import { describe, expect, it } from "vitest";
import { fromVNDateTime } from "@/lib/scheduler/timezone";
import {
  buildEventPrepContext,
  findUpcomingCampusEventsInWindow,
  isCampusOrDrlEventTitle,
} from "./event-prep";

describe("Proactive Campus Event Prep (Phase 7B)", () => {
  it("finds one-off campus events starting in ~30 minutes and ignores recurring classes", () => {
    const nowMs = fromVNDateTime("2026-11-29", "13:30");
    const matches = findUpcomingCampusEventsInWindow(nowMs, [
      {
        id: "ev1",
        title: "Hội thảo AI Ứng dụng (+5 ĐRL)",
        category: "personal",
        isRecurring: false,
        specificDate: "2026-11-29",
        startTime: "14:00",
        endTime: "16:30",
      },
      {
        id: "cls1",
        title: "Toán rời rạc",
        category: "class",
        isRecurring: true,
        specificDate: null,
        startTime: "14:00",
        endTime: "17:00",
      },
      {
        id: "ev2",
        title: "Workshop ngày mai",
        category: "personal",
        isRecurring: false,
        specificDate: "2026-11-30",
        startTime: "14:00",
        endTime: "16:00",
      },
    ]);

    expect(matches).toHaveLength(1);
    expect(matches[0].block.id).toBe("ev1");
    expect(matches[0].minutesUntilStart).toBe(30);
  });

  it("builds ĐRL check-in checklist & links ĐRL subject for campus events", () => {
    expect(isCampusOrDrlEventTitle("Hội thảo AI LHU")).toBe(true);
    expect(isCampusOrDrlEventTitle("Đi ăn tối với bạn")).toBe(false);

    const ctx = buildEventPrepContext({
      eventTitle: "Hội thảo Khởi nghiệp Sinh viên LHU",
      startTime: "14:00",
      endTime: "16:30",
      minutesUntilStart: 30,
      subjects: [
        { id: "sub-math", name: "Toán rời rạc" },
        { id: "sub-drl", name: "Hoạt động & Điểm rèn luyện" },
      ],
    });

    expect(ctx.isDrlEvent).toBe(true);
    expect(ctx.drlSubjectId).toBe("sub-drl");
    expect(ctx.checklist.length).toBeGreaterThanOrEqual(2);
  });
});
