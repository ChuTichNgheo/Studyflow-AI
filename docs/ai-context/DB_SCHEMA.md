# Database Schema Contract (v2 Multi-Tenant Postgres + Drizzle `pg-core`)

> Chỉ đọc file này khi chỉnh sửa `src/db/pg/`, viết repository/query, hoặc tạo migration.

## 1. Driver, Kết nối & Migration (v2 Cloud SaaS)
- **ORM & Driver:** `drizzle-orm/pg-core` + `postgres` (`postgres.js`).
- **Runtime Client (`src/db/pg/index.ts`):** `getPgDb()` dùng `DATABASE_URL` (Supabase Transaction Pooler port `6543`) với `prepare: false` (`ADR-004`).
- **Migrations (`drizzle.config.ts` → `drizzle/migrations/`):** dùng `DIRECT_URL` (port `5432`, fallback `DATABASE_URL`). Scripts: `db:generate`, `db:migrate`, `db:check`.
  - `0000_init_v2_multi_tenant_schema.sql`: Toàn bộ 17 bảng, Composite FKs, Composite Indexes, Unique & Check constraints.
  - `0001_rls_and_security_hardening.sql`: `CREATE EXTENSION btree_gist`, Exclusion Constraint Zero-Overlap trên `study_sessions`, `ENABLE ROW LEVEL SECURITY` trên 17/17 bảng (0 policy = deny-all) và khối portable `REVOKE ALL` + `ALTER DEFAULT PRIVILEGES` cho `anon`/`authenticated`.
- **Trạng thái chuyển tiếp:** Legacy v1.0 SQLite (`src/db/schema.ts`, `src/db/index.ts`) tạm giữ song song trong Phiên 1–2 để app cũ compile xanh và sẽ gỡ hoàn toàn ở Phiên 3–4 sau khi refactor DAL.

## 2. Quy ước Multi-Tenant & Kiểu dữ liệu
- **PK/FK:** `uuid` (`defaultRandom()`, riêng `users.id` khớp 1-1 `auth.users.id`, không FK cross-schema để migration chạy sạch trên cả Supabase lẫn CI Postgres thuần).
- **Cô lập Tenant:** 15/15 bảng nghiệp vụ có `user_id` + `workspace_id` (`uuid NOT NULL`, `ON DELETE CASCADE`). Mọi composite index đặt `workspace_id` làm cột dẫn đầu.
- **Cross-Tenant Composite FKs:** Bảng cha (`goals`, `tasks`, `subjects`) có `UNIQUE (workspace_id, id)`; bảng con (`tasks`, `study_sessions`, `subject_items`) dùng Composite FK `(workspace_id, <parent_id>)` → chặn liên kết chéo workspace ngay tại Postgres.
- **Thời gian (`ADR-003`):** Mọi mốc tuyệt đối là `timestamptz` (UTC). Single Source of Truth múi giờ là `workspaces.timezone` (đã bỏ `timezone` trùng lặp ở `user_preferences`). Ngày lịch dùng `date` (`YYYY-MM-DD`); giờ tường dùng `text` (`HH:mm` + `CHECK`).

## 3. Danh sách 6 bảng SaaS mới (`src/db/pg/schema/core.ts`)

| Bảng | Vai trò | Cột & Ràng buộc trọng yếu |
| :--- | :--- | :--- |
| `users` | Hồ sơ tài khoản (1-1 `auth.users.id`) | `id` (PK uuid), `email` (UNIQUE, PII), `full_name`, `avatar_url`, `role` (`user\|admin`), `plan` (`free\|student_pro\|pro\|enterprise`), `status` (`active\|suspended\|deleted`), `onboarding_completed_at`, `created_at`/`updated_at`. |
| `workspaces` | Đơn vị cô lập Tenant & Persona | `id`, `user_id`, `name`, `slug`, `persona` (`student\|educator\|pro\|team`), `persona_config` (`jsonb`), `timezone` (`Asia/Ho_Chi_Minh`), `is_default`. `UNIQUE (user_id, slug)`, Partial Unique `(user_id) WHERE is_default = true`. |
| `workspace_quotas` | Sổ cái Atomic AI & Storage Quota | `id`, `user_id`, `workspace_id`, `period` (`YYYY-MM`), `quota_type` (`ai_credits_monthly\|ai_requests_daily\|ocr_monthly\|storage_kb`), `used`, `quota_limit`, `reset_at`. `UNIQUE (workspace_id, period, quota_type)` phục vụ atomic `UPDATE ... WHERE used + $cost <= quota_limit`. |
| `public_profiles` | Public CV `/p/[slug]` (PII Firewall) | `id`, `user_id`, `workspace_id` (UNIQUE), `slug` (UNIQUE + regex), `visibility` (`private\|unlisted\|public`, default `private`), `display_name`, `headline`, `bio`, `avatar_asset_key`, `public_links` (`jsonb`), `theme`, `showcase_config` (`jsonb`), `pin_enabled`, `pin_hash` (`CHECK` khi bật PIN), `expires_at`, `view_count`, `published_at`. |
| `ai_usage_logs` | Nhật ký chi phí, token & độ trễ AI | `id`, `request_id` (indexed, không UNIQUE để hỗ trợ 2-phase chat `ADR-002`), `user_id`, `workspace_id`, `action_type`, `model_id`, `key_source` (`managed\|byok`), `prompt/completion/total_tokens`, `quota_cost`, `estimated_usd` (`numeric(12,6)`), `status`, `error_code`, `latency_ms`, `created_at`. |
| `user_ai_keys` | Kho BYOK mã hóa `AES-256-GCM` | `id`, `user_id`, `workspace_id`, `provider` (`google_gemini\|openai\|anthropic`), `label`, `encrypted_key`, `iv`, `auth_tag`, `key_version`, `masked_last4`, `is_active`, `last_verified_at`, `last_used_at`. `UNIQUE (workspace_id, provider)`. |

## 4. Danh sách 11 bảng nghiệp vụ đã chuyển đổi (`src/db/pg/schema/domain.ts`)

| Bảng | Nâng cấp trọng yếu từ v1.0 SQLite → v2 Postgres |
| :--- | :--- |
| `user_preferences` | Bỏ singleton `id=1` → `id` uuid + `UNIQUE (workspace_id)`; bỏ `timezone` trùng lặp; `preferred_slots` (`jsonb`); `CHECK` định dạng `HH:mm` & thời lượng dương. |
| `fixed_blocks` | Native `boolean` `is_recurring`, `smallint` `day_of_week` (`0..6`), `date` `specific_date`, `CHECK` nhất quán lịch lặp/đột xuất, index `(workspace_id, is_recurring, day_of_week)` & `(workspace_id, specific_date)`. |
| `goals` | `deadline_at` `timestamptz`, `UNIQUE (workspace_id, id)` cho Composite FK, index `(workspace_id, status, deadline_at)`. |
| `tasks` | Composite FK `(workspace_id, goal_id) -> goals(workspace_id, id)`, `UNIQUE (workspace_id, id)`, index `(workspace_id, goal_id, order_index)`. |
| `study_sessions` | 2 Composite FKs (`task`, `goal`), `start_at`/`end_at`/`reminded_at` `timestamptz`, `CHECK (end_at > start_at)`, Partial Index Cron `(status, start_at) WHERE status='scheduled' AND reminded_at IS NULL`, Exclusion Constraint `study_sessions_no_overlap_excl` (`btree_gist` half-open `[start_at, end_at)`). |
| `chat_messages` | `tool_calls` (`jsonb`), index `(workspace_id, created_at)`. |
| `push_subscriptions` | Đổi `UNIQUE (endpoint)` → `UNIQUE (workspace_id, endpoint)`, thêm `is_active` + `last_error_at`. |
| `notification_logs` | Đổi `UNIQUE (reference_key)` → `UNIQUE (workspace_id, reference_key)` chống trùng Cron theo workspace; thêm `channel` (`web_push\|email\|in_app`). |
| `subjects` | Thêm `is_public` (default `false`), `UNIQUE (workspace_id, id)`, `CHECK` `final_score_10` (`0..10`) & `credits` (`0..30`), Partial Index public. |
| `subject_items` | Composite FK `(workspace_id, subject_id)`, `tags` (`jsonb`), thay `image_path` → R2 `asset_key`/`asset_mime_type`/`asset_size_bytes`, thêm `is_public` (default `false`). |
| `graduation_milestones` | Đổi `UNIQUE (key)` → `UNIQUE (workspace_id, key)`, `deadline_date` (`date`), thêm `is_public` (default `false`). |

## 5. Bất biến dữ liệu bắt buộc bảo toàn
1. **Tách `tasks` và `study_sessions`:** Auto-Reschedule chỉ tính lại `study_sessions` chưa hoàn thành mà không mất cấu trúc mục tiêu/công việc.
2. **Thống nhất lịch bận đột xuất:** Mọi lịch bận đột xuất lưu vào `fixed_blocks` (`is_recurring = false`, `category = 'busy_once'`).
3. **Zero-Overlap Invariant:** Khóa kép ở cả Deterministic Scheduler lẫn Postgres `study_sessions_no_overlap_excl` (`EXCLUDE USING gist`).
4. **Defense-in-Depth RLS:** Toàn bộ 17 bảng bật RLS (không policy) + `REVOKE ALL` từ `anon`/`authenticated`; kiểm chứng tự động qua `src/db/pg/__tests__/schema.contract.test.ts`.
