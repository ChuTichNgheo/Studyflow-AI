export type StudyPeriod = "morning" | "afternoon" | "evening";

export type WorkspacePersona = "student" | "educator" | "pro" | "team";

export interface WorkspaceSummaryDTO {
  id: string;
  name: string;
  slug: string;
  persona: WorkspacePersona;
  timezone: string;
  isDefault: boolean;
  createdAt: number;
}

export interface CurrentUserSummaryDTO {
  id: string;
  email: string;
  fullName: string | null;
  avatarUrl: string | null;
  role: "user" | "admin";
  plan: "free" | "student_pro" | "pro" | "enterprise";
  onboardingCompletedAt: number | null;
}

export interface PreferencesDTO {
  id: string;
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
  attachedFileMime?: string | null;
  attachedFileName?: string | null;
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
  assetMimeType?: string | null;
  assetSizeBytes?: number | null;
  isPublic: boolean;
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
  isPublic: boolean;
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
  isPublic: boolean;
  updatedAt: number;
}

export type PublicProfileVisibility = "private" | "unlisted" | "public";
export type PublicProfileTheme = "minimal" | "academic" | "modern";

export interface PublicProfileLinkDTO {
  label: string;
  url: string;
}

export interface PublicShowcaseConfigDTO {
  showGpa: boolean;
  showSubjects: boolean;
  showMilestones: boolean;
  showStudyStats: boolean;
  showProofImages: boolean;
}

/**
 * Owner-facing management DTO (returned only by authenticated `/api/public-profile`).
 * Never contains `pinHash`.
 */
export interface PublicProfileOwnerDTO {
  exists: boolean;
  slug: string;
  visibility: PublicProfileVisibility;
  displayName: string;
  headline: string | null;
  bio: string | null;
  avatarUrl: string | null;
  publicLinks: PublicProfileLinkDTO[];
  theme: PublicProfileTheme;
  showcaseConfig: PublicShowcaseConfigDTO;
  pinEnabled: boolean;
  hasPin: boolean;
  expiresAt: string | null; // ISO timestamp or null
  viewCount: number;
  publishedAt: string | null;
  updatedAt: string | null;
}

/**
 * Strict Allowlist DTO for `/p/[slug]` (PII Firewall — SECURITY_TENANCY.md §5).
 * NEVER includes email, phone, userId, workspaceId, DB UUIDs, privateNotes, chatMessages,
 * aiUsageLogs, pushSubscriptions, pinHash, or non-public subjects/items/milestones.
 */
export interface PublicPortfolioDTO {
  slug: string;
  persona: WorkspacePersona;
  theme: PublicProfileTheme;
  displayName: string;
  headline: string | null;
  bio: string | null;
  avatarUrl: string | null;
  publicLinks: PublicProfileLinkDTO[];
  publishedAt: string | null;
  updatedAt: string;
  viewCount: number;
  showcaseConfig: PublicShowcaseConfigDTO;
  academicSummary: {
    cumulativeGpa4: number | null;
    cumulativeGpa10: number | null;
    standing: string;
    earnedCredits: number;
    inProgressCredits: number;
    targetGraduationCredits: number;
    drlScore: number;
    drlRank: string;
    pvcdCurrent: number;
    pvcdTarget: number;
  } | null;
  studyStats: {
    completedSessions: number;
    totalFocusHours: number;
    activeDaysLast30d: number;
  } | null;
  subjects: Array<{
    name: string;
    code: string | null;
    credits: number | null;
    semester: string;
    status: "active" | "completed" | "archived";
    finalScore10: number | null;
    letterGrade: string | null;
    categoryGroup: "general" | "foundation" | "major" | "elective";
    bonusCount: number;
  }>;
  milestones: Array<{
    key: string;
    title: string;
    category: "community" | "certificate" | "mandatory_course" | "career";
    status: "not_started" | "in_progress" | "completed";
    currentValue: number;
    targetValue: number;
    unit: string;
    targetYear: number;
    progressPercent: number;
  }>;
  proofs: Array<{
    proofToken: string;
    title: string;
    subjectName: string;
    category: SubjectItemCategory;
    scoreValue: string | null;
    tags: string[];
    capturedDate: string;
    imageUrl: string;
    contentType: "image/webp" | "application/pdf";
  }>;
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
