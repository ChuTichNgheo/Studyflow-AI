export type StudyPeriod = "morning" | "afternoon" | "evening";
export type PriorityLevel = "high" | "medium" | "low";
export type DifficultyLevel = "easy" | "medium" | "hard";

export interface TimeInterval {
  startAt: number;
  endAt: number;
  label?: string;
  source?: "sleep" | "fixed" | "existing_session" | "buffer";
}

export interface FreeSlot {
  startAt: number;
  endAt: number;
  durationMinutes: number;
  dateStr: string;
}

export interface SchedulerPreferences {
  timezone: string;
  sleepStart: string; // HH:mm
  sleepEnd: string; // HH:mm
  preferredSlots: StudyPeriod[];
  defaultSessionMinutes: number;
  minSessionMinutes?: number;
  maxSessionMinutes?: number;
  maxDailyStudyMinutes: number;
  breakMinutes: number;
}

export interface FixedBlockInput {
  id: string;
  title: string;
  category: "class" | "work" | "personal" | "busy_once";
  isRecurring: boolean;
  dayOfWeek: number | null;
  specificDate: string | null;
  startTime: string;
  endTime: string;
}

export interface ExistingSessionInput {
  id: string;
  taskId: string;
  goalId: string;
  taskTitle?: string;
  startAt: number;
  endAt: number;
  status: "scheduled" | "completed" | "missed" | "rescheduled";
}

export interface SchedulableTask {
  id: string;
  goalId: string;
  goalTitle?: string;
  title: string;
  remainingMinutes: number;
  orderIndex: number;
  priority: PriorityLevel;
  difficulty: DifficultyLevel;
  deadlineAt: number;
  minStartAt?: number;
}

export interface ScheduledSessionDraft {
  tempId: string;
  taskId: string;
  goalId: string;
  taskTitle: string;
  startAt: number;
  endAt: number;
  durationMinutes: number;
  chunkIndex: number;
  totalChunks: number;
  dateStr: string;
}

export interface OverloadTaskDetail {
  taskId: string;
  goalId: string;
  taskTitle: string;
  deadlineAt: number;
  requiredMinutes: number;
  scheduledMinutes: number;
  shortfallMinutes: number;
}

export interface OverloadReport {
  isOverloaded: boolean;
  totalRequiredMinutes: number;
  totalScheduledMinutes: number;
  shortfallMinutes: number;
  totalFreeMinutesBeforeLatestDeadline: number;
  relaxedDailyCapUsed: boolean;
  affectedTasks: OverloadTaskDetail[];
  suggestions: string[];
}

export interface InvariantViolation {
  type:
    | "overlap_session"
    | "overlap_busy"
    | "past_deadline"
    | "dependency_order"
    | "invalid_range";
  message: string;
  sessionIds: string[];
}

export interface SchedulePlanInput {
  nowMs: number;
  preferences: SchedulerPreferences;
  fixedBlocks: FixedBlockInput[];
  existingSessions: ExistingSessionInput[];
  tasks: SchedulableTask[];
}

export interface SchedulePlanResult {
  sessions: ScheduledSessionDraft[];
  overload: OverloadReport;
  invariantCheck: {
    valid: boolean;
    violations: InvariantViolation[];
  };
  stats: {
    totalSessions: number;
    totalMinutesScheduled: number;
    daysUsed: number;
    relaxedDailyCapUsed: boolean;
  };
}

export type RescheduleMode =
  | "affected_only"
  | "today_remaining"
  | "missed_and_affected"
  | "all_unfinished";

export interface RescheduleTaskContext {
  id: string;
  goalId: string;
  title: string;
  orderIndex: number;
  priority: PriorityLevel;
  difficulty: DifficultyLevel;
  deadlineAt: number;
}

export interface RescheduleInput {
  nowMs: number;
  mode: RescheduleMode;
  preferences: SchedulerPreferences;
  fixedBlocks: FixedBlockInput[];
  allSessions: ExistingSessionInput[];
  tasks: RescheduleTaskContext[];
}

export interface RescheduleChangeItem {
  taskId: string;
  taskTitle: string;
  previousSlots: Array<{ startAt: number; endAt: number }>;
  newSlots: Array<{ startAt: number; endAt: number }>;
}

export interface RescheduleResult {
  cancelledSessionIds: string[];
  keptSessionIds: string[];
  newSessions: ScheduledSessionDraft[];
  changes: RescheduleChangeItem[];
  overload: OverloadReport;
  invariantCheck: {
    valid: boolean;
    violations: InvariantViolation[];
  };
}
