CREATE TABLE "ai_usage_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"action_type" text NOT NULL,
	"model_id" text NOT NULL,
	"key_source" text DEFAULT 'managed' NOT NULL,
	"prompt_tokens" integer DEFAULT 0 NOT NULL,
	"completion_tokens" integer DEFAULT 0 NOT NULL,
	"total_tokens" integer DEFAULT 0 NOT NULL,
	"quota_cost" integer DEFAULT 1 NOT NULL,
	"estimated_usd" numeric(12, 6) DEFAULT '0' NOT NULL,
	"status" text NOT NULL,
	"error_code" text,
	"latency_ms" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_usage_logs_action_chk" CHECK ("ai_usage_logs"."action_type" IN ('chat', 'ocr_timetable', 'ocr_subject_item', 'goal_breakdown', 'voice_transcribe', 'brief_generation', 'portfolio_summary', 'other')),
	CONSTRAINT "ai_usage_logs_key_source_chk" CHECK ("ai_usage_logs"."key_source" IN ('managed', 'byok')),
	CONSTRAINT "ai_usage_logs_status_chk" CHECK ("ai_usage_logs"."status" IN ('success', 'error', 'rate_limited', 'quota_exceeded', 'refunded')),
	CONSTRAINT "ai_usage_logs_metrics_chk" CHECK ("ai_usage_logs"."prompt_tokens" >= 0 AND "ai_usage_logs"."completion_tokens" >= 0 AND "ai_usage_logs"."total_tokens" >= 0 AND "ai_usage_logs"."quota_cost" >= 0 AND "ai_usage_logs"."latency_ms" >= 0)
);
--> statement-breakpoint
CREATE TABLE "public_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"visibility" text DEFAULT 'private' NOT NULL,
	"display_name" text NOT NULL,
	"headline" text,
	"bio" text,
	"avatar_asset_key" text,
	"public_links" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"theme" text DEFAULT 'modern' NOT NULL,
	"showcase_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"pin_enabled" boolean DEFAULT false NOT NULL,
	"pin_hash" text,
	"expires_at" timestamp with time zone,
	"view_count" integer DEFAULT 0 NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "public_profiles_slug_uq" UNIQUE("slug"),
	CONSTRAINT "public_profiles_workspace_uq" UNIQUE("workspace_id"),
	CONSTRAINT "public_profiles_visibility_chk" CHECK ("public_profiles"."visibility" IN ('private', 'unlisted', 'public')),
	CONSTRAINT "public_profiles_theme_chk" CHECK ("public_profiles"."theme" IN ('minimal', 'academic', 'modern')),
	CONSTRAINT "public_profiles_pin_chk" CHECK ("public_profiles"."pin_enabled" = false OR "public_profiles"."pin_hash" IS NOT NULL),
	CONSTRAINT "public_profiles_slug_chk" CHECK ("public_profiles"."slug" ~ '^[a-z0-9][a-z0-9-]{2,48}[a-z0-9]$'),
	CONSTRAINT "public_profiles_view_count_chk" CHECK ("public_profiles"."view_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "user_ai_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"provider" text DEFAULT 'google_gemini' NOT NULL,
	"label" text,
	"encrypted_key" text NOT NULL,
	"iv" text NOT NULL,
	"auth_tag" text NOT NULL,
	"key_version" integer DEFAULT 1 NOT NULL,
	"masked_last4" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_verified_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_ai_keys_ws_provider_uq" UNIQUE("workspace_id","provider"),
	CONSTRAINT "user_ai_keys_provider_chk" CHECK ("user_ai_keys"."provider" IN ('google_gemini', 'openai', 'anthropic')),
	CONSTRAINT "user_ai_keys_version_chk" CHECK ("user_ai_keys"."key_version" >= 1),
	CONSTRAINT "user_ai_keys_last4_chk" CHECK (char_length("user_ai_keys"."masked_last4") <= 8)
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"full_name" text,
	"avatar_url" text,
	"role" text DEFAULT 'user' NOT NULL,
	"plan" text DEFAULT 'free' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"onboarding_completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_uq" UNIQUE("email"),
	CONSTRAINT "users_role_chk" CHECK ("users"."role" IN ('user', 'admin')),
	CONSTRAINT "users_plan_chk" CHECK ("users"."plan" IN ('free', 'student_pro', 'pro', 'enterprise')),
	CONSTRAINT "users_status_chk" CHECK ("users"."status" IN ('active', 'suspended', 'deleted'))
);
--> statement-breakpoint
CREATE TABLE "workspace_quotas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"period" text NOT NULL,
	"quota_type" text DEFAULT 'ai_credits_monthly' NOT NULL,
	"used" integer DEFAULT 0 NOT NULL,
	"quota_limit" integer NOT NULL,
	"reset_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_quotas_ws_period_type_uq" UNIQUE("workspace_id","period","quota_type"),
	CONSTRAINT "workspace_quotas_type_chk" CHECK ("workspace_quotas"."quota_type" IN ('ai_credits_monthly', 'ai_requests_daily', 'ocr_monthly', 'storage_kb')),
	CONSTRAINT "workspace_quotas_non_negative_chk" CHECK ("workspace_quotas"."used" >= 0 AND "workspace_quotas"."quota_limit" >= 0)
);
--> statement-breakpoint
CREATE TABLE "workspaces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text DEFAULT 'Không gian học tập' NOT NULL,
	"slug" text NOT NULL,
	"persona" text DEFAULT 'student' NOT NULL,
	"persona_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"timezone" text DEFAULT 'Asia/Ho_Chi_Minh' NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspaces_user_slug_uq" UNIQUE("user_id","slug"),
	CONSTRAINT "workspaces_persona_chk" CHECK ("workspaces"."persona" IN ('student', 'educator', 'pro', 'team'))
);
--> statement-breakpoint
CREATE TABLE "chat_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"tool_calls" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_messages_role_chk" CHECK ("chat_messages"."role" IN ('user', 'assistant', 'tool'))
);
--> statement-breakpoint
CREATE TABLE "fixed_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"title" text NOT NULL,
	"category" text DEFAULT 'class' NOT NULL,
	"is_recurring" boolean DEFAULT true NOT NULL,
	"day_of_week" smallint,
	"specific_date" date,
	"start_time" text NOT NULL,
	"end_time" text NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fixed_blocks_category_chk" CHECK ("fixed_blocks"."category" IN ('class', 'work', 'personal', 'busy_once')),
	CONSTRAINT "fixed_blocks_source_chk" CHECK ("fixed_blocks"."source" IN ('manual', 'ocr_timetable', 'chat')),
	CONSTRAINT "fixed_blocks_times_chk" CHECK ("fixed_blocks"."start_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "fixed_blocks"."end_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "fixed_blocks_recurrence_chk" CHECK (("fixed_blocks"."is_recurring" = true AND "fixed_blocks"."day_of_week" BETWEEN 0 AND 6) OR ("fixed_blocks"."is_recurring" = false AND "fixed_blocks"."specific_date" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"deadline_at" timestamp with time zone NOT NULL,
	"priority" text DEFAULT 'medium' NOT NULL,
	"color" text DEFAULT '#3b82f6' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goals_ws_id_uq" UNIQUE("workspace_id","id"),
	CONSTRAINT "goals_priority_chk" CHECK ("goals"."priority" IN ('high', 'medium', 'low')),
	CONSTRAINT "goals_status_chk" CHECK ("goals"."status" IN ('active', 'completed', 'at_risk', 'archived'))
);
--> statement-breakpoint
CREATE TABLE "graduation_milestones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"key" text NOT NULL,
	"title" text NOT NULL,
	"category" text NOT NULL,
	"status" text DEFAULT 'not_started' NOT NULL,
	"current_value" double precision DEFAULT 0 NOT NULL,
	"target_value" double precision DEFAULT 1 NOT NULL,
	"unit" text DEFAULT 'mục' NOT NULL,
	"target_year" integer DEFAULT 4 NOT NULL,
	"deadline_date" date,
	"notes" text,
	"is_public" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "graduation_milestones_ws_key_uq" UNIQUE("workspace_id","key"),
	CONSTRAINT "graduation_milestones_category_chk" CHECK ("graduation_milestones"."category" IN ('community', 'certificate', 'mandatory_course', 'career')),
	CONSTRAINT "graduation_milestones_status_chk" CHECK ("graduation_milestones"."status" IN ('not_started', 'in_progress', 'completed')),
	CONSTRAINT "graduation_milestones_values_chk" CHECK ("graduation_milestones"."current_value" >= 0 AND "graduation_milestones"."target_value" > 0 AND "graduation_milestones"."target_year" BETWEEN 1 AND 10)
);
--> statement-breakpoint
CREATE TABLE "notification_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"type" text NOT NULL,
	"channel" text DEFAULT 'web_push' NOT NULL,
	"reference_key" text,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text DEFAULT 'sent' NOT NULL,
	CONSTRAINT "notification_logs_ws_ref_uq" UNIQUE("workspace_id","reference_key"),
	CONSTRAINT "notification_logs_type_chk" CHECK ("notification_logs"."type" IN ('session_reminder', 'morning_brief', 'evening_checkin', 'overload_alert', 'class_prep', 'event_prep', 'demo_test')),
	CONSTRAINT "notification_logs_channel_chk" CHECK ("notification_logs"."channel" IN ('web_push', 'email', 'in_app')),
	CONSTRAINT "notification_logs_status_chk" CHECK ("notification_logs"."status" IN ('sent', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"user_agent" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_error_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_subscriptions_ws_endpoint_uq" UNIQUE("workspace_id","endpoint")
);
--> statement-breakpoint
CREATE TABLE "study_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"task_id" uuid NOT NULL,
	"goal_id" uuid NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"ai_motivation_note" text,
	"reminded_at" timestamp with time zone,
	"reschedule_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "study_sessions_status_chk" CHECK ("study_sessions"."status" IN ('scheduled', 'completed', 'missed', 'rescheduled')),
	CONSTRAINT "study_sessions_time_range_chk" CHECK ("study_sessions"."end_at" > "study_sessions"."start_at" AND "study_sessions"."reschedule_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "subject_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	"category" text DEFAULT 'board_note' NOT NULL,
	"title" text NOT NULL,
	"note" text,
	"ai_summary" text,
	"score_value" text,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"asset_key" text,
	"asset_mime_type" text,
	"asset_size_bytes" integer,
	"is_public" boolean DEFAULT false NOT NULL,
	"captured_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subject_items_category_chk" CHECK ("subject_items"."category" IN ('bonus_point', 'board_note', 'homework', 'exam_score', 'resource')),
	CONSTRAINT "subject_items_asset_size_chk" CHECK ("subject_items"."asset_size_bytes" IS NULL OR "subject_items"."asset_size_bytes" >= 0)
);
--> statement-breakpoint
CREATE TABLE "subjects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"code" text,
	"lecturer" text,
	"room" text,
	"credits" integer,
	"semester" text DEFAULT 'HK1 2026-2027' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"final_score_10" double precision,
	"category_group" text DEFAULT 'major' NOT NULL,
	"color" text DEFAULT '#2563eb' NOT NULL,
	"notes" text,
	"is_public" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subjects_ws_id_uq" UNIQUE("workspace_id","id"),
	CONSTRAINT "subjects_status_chk" CHECK ("subjects"."status" IN ('active', 'completed', 'archived')),
	CONSTRAINT "subjects_category_group_chk" CHECK ("subjects"."category_group" IN ('general', 'foundation', 'major', 'elective')),
	CONSTRAINT "subjects_score_credits_chk" CHECK (("subjects"."final_score_10" IS NULL OR ("subjects"."final_score_10" >= 0 AND "subjects"."final_score_10" <= 10)) AND ("subjects"."credits" IS NULL OR ("subjects"."credits" >= 0 AND "subjects"."credits" <= 30)))
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"goal_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"estimated_minutes" integer NOT NULL,
	"order_index" integer DEFAULT 0 NOT NULL,
	"difficulty" text DEFAULT 'medium' NOT NULL,
	"status" text DEFAULT 'todo' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tasks_ws_id_uq" UNIQUE("workspace_id","id"),
	CONSTRAINT "tasks_difficulty_chk" CHECK ("tasks"."difficulty" IN ('easy', 'medium', 'hard')),
	CONSTRAINT "tasks_status_chk" CHECK ("tasks"."status" IN ('todo', 'in_progress', 'done')),
	CONSTRAINT "tasks_bounds_chk" CHECK ("tasks"."estimated_minutes" > 0 AND "tasks"."order_index" >= 0)
);
--> statement-breakpoint
CREATE TABLE "user_preferences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"display_name" text DEFAULT 'Người dùng' NOT NULL,
	"sleep_start" text DEFAULT '23:00' NOT NULL,
	"sleep_end" text DEFAULT '06:30' NOT NULL,
	"preferred_slots" jsonb DEFAULT '["evening","morning","afternoon"]'::jsonb NOT NULL,
	"default_session_minutes" integer DEFAULT 60 NOT NULL,
	"max_daily_study_minutes" integer DEFAULT 180 NOT NULL,
	"break_minutes" integer DEFAULT 15 NOT NULL,
	"remind_before_minutes" integer DEFAULT 15 NOT NULL,
	"morning_brief_time" text DEFAULT '07:30' NOT NULL,
	"evening_checkin_time" text DEFAULT '21:30' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_preferences_workspace_uq" UNIQUE("workspace_id"),
	CONSTRAINT "user_preferences_times_chk" CHECK ("user_preferences"."sleep_start" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "user_preferences"."sleep_end" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "user_preferences"."morning_brief_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "user_preferences"."evening_checkin_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "user_preferences_durations_chk" CHECK ("user_preferences"."default_session_minutes" > 0 AND "user_preferences"."max_daily_study_minutes" > 0 AND "user_preferences"."break_minutes" >= 0 AND "user_preferences"."remind_before_minutes" >= 0)
);
--> statement-breakpoint
ALTER TABLE "ai_usage_logs" ADD CONSTRAINT "ai_usage_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_usage_logs" ADD CONSTRAINT "ai_usage_logs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_profiles" ADD CONSTRAINT "public_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_profiles" ADD CONSTRAINT "public_profiles_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_ai_keys" ADD CONSTRAINT "user_ai_keys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_ai_keys" ADD CONSTRAINT "user_ai_keys_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_quotas" ADD CONSTRAINT "workspace_quotas_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_quotas" ADD CONSTRAINT "workspace_quotas_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_blocks" ADD CONSTRAINT "fixed_blocks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_blocks" ADD CONSTRAINT "fixed_blocks_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "graduation_milestones" ADD CONSTRAINT "graduation_milestones_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "graduation_milestones" ADD CONSTRAINT "graduation_milestones_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_sessions" ADD CONSTRAINT "study_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_sessions" ADD CONSTRAINT "study_sessions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_sessions" ADD CONSTRAINT "study_sessions_ws_task_fk" FOREIGN KEY ("workspace_id","task_id") REFERENCES "public"."tasks"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_sessions" ADD CONSTRAINT "study_sessions_ws_goal_fk" FOREIGN KEY ("workspace_id","goal_id") REFERENCES "public"."goals"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subject_items" ADD CONSTRAINT "subject_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subject_items" ADD CONSTRAINT "subject_items_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subject_items" ADD CONSTRAINT "subject_items_ws_subject_fk" FOREIGN KEY ("workspace_id","subject_id") REFERENCES "public"."subjects"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subjects" ADD CONSTRAINT "subjects_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subjects" ADD CONSTRAINT "subjects_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_ws_goal_fk" FOREIGN KEY ("workspace_id","goal_id") REFERENCES "public"."goals"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_usage_logs_ws_created_idx" ON "ai_usage_logs" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "ai_usage_logs_user_created_idx" ON "ai_usage_logs" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "ai_usage_logs_created_status_idx" ON "ai_usage_logs" USING btree ("created_at","status");--> statement-breakpoint
CREATE INDEX "ai_usage_logs_request_id_idx" ON "ai_usage_logs" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "public_profiles_visibility_slug_idx" ON "public_profiles" USING btree ("visibility","slug");--> statement-breakpoint
CREATE INDEX "user_ai_keys_user_idx" ON "user_ai_keys" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "users_role_plan_idx" ON "users" USING btree ("role","plan");--> statement-breakpoint
CREATE INDEX "workspace_quotas_user_period_idx" ON "workspace_quotas" USING btree ("user_id","period");--> statement-breakpoint
CREATE UNIQUE INDEX "workspaces_user_default_uq" ON "workspaces" USING btree ("user_id") WHERE "workspaces"."is_default" = true;--> statement-breakpoint
CREATE INDEX "workspaces_user_id_idx" ON "workspaces" USING btree ("user_id","id");--> statement-breakpoint
CREATE INDEX "chat_messages_ws_created_idx" ON "chat_messages" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "fixed_blocks_ws_recurring_day_idx" ON "fixed_blocks" USING btree ("workspace_id","is_recurring","day_of_week");--> statement-breakpoint
CREATE INDEX "fixed_blocks_ws_date_idx" ON "fixed_blocks" USING btree ("workspace_id","specific_date");--> statement-breakpoint
CREATE INDEX "goals_ws_status_deadline_idx" ON "goals" USING btree ("workspace_id","status","deadline_at");--> statement-breakpoint
CREATE INDEX "graduation_milestones_ws_status_year_idx" ON "graduation_milestones" USING btree ("workspace_id","status","target_year");--> statement-breakpoint
CREATE INDEX "notification_logs_ws_sent_idx" ON "notification_logs" USING btree ("workspace_id","sent_at");--> statement-breakpoint
CREATE INDEX "push_subscriptions_ws_active_idx" ON "push_subscriptions" USING btree ("workspace_id","is_active");--> statement-breakpoint
CREATE INDEX "push_subscriptions_endpoint_idx" ON "push_subscriptions" USING btree ("endpoint");--> statement-breakpoint
CREATE INDEX "study_sessions_ws_time_idx" ON "study_sessions" USING btree ("workspace_id","start_at","end_at");--> statement-breakpoint
CREATE INDEX "study_sessions_ws_status_start_idx" ON "study_sessions" USING btree ("workspace_id","status","start_at");--> statement-breakpoint
CREATE INDEX "study_sessions_cron_reminder_idx" ON "study_sessions" USING btree ("status","start_at") WHERE "study_sessions"."status" = 'scheduled' AND "study_sessions"."reminded_at" IS NULL;--> statement-breakpoint
CREATE INDEX "study_sessions_ws_goal_idx" ON "study_sessions" USING btree ("workspace_id","goal_id");--> statement-breakpoint
CREATE INDEX "study_sessions_ws_task_idx" ON "study_sessions" USING btree ("workspace_id","task_id");--> statement-breakpoint
CREATE INDEX "subject_items_ws_subject_captured_idx" ON "subject_items" USING btree ("workspace_id","subject_id","captured_at");--> statement-breakpoint
CREATE INDEX "subject_items_ws_category_idx" ON "subject_items" USING btree ("workspace_id","category");--> statement-breakpoint
CREATE INDEX "subject_items_ws_public_idx" ON "subject_items" USING btree ("workspace_id","is_public") WHERE "subject_items"."is_public" = true;--> statement-breakpoint
CREATE INDEX "subjects_ws_semester_status_idx" ON "subjects" USING btree ("workspace_id","semester","status");--> statement-breakpoint
CREATE INDEX "subjects_ws_public_idx" ON "subjects" USING btree ("workspace_id","is_public") WHERE "subjects"."is_public" = true;--> statement-breakpoint
CREATE INDEX "tasks_ws_goal_order_idx" ON "tasks" USING btree ("workspace_id","goal_id","order_index");--> statement-breakpoint
CREATE INDEX "tasks_ws_status_idx" ON "tasks" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "user_preferences_user_idx" ON "user_preferences" USING btree ("user_id");