import type { FixedBlock, Subject, SubjectItem } from "@/db/schema";
import { normalizeVietnameseText } from "@/lib/ai/subject-vault";
import {
  MINUTE_MS,
  fromVNDateMinutes,
  getVNDateString,
  getVNDayOfWeek,
  parseHHMM,
} from "@/lib/scheduler/timezone";

export interface ClassPrepBlockMatch {
  block: FixedBlock;
  dateStr: string;
  startsAtMs: number;
  minutesUntilStart: number;
}

export interface ClassPrepContext {
  className: string;
  room: string | null;
  startTime: string;
  minutesUntilStart: number;
  subjectId: string | null;
  homeworkTitles: string[];
  bonusCount: number;
  bonusPhotoCount: number;
}

/**
 * Tìm các buổi học cố định (category = "class") sắp bắt đầu trong vòng `leadMinutes` phút tới
 * theo múi giờ chuẩn Asia/Ho_Chi_Minh.
 */
export function findUpcomingClassesInWindow(
  nowMs: number,
  blocks: FixedBlock[],
  leadMinutes = 30
): ClassPrepBlockMatch[] {
  const dateStr = getVNDateString(nowMs);
  const dow = getVNDayOfWeek(nowMs);
  const windowEndMs = nowMs + leadMinutes * MINUTE_MS;

  const matches: ClassPrepBlockMatch[] = [];

  for (const block of blocks) {
    if (block.category !== "class") continue;

    const isToday = block.isRecurring
      ? block.dayOfWeek === dow
      : block.specificDate === dateStr;
    if (!isToday) continue;

    const startMin = parseHHMM(block.startTime);
    const startsAtMs = fromVNDateMinutes(dateStr, startMin);

    // Nằm trong cửa sổ [nowMs, nowMs + leadMinutes] (tránh nhắc những buổi đã bắt đầu rồi)
    if (startsAtMs > nowMs && startsAtMs <= windowEndMs) {
      matches.push({
        block,
        dateStr,
        startsAtMs,
        minutesUntilStart: Math.max(
          1,
          Math.round((startsAtMs - nowMs) / MINUTE_MS)
        ),
      });
    }
  }

  return matches.sort((a, b) => a.startsAtMs - b.startsAtMs);
}

/**
 * Khớp tên môn trên TKB (VD: "Toán rời rạc", "Nhập môn ngành (LHU)") với bảng `subjects`.
 */
export function matchSubjectForClassTitle(
  classTitle: string,
  allSubjects: Subject[]
): Subject | null {
  const target = normalizeVietnameseText(classTitle);
  if (!target) return null;

  const exact = allSubjects.find(
    (s) => normalizeVietnameseText(s.name) === target
  );
  if (exact) return exact;

  const partial = allSubjects.find((s) => {
    const sn = normalizeVietnameseText(s.name);
    return sn.length >= 3 && (sn.includes(target) || target.includes(sn));
  });
  return partial ?? null;
}

/**
 * Tổng hợp ngữ cảnh chuẩn bị trước khi vào lớp (phòng học, bài tập mới lưu, số ảnh điểm cộng).
 */
export function buildClassPrepContext(params: {
  className: string;
  startTime: string;
  minutesUntilStart: number;
  subject: Subject | null;
  items: SubjectItem[];
}): ClassPrepContext {
  const relevantItems = params.subject
    ? params.items.filter((i) => i.subjectId === params.subject!.id)
    : [];

  const homeworkTitles = relevantItems
    .filter((i) => i.category === "homework")
    .sort((a, b) => b.capturedAt.getTime() - a.capturedAt.getTime())
    .slice(0, 2)
    .map((i) => i.title);

  const bonusItems = relevantItems.filter((i) => i.category === "bonus_point");
  const bonusPhotoCount = bonusItems.filter((i) => Boolean(i.imagePath)).length;

  return {
    className: params.subject?.name ?? params.className,
    room: params.subject?.room ?? null,
    startTime: params.startTime,
    minutesUntilStart: params.minutesUntilStart,
    subjectId: params.subject?.id ?? null,
    homeworkTitles,
    bonusCount: bonusItems.length,
    bonusPhotoCount,
  };
}
