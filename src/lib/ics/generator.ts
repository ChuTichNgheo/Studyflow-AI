/**
 * Bộ xuất lịch chuẩn RFC 5545 (.ics) tương thích Google Calendar, Apple Calendar & Outlook.
 */

export interface IcsSessionEvent {
  id: string;
  taskTitle: string;
  goalTitle: string;
  startAt: number;
  endAt: number;
  status: string;
  motivationNote?: string | null;
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function formatUtcIcsTimestamp(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    d.getUTCFullYear() +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    "T" +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes()) +
    pad(d.getUTCSeconds()) +
    "Z"
  );
}

export function generateStudyScheduleIcs(
  events: IcsSessionEvent[],
  remindBeforeMinutes = 15
): string {
  const nowStamp = formatUtcIcsTimestamp(Date.now());
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//StudyFlow AI//LHU Zero-Friction Study Planner//VI",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:StudyFlow AI - Lịch Tự Học",
    "X-WR-TIMEZONE:Asia/Ho_Chi_Minh",
  ];

  for (const ev of events) {
    if (ev.status === "rescheduled") continue;

    const summary = `[StudyFlow] ${ev.taskTitle}`;
    const descParts = [
      `Mục tiêu: ${ev.goalTitle}`,
      ev.status === "completed" ? "Trạng thái: Đã hoàn thành" : "Trạng thái: Đã xếp lịch (0% trùng)",
    ];
    if (ev.motivationNote) {
      descParts.push(`Nhắc nhở AI: ${ev.motivationNote}`);
    }

    lines.push(
      "BEGIN:VEVENT",
      `UID:studyflow-${ev.id}@lhu.edu.vn`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART:${formatUtcIcsTimestamp(ev.startAt)}`,
      `DTEND:${formatUtcIcsTimestamp(ev.endAt)}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(descParts.join("\n"))}`,
      "STATUS:CONFIRMED",
      "BEGIN:VALARM",
      `TRIGGER:-PT${Math.max(1, remindBeforeMinutes)}M`,
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeIcsText(`Sắp đến giờ học: ${ev.taskTitle}`)}`,
      "END:VALARM",
      "END:VEVENT"
    );
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}
