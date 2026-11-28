import {
  sqliteTable,
  text,
  integer,
  real,
  uniqueIndex,
  index,
} from "drizzle-orm/sqlite-core";

// 1. Cấu hình cá nhân & thói quen sinh hoạt (Single-user: id = 1)
export const userPreferences = sqliteTable("user_preferences", {
  id: integer("id").primaryKey().default(1),
  displayName: text("display_name").notNull().default("Sinh viên LHU"),
  timezone: text("timezone").notNull().default("Asia/Ho_Chi_Minh"),
  sleepStart: text("sleep_start").notNull().default("23:00"), // HH:mm
  sleepEnd: text("sleep_end").notNull().default("06:30"), // HH:mm
  preferredSlotsJson: text("preferred_slots_json")
    .notNull()
    .default('["evening","morning","afternoon"]'),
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
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

// 2. Lịch cố định & lịch bận đột xuất (TKB OCR, lịch học trên trường, việc đột xuất)
export const fixedBlocks = sqliteTable(
  "fixed_blocks",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    category: text("category", {
      enum: ["class", "work", "personal", "busy_once"],
    })
      .notNull()
      .default("class"),
    isRecurring: integer("is_recurring", { mode: "boolean" })
      .notNull()
      .default(true),
    dayOfWeek: integer("day_of_week"), // 0 (CN) -> 6 (T7), dùng khi isRecurring = true
    specificDate: text("specific_date"), // YYYY-MM-DD (Asia/Ho_Chi_Minh), dùng khi isRecurring = false
    startTime: text("start_time").notNull(), // HH:mm
    endTime: text("end_time").notNull(), // HH:mm
    source: text("source", {
      enum: ["manual", "ocr_timetable", "chat"],
    })
      .notNull()
      .default("manual"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("fixed_blocks_day_idx").on(table.dayOfWeek),
    index("fixed_blocks_date_idx").on(table.specificDate),
  ]
);

// 3. Mục tiêu lớn / Đồ án / Kỳ thi
export const goals = sqliteTable("goals", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  deadlineAt: integer("deadline_at", { mode: "timestamp_ms" }).notNull(),
  priority: text("priority", { enum: ["high", "medium", "low"] })
    .notNull()
    .default("medium"),
  color: text("color").notNull().default("#3b82f6"),
  status: text("status", {
    enum: ["active", "completed", "at_risk", "archived"],
  })
    .notNull()
    .default("active"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

// 4. Đầu việc nhỏ do AI rã ra theo Backward Planning
export const tasks = sqliteTable(
  "tasks",
  {
    id: text("id").primaryKey(),
    goalId: text("goal_id")
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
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
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("tasks_goal_order_idx").on(table.goalId, table.orderIndex)]
);

// 5. Phiên học cụ thể do Deterministic Scheduler xếp lên lịch
export const studySessions = sqliteTable(
  "study_sessions",
  {
    id: text("id").primaryKey(),
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    goalId: text("goal_id")
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    startAt: integer("start_at", { mode: "timestamp_ms" }).notNull(),
    endAt: integer("end_at", { mode: "timestamp_ms" }).notNull(),
    status: text("status", {
      enum: ["scheduled", "completed", "missed", "rescheduled"],
    })
      .notNull()
      .default("scheduled"),
    aiMotivationNote: text("ai_motivation_note"),
    remindedAt: integer("reminded_at", { mode: "timestamp_ms" }),
    rescheduleCount: integer("reschedule_count").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("study_sessions_time_idx").on(table.startAt, table.endAt),
    index("study_sessions_status_idx").on(table.status),
  ]
);

// 6. Lịch sử hội thoại AI & log Tool Calling
export const chatMessages = sqliteTable("chat_messages", {
  id: text("id").primaryKey(),
  role: text("role", { enum: ["user", "assistant", "tool"] }).notNull(),
  content: text("content").notNull(),
  toolCallsJson: text("tool_calls_json"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

// 7. Đăng ký Web Push của trình duyệt/thiết bị
export const pushSubscriptions = sqliteTable("push_subscriptions", {
  id: text("id").primaryKey(),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  userAgent: text("user_agent"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

// 8. Nhật ký thông báo (chống gửi trùng bằng referenceKey + minh chứng demo)
export const notificationLogs = sqliteTable(
  "notification_logs",
  {
    id: text("id").primaryKey(),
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
    referenceKey: text("reference_key"),
    title: text("title").notNull(),
    body: text("body").notNull(),
    sentAt: integer("sent_at", { mode: "timestamp_ms" }).notNull(),
    status: text("status", { enum: ["sent", "failed"] })
      .notNull()
      .default("sent"),
  },
  (table) => [uniqueIndex("notification_ref_unique").on(table.referenceKey)]
);

// 9. Danh sách môn học (Smart Subject Hub & 4-Year Academic Tracker)
export const subjects = sqliteTable("subjects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  code: text("code"),
  lecturer: text("lecturer"),
  room: text("room"),
  credits: integer("credits"),
  semester: text("semester").notNull().default("HK1 2026-2027"),
  status: text("status", { enum: ["active", "completed", "archived"] })
    .notNull()
    .default("active"),
  finalScore10: real("final_score_10"),
  categoryGroup: text("category_group", {
    enum: ["general", "foundation", "major", "elective"],
  })
    .notNull()
    .default("major"),
  color: text("color").notNull().default("#2563eb"),
  notes: text("notes"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

// 10. Kho ảnh minh chứng, điểm cộng, ảnh bảng, bài tập & ghi chú theo từng môn
export const subjectItems = sqliteTable(
  "subject_items",
  {
    id: text("id").primaryKey(),
    subjectId: text("subject_id")
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    category: text("category", {
      enum: ["bonus_point", "board_note", "homework", "exam_score", "resource"],
    })
      .notNull()
      .default("board_note"),
    title: text("title").notNull(),
    note: text("note"),
    aiSummary: text("ai_summary"),
    scoreValue: text("score_value"), // VD: "+1", "+0.5", "9.5/10"
    tagsJson: text("tags_json").notNull().default("[]"),
    imagePath: text("image_path"), // VD: /api/uploads/subjects/<uuid>.jpg
    capturedAt: integer("captured_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("subject_items_subject_idx").on(table.subjectId),
    index("subject_items_category_idx").on(table.category),
  ]
);

// 11. Checklist Chuẩn đầu ra 4 năm & Điểm Phục vụ Cộng đồng (Phase 8C)
export const graduationMilestones = sqliteTable("graduation_milestones", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(), // community_service | english_cert | it_cert | defense_ed | physical_ed | internship | thesis
  title: text("title").notNull(),
  category: text("category", {
    enum: ["community", "certificate", "mandatory_course", "career"],
  }).notNull(),
  status: text("status", {
    enum: ["not_started", "in_progress", "completed"],
  })
    .notNull()
    .default("not_started"),
  currentValue: real("current_value").notNull().default(0),
  targetValue: real("target_value").notNull().default(1),
  unit: text("unit").notNull().default("mục"), // VD: "điểm PVCĐ", "điểm TOEIC", "học phần", "chứng chỉ"
  targetYear: integer("target_year").notNull().default(4), // Năm 1..4 khuyến nghị hoàn thành
  deadlineDate: text("deadline_date"), // YYYY-MM-DD (tùy chọn)
  notes: text("notes"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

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
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
export type NotificationLog = typeof notificationLogs.$inferSelect;
export type Subject = typeof subjects.$inferSelect;
export type NewSubject = typeof subjects.$inferInsert;
export type SubjectItem = typeof subjectItems.$inferSelect;
export type GraduationMilestone = typeof graduationMilestones.$inferSelect;
export type NewGraduationMilestone = typeof graduationMilestones.$inferInsert;
export type NewSubjectItem = typeof subjectItems.$inferInsert;
