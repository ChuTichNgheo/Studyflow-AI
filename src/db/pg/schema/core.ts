import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  numeric,
  timestamp,
  jsonb,
  index,
  unique,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";

export interface PublicProfileLink {
  label: string;
  url: string;
}

export interface PublicShowcaseConfig {
  showGpa?: boolean;
  showSubjects?: boolean;
  showMilestones?: boolean;
  showStudyStats?: boolean;
  showProofImages?: boolean;
}

export const USER_ROLES = ["user", "admin"] as const;
export const USER_PLANS = ["free", "student_pro", "pro", "enterprise"] as const;
export const USER_STATUSES = ["active", "suspended", "deleted"] as const;
export const WORKSPACE_PERSONAS = ["student", "educator", "pro", "team"] as const;
export const QUOTA_TYPES = [
  "ai_credits_monthly",
  "ai_requests_daily",
  "ocr_monthly",
  "storage_kb",
] as const;
export const PUBLIC_VISIBILITIES = ["private", "unlisted", "public"] as const;
export const PUBLIC_THEMES = ["minimal", "academic", "modern"] as const;
export const AI_ACTION_TYPES = [
  "chat",
  "ocr_timetable",
  "ocr_subject_item",
  "goal_breakdown",
  "voice_transcribe",
  "brief_generation",
  "portfolio_summary",
  "other",
] as const;
export const AI_KEY_SOURCES = ["managed", "byok"] as const;
export const AI_USAGE_STATUSES = [
  "success",
  "error",
  "rate_limited",
  "quota_exceeded",
  "refunded",
] as const;
export const AI_KEY_PROVIDERS = ["google_gemini", "openai", "anthropic"] as const;

// ============================================================================
// 1. users — Hồ sơ tài khoản (đồng bộ 1-1 với Supabase Auth auth.users.id)
// ============================================================================
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey(),
    email: text("email").notNull(),
    fullName: text("full_name"),
    avatarUrl: text("avatar_url"),
    role: text("role", { enum: USER_ROLES }).notNull().default("user"),
    plan: text("plan", { enum: USER_PLANS }).notNull().default("free"),
    status: text("status", { enum: USER_STATUSES }).notNull().default("active"),
    onboardingCompletedAt: timestamp("onboarding_completed_at", {
      withTimezone: true,
      mode: "date",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique("users_email_uq").on(table.email),
    index("users_role_plan_idx").on(table.role, table.plan),
    check("users_role_chk", sql`${table.role} IN ('user', 'admin')`),
    check(
      "users_plan_chk",
      sql`${table.plan} IN ('free', 'student_pro', 'pro', 'enterprise')`
    ),
    check(
      "users_status_chk",
      sql`${table.status} IN ('active', 'suspended', 'deleted')`
    ),
  ]
);

// ============================================================================
// 2. workspaces — Đơn vị cô lập Multi-Tenant & Adaptive Persona (4 vai trò)
// ============================================================================
export const workspaces = pgTable(
  "workspaces",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull().default("Không gian học tập"),
    slug: text("slug").notNull(),
    persona: text("persona", { enum: WORKSPACE_PERSONAS })
      .notNull()
      .default("student"),
    personaConfig: jsonb("persona_config")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    timezone: text("timezone").notNull().default("Asia/Ho_Chi_Minh"),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique("workspaces_user_slug_uq").on(table.userId, table.slug),
    uniqueIndex("workspaces_user_default_uq")
      .on(table.userId)
      .where(sql`${table.isDefault} = true`),
    index("workspaces_user_id_idx").on(table.userId, table.id),
    check(
      "workspaces_persona_chk",
      sql`${table.persona} IN ('student', 'educator', 'pro', 'team')`
    ),
  ]
);

// ============================================================================
// 3. workspace_quotas — Sổ cái Quota AI & Lưu trữ (Atomic Guard chống Race)
// ============================================================================
export const workspaceQuotas = pgTable(
  "workspace_quotas",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    period: text("period").notNull(), // VD: "2026-11" hoặc "2026-11-29"
    quotaType: text("quota_type", { enum: QUOTA_TYPES })
      .notNull()
      .default("ai_credits_monthly"),
    used: integer("used").notNull().default(0),
    quotaLimit: integer("quota_limit").notNull(),
    resetAt: timestamp("reset_at", { withTimezone: true, mode: "date" }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique("workspace_quotas_ws_period_type_uq").on(
      table.workspaceId,
      table.period,
      table.quotaType
    ),
    index("workspace_quotas_user_period_idx").on(table.userId, table.period),
    check(
      "workspace_quotas_type_chk",
      sql`${table.quotaType} IN ('ai_credits_monthly', 'ai_requests_daily', 'ocr_monthly', 'storage_kb')`
    ),
    check(
      "workspace_quotas_non_negative_chk",
      sql`${table.used} >= 0 AND ${table.quotaLimit} >= 0`
    ),
  ]
);

// ============================================================================
// 4. public_profiles — Public CV /p/[slug] & Tường lửa PII (Whitelist-Only)
// ============================================================================
export const publicProfiles = pgTable(
  "public_profiles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    visibility: text("visibility", { enum: PUBLIC_VISIBILITIES })
      .notNull()
      .default("private"),
    displayName: text("display_name").notNull(),
    headline: text("headline"),
    bio: text("bio"),
    avatarAssetKey: text("avatar_asset_key"),
    publicLinks: jsonb("public_links")
      .$type<PublicProfileLink[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    theme: text("theme", { enum: PUBLIC_THEMES }).notNull().default("modern"),
    showcaseConfig: jsonb("showcase_config")
      .$type<PublicShowcaseConfig>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    pinEnabled: boolean("pin_enabled").notNull().default(false),
    pinHash: text("pin_hash"), // Format: scrypt$<hex_salt>$<hex_hash>
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }),
    viewCount: integer("view_count").notNull().default(0),
    publishedAt: timestamp("published_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique("public_profiles_slug_uq").on(table.slug),
    unique("public_profiles_workspace_uq").on(table.workspaceId),
    index("public_profiles_visibility_slug_idx").on(table.visibility, table.slug),
    check(
      "public_profiles_visibility_chk",
      sql`${table.visibility} IN ('private', 'unlisted', 'public')`
    ),
    check(
      "public_profiles_theme_chk",
      sql`${table.theme} IN ('minimal', 'academic', 'modern')`
    ),
    check(
      "public_profiles_pin_chk",
      sql`${table.pinEnabled} = false OR ${table.pinHash} IS NOT NULL`
    ),
    check(
      "public_profiles_slug_chk",
      sql`${table.slug} ~ '^[a-z0-9][a-z0-9-]{2,48}[a-z0-9]$'`
    ),
    check("public_profiles_view_count_chk", sql`${table.viewCount} >= 0`),
  ]
);

// ============================================================================
// 5. ai_usage_logs — Nhật ký chi phí, độ trễ, token & refund AI
// ============================================================================
export const aiUsageLogs = pgTable(
  "ai_usage_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestId: text("request_id").notNull(), // Không UNIQUE: 2-phase chat ADR-002 có thể ghi 2 dòng cùng request_id
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    actionType: text("action_type", { enum: AI_ACTION_TYPES }).notNull(),
    modelId: text("model_id").notNull(),
    keySource: text("key_source", { enum: AI_KEY_SOURCES })
      .notNull()
      .default("managed"),
    promptTokens: integer("prompt_tokens").notNull().default(0),
    completionTokens: integer("completion_tokens").notNull().default(0),
    totalTokens: integer("total_tokens").notNull().default(0),
    quotaCost: integer("quota_cost").notNull().default(1),
    estimatedUsd: numeric("estimated_usd", { precision: 12, scale: 6 })
      .notNull()
      .default("0"),
    status: text("status", { enum: AI_USAGE_STATUSES }).notNull(),
    errorCode: text("error_code"),
    latencyMs: integer("latency_ms").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("ai_usage_logs_ws_created_idx").on(table.workspaceId, table.createdAt),
    index("ai_usage_logs_user_created_idx").on(table.userId, table.createdAt),
    index("ai_usage_logs_created_status_idx").on(table.createdAt, table.status),
    index("ai_usage_logs_request_id_idx").on(table.requestId),
    check(
      "ai_usage_logs_action_chk",
      sql`${table.actionType} IN ('chat', 'ocr_timetable', 'ocr_subject_item', 'goal_breakdown', 'voice_transcribe', 'brief_generation', 'portfolio_summary', 'other')`
    ),
    check(
      "ai_usage_logs_key_source_chk",
      sql`${table.keySource} IN ('managed', 'byok')`
    ),
    check(
      "ai_usage_logs_status_chk",
      sql`${table.status} IN ('success', 'error', 'rate_limited', 'quota_exceeded', 'refunded')`
    ),
    check(
      "ai_usage_logs_metrics_chk",
      sql`${table.promptTokens} >= 0 AND ${table.completionTokens} >= 0 AND ${table.totalTokens} >= 0 AND ${table.quotaCost} >= 0 AND ${table.latencyMs} >= 0`
    ),
  ]
);

// ============================================================================
// 6. user_ai_keys — Kho khóa BYOK mã hóa AES-256-GCM (scoped theo workspace)
// ============================================================================
export const userAiKeys = pgTable(
  "user_ai_keys",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    provider: text("provider", { enum: AI_KEY_PROVIDERS })
      .notNull()
      .default("google_gemini"),
    label: text("label"),
    encryptedKey: text("encrypted_key").notNull(),
    iv: text("iv").notNull(), // 12-byte random IV (base64)
    authTag: text("auth_tag").notNull(), // 16-byte GCM auth tag (base64)
    keyVersion: integer("key_version").notNull().default(1),
    maskedLast4: text("masked_last4").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    lastVerifiedAt: timestamp("last_verified_at", {
      withTimezone: true,
      mode: "date",
    }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique("user_ai_keys_ws_provider_uq").on(table.workspaceId, table.provider),
    index("user_ai_keys_user_idx").on(table.userId),
    check(
      "user_ai_keys_provider_chk",
      sql`${table.provider} IN ('google_gemini', 'openai', 'anthropic')`
    ),
    check("user_ai_keys_version_chk", sql`${table.keyVersion} >= 1`),
    check(
      "user_ai_keys_last4_chk",
      sql`char_length(${table.maskedLast4}) <= 8`
    ),
  ]
);

// Exported inferred types
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Workspace = typeof workspaces.$inferSelect;
export type NewWorkspace = typeof workspaces.$inferInsert;
export type WorkspaceQuota = typeof workspaceQuotas.$inferSelect;
export type NewWorkspaceQuota = typeof workspaceQuotas.$inferInsert;
export type PublicProfile = typeof publicProfiles.$inferSelect;
export type NewPublicProfile = typeof publicProfiles.$inferInsert;
export type AiUsageLog = typeof aiUsageLogs.$inferSelect;
export type NewAiUsageLog = typeof aiUsageLogs.$inferInsert;
export type UserAiKey = typeof userAiKeys.$inferSelect;
export type NewUserAiKey = typeof userAiKeys.$inferInsert;
