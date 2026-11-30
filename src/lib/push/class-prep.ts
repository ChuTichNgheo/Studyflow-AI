import { normalizeVietnameseText } from "@/lib/subjects/normalize";
import {
  MINUTE_MS,
  VN_TIMEZONE,
  getZonedDateParts,
  zonedWallClockToUtcMs,
} from "@/lib/scheduler/timezone";

export interface ClassPrepFixedBlock {
  id: string;
  title: string;
  category: string;
  isRecurring: boolean;
  dayOfWeek: number | null;
  specificDate: string | null;
  startTime: string;
  endTime: string;
}

export interface ClassPrepSubject {
  id: string;
  name: string;
  room: string | null;
}

export interface ClassPrepSubjectItem {
  id: string;
  subjectId: string;
  category: string;
  title: string;
  capturedAt: Date;
  assetKey?: string | null;
  imagePath?: string | null;
}

export interface ClassPrepBlockMatch<T extends ClassPrepFixedBlock = ClassPrepFixedBlock> {
  block: T;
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
 * theo múi giờ workspace (mặc định Asia/Ho_Chi_Minh).
 */
export function findUpcomingClassesInWindow<T extends ClassPrepFixedBlock>(
  nowMs: number,
  blocks: T[],
  leadMinutes = 30,
  timeZone: string = VN_TIMEZONE
): ClassPrepBlockMatch<T>[] {
  const localNow = getZonedDateParts(nowMs, timeZone);
  const dateStr = localNow.dateStr;
  const dow = localNow.dayOfWeek;
  const windowEndMs = nowMs + leadMinutes * MINUTE_MS;

  const matches: ClassPrepBlockMatch<T>[] = [];

  for (const block of blocks) {
    if (block.category !== "class") continue;

    const isToday = block.isRecurring
      ? block.dayOfWeek === dow
      : block.specificDate === dateStr;
    if (!isToday) continue;

    let startsAtMs: number;
    try {
      startsAtMs = zonedWallClockToUtcMs(dateStr, block.startTime, timeZone);
    } catch {
      continue;
    }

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
export function matchSubjectForClassTitle<T extends ClassPrepSubject>(
  classTitle: string,
  allSubjects: T[]
): T | null {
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
  subject: ClassPrepSubject | null;
  items: ClassPrepSubjectItem[];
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
  const bonusPhotoCount = bonusItems.filter((i) =>
    Boolean(i.assetKey || i.imagePath)
  ).length;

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
