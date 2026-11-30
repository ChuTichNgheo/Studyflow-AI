import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
  integer,
  smallint,
  boolean,
  doublePrecision,
  timestamp,
  date,
  jsonb,
  index,
  unique,
  foreignKey,
  check,
} from "drizzle-orm/pg-core";
import { users, workspaces } from "./core";

const HH_MM_PATTERN = "^([01][0-9]|2[0-3]):[0-5][0-9]$";

// ============================================================================
// 7. user_preferences — Cấu hình sinh hoạt theo Workspace (bỏ singleton id=1)
//    Single Source of Truth cho timezone nằm tại `workspaces.timezone` (ADR-003).
// ============================================================================
export const userPreferences = pgTable(
  "user_preferences",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull().default("Người dùng"),
    sleepStart: text("sleep_start").notNull().default("23:00"),
    sleepEnd: text("sleep_end").notNull().default("06:30"),
    preferredSlots: jsonb("preferred_slots")
      .$type<string[]>()
      .notNull()
      .default(sql`'["evening","morning","afternoon"]'::jsonb`),
    defaultSessionMinutes: integer("default_session_minutes")
      .notNull()
      .default(60),
    maxDailyStudyMinutes: integer("max_daily_study_minutes")
      .notNull()
      .default(180),
    breakMinutes: integer("break_minutes").notNull().default(15),
    remindBeforeMinutes: integer("remind_before_minutes").notNull().default(15),
    morningBriefTime: text("morning_brief_time").notNull().default("07:30"),
    eveningCheckinTime: text("evening_checkin_time").notNull().default("21:30"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique("user_preferences_workspace_uq").on(table.workspaceId),
    index("user_preferences_user_idx").on(table.userId),
    check(
      "user_preferences_times_chk",
      sql`${table.sleepStart} ~ '${sql.raw(HH_MM_PATTERN)}' AND ${table.sleepEnd} ~ '${sql.raw(HH_MM_PATTERN)}' AND ${table.morningBriefTime} ~ '${sql.raw(HH_MM_PATTERN)}' AND ${table.eveningCheckinTime} ~ '${sql.raw(HH_MM_PATTERN)}'`
    ),
    check(
      "user_preferences_durations_chk",
      sql`${table.defaultSessionMinutes} > 0 AND ${table.maxDailyStudyMinutes} > 0 AND ${table.breakMinutes} >= 0 AND ${table.remindBeforeMinutes} >= 0`
    ),
  ]
);

// ============================================================================
// 8. fixed_blocks — Lịch cố định & lịch bận đột xuất (TKB OCR, lịch trường, chat)
// ============================================================================
export const fixedBlocks = pgTable(
  "fixed_blocks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    category: text("category", {
      enum: ["class", "work", "personal", "busy_once"],
    })
      .notNull()
      .default("class"),
    isRecurring: boolean("is_recurring").notNull().default(true),
    dayOfWeek: smallint("day_of_week"), // 0 (CN) -> 6 (T7) khi isRecurring = true
    specificDate: date("specific_date", { mode: "string" }), // YYYY-MM-DD khi isRecurring = false
    startTime: text("start_time").notNull(), // HH:mm theo workspaces.timezone
    endTime: text("end_time").notNull(), // HH:mm theo workspaces.timezone
    source: text("source", { enum: ["manual", "ocr_timetable", "chat"] })
      .notNull()
      .default("manual"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("fixed_blocks_ws_recurring_day_idx").on(
      table.workspaceId,
      table.isRecurring,
      table.dayOfWeek
    ),
    index("fixed_blocks_ws_date_idx").on(table.workspaceId, table.specificDate),
    check(
      "fixed_blocks_category_chk",
      sql`${table.category} IN ('class', 'work', 'personal', 'busy_once')`
    ),
    check(
      "fixed_blocks_source_chk",
      sql`${table.source} IN ('manual', 'ocr_timetable', 'chat')`
    ),
    check(
      "fixed_blocks_times_chk",
      sql`${table.startTime} ~ '${sql.raw(HH_MM_PATTERN)}' AND ${table.endTime} ~ '${sql.raw(HH_MM_PATTERN)}'`
    ),
    check(
      "fixed_blocks_recurrence_chk",
      sql`(${table.isRecurring} = true AND ${table.dayOfWeek} BETWEEN 0 AND 6) OR (${table.isRecurring} = false AND ${table.specificDate} IS NOT NULL)`
    ),
  ]
);

// ============================================================================
// 9. goals — Mục tiêu lớn / Đồ án / Kỳ thi / Dự án
// ============================================================================
export const goals = pgTable(
  "goals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    deadlineAt: timestamp("deadline_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    priority: text("priority", { enum: ["high", "medium", "low"] })
      .notNull()
      .default("medium"),
    color: text("color").notNull().default("#3b82f6"),
    status: text("status", {
      enum: ["active", "completed", "at_risk", "archived"],
    })
      .notNull()
      .default("active"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique("goals_ws_id_uq").on(table.workspaceId, table.id),
    index("goals_ws_status_deadline_idx").on(
      table.workspaceId,
      table.status,
      table.deadlineAt
    ),
    check(
      "goals_priority_chk",
      sql`${table.priority} IN ('high', 'medium', 'low')`
    ),
    check(
      "goals_status_chk",
      sql`${table.status} IN ('active', 'completed', 'at_risk', 'archived')`
    ),
  ]
);

// ============================================================================
// 10. tasks — Đầu việc nhỏ AI rã theo Backward Planning (Composite FK -> goals)
// ============================================================================
export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    goalId: uuid("goal_id").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    estimatedMinutes: integer("estimated_minutes").notNull(),
    orderIndex: integer("order_index").notNull().default(0),
    difficulty: text("difficulty", { enum: ["easy", "medium", "hard"] })
      .notNull()
      .default("medium"),
    status: text("status", { enum: ["todo", "in_progress", "done"] })
      .notNull()
      .default("todo"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique("tasks_ws_id_uq").on(table.workspaceId, table.id),
    foreignKey({
      columns: [table.workspaceId, table.goalId],
      foreignColumns: [goals.workspaceId, goals.id],
      name: "tasks_ws_goal_fk",
    }).onDelete("cascade"),
    index("tasks_ws_goal_order_idx").on(
      table.workspaceId,
      table.goalId,
      table.orderIndex
    ),
    index("tasks_ws_status_idx").on(table.workspaceId, table.status),
    check(
      "tasks_difficulty_chk",
      sql`${table.difficulty} IN ('easy', 'medium', 'hard')`
    ),
    check(
      "tasks_status_chk",
      sql`${table.status} IN ('todo', 'in_progress', 'done')`
    ),
    check(
      "tasks_bounds_chk",
      sql`${table.estimatedMinutes} > 0 AND ${table.orderIndex} >= 0`
    ),
  ]
);

// ============================================================================
// 11. study_sessions — Phiên học do Deterministic Scheduler xếp (0% trùng lịch)
// ============================================================================
export const studySessions = pgTable(
  "study_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    taskId: uuid("task_id").notNull(),
    goalId: uuid("goal_id").notNull(),
    startAt: timestamp("start_at", { withTimezone: true, mode: "date" }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true, mode: "date" }).notNull(),
    status: text("status", {
      enum: ["scheduled", "completed", "missed", "rescheduled"],
    })
      .notNull()
      .default("scheduled"),
    aiMotivationNote: text("ai_motivation_note"),
    remindedAt: timestamp("reminded_at", { withTimezone: true, mode: "date" }),
    rescheduleCount: integer("reschedule_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.workspaceId, table.taskId],
      foreignColumns: [tasks.workspaceId, tasks.id],
      name: "study_sessions_ws_task_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.workspaceId, table.goalId],
      foreignColumns: [goals.workspaceId, goals.id],
      name: "study_sessions_ws_goal_fk",
    }).onDelete("cascade"),
    index("study_sessions_ws_time_idx").on(
      table.workspaceId,
      table.startAt,
      table.endAt
    ),
    index("study_sessions_ws_status_start_idx").on(
      table.workspaceId,
      table.status,
      table.startAt
    ),
    index("study_sessions_cron_reminder_idx")
      .on(table.status, table.startAt)
      .where(sql`${table.status} = 'scheduled' AND ${table.remindedAt} IS NULL`),
    index("study_sessions_ws_goal_idx").on(table.workspaceId, table.goalId),
    index("study_sessions_ws_task_idx").on(table.workspaceId, table.taskId),
    check(
      "study_sessions_status_chk",
      sql`${table.status} IN ('scheduled', 'completed', 'missed', 'rescheduled')`
    ),
    check(
      "study_sessions_time_range_chk",
      sql`${table.endAt} > ${table.startAt} AND ${table.rescheduleCount} >= 0`
    ),
  ]
);

// ============================================================================
// 12. chat_messages — Lịch sử hội thoại AI & log Tool Calling
// ============================================================================
export const chatMessages = pgTable(
  "chat_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["user", "assistant", "tool"] }).notNull(),
    content: text("content").notNull(),
    toolCalls: jsonb("tool_calls").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("chat_messages_ws_created_idx").on(table.workspaceId, table.createdAt),
    check(
      "chat_messages_role_chk",
      sql`${table.role} IN ('user', 'assistant', 'tool')`
    ),
  ]
);

// ============================================================================
// 13. push_subscriptions — Đăng ký Web Push của thiết bị (scoped workspace)
// ============================================================================
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    isActive: boolean("is_active").notNull().default(true),
    lastErrorAt: timestamp("last_error_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique("push_subscriptions_ws_endpoint_uq").on(
      table.workspaceId,
      table.endpoint
    ),
    index("push_subscriptions_ws_active_idx").on(
      table.workspaceId,
      table.isActive
    ),
    index("push_subscriptions_endpoint_idx").on(table.endpoint),
  ]
);

// ============================================================================
// 14. notification_logs — Nhật ký Push/Email & khóa idempotency theo workspace
// ============================================================================
export const notificationLogs = pgTable(
  "notification_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    type: text("type", {
      enum: [
        "session_reminder",
        "morning_brief",
        "evening_checkin",
        "overload_alert",
        "class_prep",
        "event_prep",
        "demo_test",
      ],
    }).notNull(),
    channel: text("channel", { enum: ["web_push", "email", "in_app"] })
      .notNull()
      .default("web_push"),
    referenceKey: text("reference_key"),
    title: text("title").notNull(),
    body: text("body").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
    status: text("status", { enum: ["sent", "failed"] })
      .notNull()
      .default("sent"),
  },
  (table) => [
    unique("notification_logs_ws_ref_uq").on(
      table.workspaceId,
      table.referenceKey
    ),
    index("notification_logs_ws_sent_idx").on(table.workspaceId, table.sentAt),
    check(
      "notification_logs_type_chk",
      sql`${table.type} IN ('session_reminder', 'morning_brief', 'evening_checkin', 'overload_alert', 'class_prep', 'event_prep', 'demo_test')`
    ),
    check(
      "notification_logs_channel_chk",
      sql`${table.channel} IN ('web_push', 'email', 'in_app')`
    ),
    check(
      "notification_logs_status_chk",
      sql`${table.status} IN ('sent', 'failed')`
    ),
  ]
);

// ============================================================================
// 15. subjects — Danh sách Môn học / Học phần / Dự án (opt-in Public CV)
// ============================================================================
export const subjects = pgTable(
  "subjects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    code: text("code"),
    lecturer: text("lecturer"),
    room: text("room"),
    credits: integer("credits"),
    semester: text("semester").notNull().default("HK1 2026-2027"),
    status: text("status", { enum: ["active", "completed", "archived"] })
      .notNull()
      .default("active"),
    finalScore10: doublePrecision("final_score_10"),
    categoryGroup: text("category_group", {
      enum: ["general", "foundation", "major", "elective"],
    })
      .notNull()
      .default("major"),
    color: text("color").notNull().default("#2563eb"),
    notes: text("notes"),
    isPublic: boolean("is_public").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique("subjects_ws_id_uq").on(table.workspaceId, table.id),
    index("subjects_ws_semester_status_idx").on(
      table.workspaceId,
      table.semester,
      table.status
    ),
    index("subjects_ws_public_idx")
      .on(table.workspaceId, table.isPublic)
      .where(sql`${table.isPublic} = true`),
    check(
      "subjects_status_chk",
      sql`${table.status} IN ('active', 'completed', 'archived')`
    ),
    check(
      "subjects_category_group_chk",
      sql`${table.categoryGroup} IN ('general', 'foundation', 'major', 'elective')`
    ),
    check(
      "subjects_score_credits_chk",
      sql`(${table.finalScore10} IS NULL OR (${table.finalScore10} >= 0 AND ${table.finalScore10} <= 10)) AND (${table.credits} IS NULL OR (${table.credits} >= 0 AND ${table.credits} <= 30))`
    ),
  ]
);

// ============================================================================
// 16. subject_items — Kho minh chứng R2, điểm cộng, ảnh bảng & ghi chú theo môn
// ============================================================================
export const subjectItems = pgTable(
  "subject_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    subjectId: uuid("subject_id").notNull(),
    category: text("category", {
      enum: ["bonus_point", "board_note", "homework", "exam_score", "resource"],
    })
      .notNull()
      .default("board_note"),
    title: text("title").notNull(),
    note: text("note"),
    aiSummary: text("ai_summary"),
    scoreValue: text("score_value"),
    tags: jsonb("tags")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    // Cloudflare R2 object key: workspaces/{workspaceId}/{category}/{uuid}.webp
    assetKey: text("asset_key"),
    assetMimeType: text("asset_mime_type"),
    assetSizeBytes: integer("asset_size_bytes"),
    isPublic: boolean("is_public").notNull().default(false),
    capturedAt: timestamp("captured_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.workspaceId, table.subjectId],
      foreignColumns: [subjects.workspaceId, subjects.id],
      name: "subject_items_ws_subject_fk",
    }).onDelete("cascade"),
    index("subject_items_ws_subject_captured_idx").on(
      table.workspaceId,
      table.subjectId,
      table.capturedAt
    ),
    index("subject_items_ws_category_idx").on(table.workspaceId, table.category),
    index("subject_items_ws_public_idx")
      .on(table.workspaceId, table.isPublic)
      .where(sql`${table.isPublic} = true`),
    check(
      "subject_items_category_chk",
      sql`${table.category} IN ('bonus_point', 'board_note', 'homework', 'exam_score', 'resource')`
    ),
    check(
      "subject_items_asset_size_chk",
      sql`${table.assetSizeBytes} IS NULL OR ${table.assetSizeBytes} >= 0`
    ),
  ]
);

// ============================================================================
// 17. graduation_milestones — Checklist Chuẩn đầu ra & PVCĐ (scoped workspace)
// ============================================================================
export const graduationMilestones = pgTable(
  "graduation_milestones",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    key: text("key").notNull(), // UNIQUE theo (workspace_id, key)
    title: text("title").notNull(),
    category: text("category", {
      enum: ["community", "certificate", "mandatory_course", "career"],
    }).notNull(),
    status: text("status", {
      enum: ["not_started", "in_progress", "completed"],
    })
      .notNull()
      .default("not_started"),
    currentValue: doublePrecision("current_value").notNull().default(0),
    targetValue: doublePrecision("target_value").notNull().default(1),
    unit: text("unit").notNull().default("mục"),
    targetYear: integer("target_year").notNull().default(4),
    deadlineDate: date("deadline_date", { mode: "string" }),
    notes: text("notes"),
    isPublic: boolean("is_public").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique("graduation_milestones_ws_key_uq").on(table.workspaceId, table.key),
    index("graduation_milestones_ws_status_year_idx").on(
      table.workspaceId,
      table.status,
      table.targetYear
    ),
    check(
      "graduation_milestones_category_chk",
      sql`${table.category} IN ('community', 'certificate', 'mandatory_course', 'career')`
    ),
    check(
      "graduation_milestones_status_chk",
      sql`${table.status} IN ('not_started', 'in_progress', 'completed')`
    ),
    check(
      "graduation_milestones_values_chk",
      sql`${table.currentValue} >= 0 AND ${table.targetValue} > 0 AND ${table.targetYear} BETWEEN 1 AND 10`
    ),
  ]
);

// Exported inferred types
export type UserPreference = typeof userPreferences.$inferSelect;
export type NewUserPreference = typeof userPreferences.$inferInsert;
export type FixedBlock = typeof fixedBlocks.$inferSelect;
export type NewFixedBlock = typeof fixedBlocks.$inferInsert;
export type Goal = typeof goals.$inferSelect;
export type NewGoal = typeof goals.$inferInsert;
export type Task = typeof tasks.$inferSelect;
export type NewTask = typeof tasks.$inferInsert;
export type StudySession = typeof studySessions.$inferSelect;
export type NewStudySession = typeof studySessions.$inferInsert;
export type ChatMessage = typeof chatMessages.$inferSelect;
export type NewChatMessage = typeof chatMessages.$inferInsert;
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
export type NewPushSubscriptionRow = typeof pushSubscriptions.$inferInsert;
export type NotificationLog = typeof notificationLogs.$inferSelect;
export type NewNotificationLog = typeof notificationLogs.$inferInsert;
export type Subject = typeof subjects.$inferSelect;
export type NewSubject = typeof subjects.$inferInsert;
export type SubjectItem = typeof subjectItems.$inferSelect;
export type NewSubjectItem = typeof subjectItems.$inferInsert;
export type GraduationMilestone = typeof graduationMilestones.$inferSelect;
export type NewGraduationMilestone = typeof graduationMilestones.$inferInsert;
