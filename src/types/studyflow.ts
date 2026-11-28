export type StudyPeriod = "morning" | "afternoon" | "evening";

export interface PreferencesDTO {
  id: number;
  displayName: string;
  timezone: string;
  sleepStart: string;
  sleepEnd: string;
  preferredSlots: StudyPeriod[];
  defaultSessionMinutes: number;
  maxDailyStudyMinutes: number;
  breakMinutes: number;
  remindBeforeMinutes: number;
  morningBriefTime: string;
  eveningCheckinTime: string;
}

export interface FixedBlockDTO {
  id: string;
  title: string;
  category: "class" | "work" | "personal" | "busy_once";
  isRecurring: boolean;
  dayOfWeek: number | null;
  specificDate: string | null;
  startTime: string;
  endTime: string;
  source: "manual" | "ocr_timetable" | "chat";
}

export interface GoalDTO {
  id: string;
  title: string;
  description: string | null;
  deadlineAt: number;
  priority: "high" | "medium" | "low";
  color: string;
  status: "active" | "completed" | "at_risk" | "archived";
}

export interface TaskDTO {
  id: string;
  goalId: string;
  title: string;
  description: string | null;
  estimatedMinutes: number;
  orderIndex: number;
  difficulty: "easy" | "medium" | "hard";
  status: "todo" | "in_progress" | "done";
}

export interface SessionDTO {
  id: string;
  taskId: string;
  goalId: string;
  startAt: number;
  endAt: number;
  status: "scheduled" | "completed" | "missed" | "rescheduled";
  aiMotivationNote: string | null;
  rescheduleCount: number;
  taskTitle: string;
  goalTitle: string;
  goalColor: string;
  priority: "high" | "medium" | "low";
}

export interface ScheduleSnapshotDTO {
  preferences: PreferencesDTO;
  fixedBlocks: FixedBlockDTO[];
  goals: GoalDTO[];
  tasks: TaskDTO[];
  sessions: SessionDTO[];
}

export interface ToolResultDTO {
  toolName: string;
  ok: boolean;
  mutatedSchedule: boolean;
  title: string;
  summary: string;
  data: Record<string, unknown>;
}

export interface ChatMessageDTO {
  id: string;
  role: "user" | "assistant" | "tool";
  content: string;
  createdAt: number;
  usedModelId: string | null;
  attachedImageUrl?: string | null;
  toolResults: ToolResultDTO[];
}

export type SubjectItemCategory =
  | "bonus_point"
  | "board_note"
  | "homework"
  | "exam_score"
  | "resource";

export interface SubjectItemDTO {
  id: string;
  subjectId: string;
  category: SubjectItemCategory;
  title: string;
  note: string | null;
  aiSummary: string | null;
  scoreValue: string | null;
  tags: string[];
  imagePath: string | null;
  capturedAt: number;
  createdAt: number;
}

export interface SubjectDTO {
  id: string;
  name: string;
  code: string | null;
  lecturer: string | null;
  room: string | null;
  credits: number | null;
  semester: string;
  status: "active" | "completed" | "archived";
  finalScore10: number | null;
  categoryGroup: "general" | "foundation" | "major" | "elective";
  color: string;
  notes: string | null;
  createdAt: number;
  counts: {
    total: number;
    bonusPoints: number;
    photos: number;
  };
  items: SubjectItemDTO[];
}

export interface GraduationMilestoneDTO {
  id: string;
  key: string;
  title: string;
  category: "community" | "certificate" | "mandatory_course" | "career";
  status: "not_started" | "in_progress" | "completed";
  currentValue: number;
  targetValue: number;
  unit: string;
  targetYear: number;
  deadlineDate: string | null;
  notes: string | null;
  updatedAt: number;
}

export interface OcrBlockDraft {
  id: string;
  selected: boolean;
  title: string;
  category: "class" | "work" | "personal";
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  room?: string | null;
  lecturer?: string | null;
  code?: string | null;
  confidence: "high" | "medium" | "low";
  note?: string;
}

export const DAY_LABELS_SHORT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"] as const;
export const DAY_LABELS_FULL = [
  "Chủ Nhật",
  "Thứ 2",
  "Thứ 3",
  "Thứ 4",
  "Thứ 5",
  "Thứ 6",
  "Thứ 7",
] as const;
