-- ============================================================================
-- v2 Phase 1: Defense-in-Depth RLS, Privilege Revocation & Zero-Overlap Guard
-- ============================================================================

-- 1. Enable btree_gist extension for mathematical Zero-Overlap invariant
CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint

-- 2. Enforce Zero-Overlap at Postgres engine level for scheduled study_sessions
-- Half-open interval [start_at, end_at) allows back-to-back sessions (e.g. 19:00-20:00 & 20:00-21:00)
-- while physically blocking any overlapping scheduled slots inside the same workspace.
ALTER TABLE "public"."study_sessions"
  ADD CONSTRAINT "study_sessions_no_overlap_excl"
  EXCLUDE USING gist (
    "workspace_id" WITH =,
    tstzrange("start_at", "end_at", '[)') WITH &&
  )
  WHERE ("status" = 'scheduled');--> statement-breakpoint

-- 3. Enable default-deny Row Level Security on all 17 application tables
-- Intentionally NO permissive policies: all app access goes through Next.js Server + Drizzle DAL.
ALTER TABLE "public"."users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."workspaces" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."workspace_quotas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."public_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."ai_usage_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."user_ai_keys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."user_preferences" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."fixed_blocks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."goals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."tasks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."study_sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."chat_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."push_subscriptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."notification_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."subjects" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."subject_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."graduation_milestones" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

-- 4. Revoke direct Data API (PostgREST) privileges from Supabase anon & authenticated roles
-- Guarded via pg_roles so the exact same migration succeeds on both Supabase Cloud and vanilla CI Postgres.
DO $$
DECLARE
  target_role text;
BEGIN
  FOREACH target_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = target_role) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', target_role);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', target_role);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', target_role);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', target_role);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', target_role);
    END IF;
  END LOOP;
END $$;
