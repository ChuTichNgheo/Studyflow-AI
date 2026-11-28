import { describe, expect, it } from "vitest";
import type { FixedBlock, Subject, SubjectItem } from "@/db/schema";
import { fromVNDateTime } from "@/lib/scheduler/timezone";
import {
  buildClassPrepContext,
  findUpcomingClassesInWindow,
  matchSubjectForClassTitle,
} from "./class-prep";

describe("Proactive Class Prep Matcher (5D)", () => {
  const now = new Date();
  const sampleBlocks: FixedBlock[] = [
    {
      id: "blk-math",
      title: "Toán rời rạc",
      category: "class",
      isRecurring: true,
      dayOfWeek: 5, // Thứ 6
      specificDate: null,
      startTime: "07:30",
      endTime: "10:45",
      source: "manual",
      createdAt: now,
    },
    {
      id: "blk-work",
      title: "Đi làm thêm",
      category: "work",
      isRecurring: true,
      dayOfWeek: 5,
      specificDate: null,
      startTime: "07:30",
      endTime: "10:00",
      source: "manual",
      createdAt: now,
    },
  ];

  it("1. Chỉ bắt đúng các môn học (category='class') sắp bắt đầu trong vòng 30 phút tới", () => {
    // Thứ 6, 2026-11-27 lúc 07:05 -> còn 25 phút nữa vào Toán rời rạc (07:30)
    const friday0705 = fromVNDateTime("2026-11-27", "07:05");
    const matches = findUpcomingClassesInWindow(friday0705, sampleBlocks, 30);

    expect(matches).toHaveLength(1);
    expect(matches[0].block.id).toBe("blk-math");
    expect(matches[0].minutesUntilStart).toBe(25);

    // Lúc 06:45 (còn 45 phút) -> chưa nhắc
    const friday0645 = fromVNDateTime("2026-11-27", "06:45");
    expect(findUpcomingClassesInWindow(friday0645, sampleBlocks, 30)).toHaveLength(0);
  });

  it("2. Khớp môn học & gom chính xác bài tập + số minh chứng điểm cộng để nhắc mang đi", () => {
    const subj: Subject = {
      id: "subj-math",
      name: "Toán rời rạc",
      code: "MAT102",
      lecturer: "Thầy A",
      room: "C302",
      credits: 3,
      semester: "HK1 2026-2027",
      status: "active",
      finalScore10: null,
      categoryGroup: "foundation",
      color: "#7c3aed",
      notes: null,
      createdAt: now,
    };

    const items: SubjectItem[] = [
      {
        id: "i1",
        subjectId: "subj-math",
        category: "homework",
        title: "Bài tập tích phân chương 4",
        note: null,
        aiSummary: null,
        scoreValue: null,
        tagsJson: "[]",
        imagePath: null,
        capturedAt: now,
        createdAt: now,
      },
      {
        id: "i2",
        subjectId: "subj-math",
        category: "bonus_point",
        title: "Lên bảng tích phân",
        note: null,
        aiSummary: null,
        scoreValue: "+1",
        tagsJson: "[]",
        imagePath: "/api/uploads/subjects/a.jpg",
        capturedAt: now,
        createdAt: now,
      },
      {
        id: "i3",
        subjectId: "subj-math",
        category: "bonus_point",
        title: "Chứng minh De Morgan",
        note: null,
        aiSummary: null,
        scoreValue: "+1",
        tagsJson: "[]",
        imagePath: null,
        capturedAt: now,
        createdAt: now,
      },
    ];

    const matched = matchSubjectForClassTitle("Toán rời rạc", [subj]);
    expect(matched?.id).toBe("subj-math");

    const ctx = buildClassPrepContext({
      className: "Toán rời rạc",
      startTime: "07:30",
      minutesUntilStart: 30,
      subject: matched,
      items,
    });

    expect(ctx.room).toBe("C302");
    expect(ctx.homeworkTitles).toEqual(["Bài tập tích phân chương 4"]);
    expect(ctx.bonusCount).toBe(2);
    expect(ctx.bonusPhotoCount).toBe(1);
  });
});
