# V2 Cloud SaaS Expansion Blueprint & Execution Map

> Chỉ đọc file này khi lập kế hoạch hoặc thực thi **v2 Cloud SaaS** trên nhánh `v2/cloud-saas`.
> **Mốc bảo vệ v1.0:** Đã khóa an toàn tại git tag `v1.0-lhu-baseline` (commit `92a8e34`, giữ nguyên bản nộp LHU + 25/25 test + trọn bộ `docs/report/*`).

## 1. Quyết định đã chốt (Phiên 0)
- **Thứ tự triển khai:** Chuẩn kỹ thuật **`B → A`** (Multi-tenant Cloud Core trước → Adaptive Persona & Public CV sau) để tránh viết lại tầng dữ liệu 2 lần.
- **Cloud Stack:** **Supabase Postgres** (`drizzle-orm/pg-core`, Transaction Pooler) + **Supabase Auth** (`@supabase/ssr`: Google OAuth + Email OTP) + **Vercel** (App Router + HTTPS Cron) + **Cloudflare R2** (0đ egress cho ảnh CV Public & Vault) + **Resend** (Email Digest fallback).
- **Thương hiệu:** Tạm trì hoãn đặt tên; tách toàn bộ nhận diện vào `src/config/brand.ts` để rebrand 1 chỗ duy nhất về sau.
- **Kinh tế AI:** Managed AI (Server lo 100%) + Atomic Freemium Quota (`Free` 25 AI + 3 OCR/tháng, `Student Pro`, `Pro`, `Campus/Enterprise`) + BYOK ẩn mã hóa `AES-256-GCM`. Nhờ kiến trúc lai, 75–80% tác vụ tốn 0đ AI → ~\$0.08–\$0.15/active user/tháng.

## 2. Kiến trúc Sản phẩm: 1 Lõi Chung + Adaptive Persona Layer
- **4 Persona Pack trên cùng 1 lõi** (hỗ trợ nhiều Workspace trên 1 tài khoản):
  - `student`: `Lịch học | Môn học (8 HK, GPA 4.0) | Hoạt động (ĐRL) | Lộ trình (PVCĐ, CV)`.
  - `educator`: `Lịch giảng | Lớp & Học phần | Hội thảo & NCKH | Hồ sơ Học thuật`.
  - `pro`: `Lịch làm việc | Dự án & Khách hàng | Sự kiện & Networking | Sự nghiệp & Portfolio`.
  - `team`: `Lịch Team & Deep Work | Dự án / Sprint | Đào tạo & Sự kiện | OKR/KPI & Năng lực`.
- **Public Shareable CV (`/p/[slug]`):** SSR + Dynamic OpenGraph + 3 chế độ (`private | unlisted | public`) + PIN hash + hết hạn + **Verified Proof** (minh chứng thật) + **QR Code** trên PDF A4.

## 3. Bản đồ 10 Phiên Thực thi Chuyên sâu (1 Phiên = 1 Miền + 1 Exit Gate)

| Phiên | Mục tiêu chuyên sâu | File ngữ cảnh cần mở đầu phiên | Exit Gate (Điều kiện đóng phiên) |
| :--- | :--- | :--- | :--- |
| **Phiên 1** | **Postgres Schema & Migrations:** Chuyển Drizzle `sqlite-core` → `pg-core`, 11 bảng cũ thêm `user_id` + `workspace_id`, 5 bảng mới (`users`, `workspaces`, `public_profiles`, `ai_usage_logs`, `user_ai_keys`, kèm `workspace_quotas`), indexes & migration chuẩn. | `DB_SCHEMA.md`, `SECURITY_TENANCY.md`, `DECISIONS.md` | `drizzle-kit generate` + migrate sạch trên Supabase Postgres + test ràng buộc FK/Unique. |
| **Phiên 2** | **Supabase Auth & Tenant Guard:** Cài `@supabase/ssr`, Google Login + Email OTP, tạo `requireWorkspaceContext()` & workspace auto-bootstrap khi user đăng nhập lần đầu, bật RLS chặn `anon`. | `SECURITY_TENANCY.md`, `API_CONTRACTS.md` | Integration test **IDOR Matrix** pass (User A không chạm được data User B). |
| **Phiên 3** | **DAL & API Refactor (Batch 1 — Core):** Tạo `src/server/repositories/`, bỏ singleton `id = 1`, refactor Preferences, Fixed Blocks, Goals, Tasks, Schedule, Sessions, Subjects. | `DB_SCHEMA.md`, `API_CONTRACTS.md`, `SECURITY_TENANCY.md` | 25/25 unit test pass + integration test CRUD scoped theo `workspaceId`. |
| **Phiên 4** | **DAL & API Refactor (Batch 2 — Extended):** Refactor Subject Items, Graduation/Portfolio, Chat, Timetable OCR, Push + chuẩn hóa `ApiError`, `x-request-id`, structured logger, `src/config/brand.ts`. | `API_CONTRACTS.md`, `ARCHITECTURE.md`, `SECURITY_TENANCY.md` | 0 raw `db.*` trong `src/app/api/**`; 100% route qua Zod + envelope chuẩn. |
| **Phiên 5** | **AI Cost Guard, Atomic Quota & Encrypted BYOK:** Transaction khấu trừ quota chống race condition, log token/USD vào `ai_usage_logs`, mã hóa `AES-256-GCM` cho `user_ai_keys`, fallback/circuit breaker. | `SECURITY_TENANCY.md`, `ARCHITECTURE.md`, `TESTING_RUNBOOK.md` | Stress test 10 request song song không vượt quota; crypto round-trip test pass. |
| **Phiên 6** | **Cloudflare R2 & Media Pipeline:** Thay `data/uploads/` → R2 S3 client, validate magic bytes, nén WebP < 400KB, phục vụ ảnh an toàn & xóa object khi xóa bản ghi. | `SECURITY_TENANCY.md`, `API_CONTRACTS.md` | Upload/đọc/xóa R2 hoạt động thật + test chặn file giả MIME/quá dung lượng. |
| **Phiên 7** | **Adaptive Persona Engine & Multi-Workspace UI:** Dựng `PersonaRegistry` khai báo 4 vai trò (tab, copywriting, module flags), luồng Onboarding chọn vai trò + Workspace Switcher. | `V2_EXPANSION_PLAN.md`, `ARCHITECTURE.md` | Chuyển đổi 4 Persona & nhiều Workspace mượt, không rải `if/else` cứng khắp UI. |
| **Phiên 8** | **Public CV `/p/[slug]` ("Verified Proof") & QR PDF:** Trang SSR + OpenGraph + allowlist `PublicPortfolioDTO` + PIN hash + rate-limit + QR Code tự động trên PDF A4. | `SECURITY_TENANCY.md`, `API_CONTRACTS.md` | Test PII Firewall chứng minh payload SSR không lộ email/notes/internal IDs. |
| **Phiên 9** | **Cloud Cron Worker & Email Digest:** Chuyển `worker/index.ts` sang `/api/cron/*` có `CRON_SECRET` + `ON CONFLICT DO NOTHING` idempotency + Email Digest fallback qua Resend + `vercel.json`. | `ARCHITECTURE.md`, `SECURITY_TENANCY.md` | Test gọi cron đúp 2 lần cùng phút chỉ phát đúng 1 thông báo. |
| **Phiên 10** | **Admin Telemetry `/admin`, AI Evals, CI & E2E:** Dashboard MAU/cost-per-user/CV views, bộ AI Eval 20–30 ca mẫu, GitHub Actions CI (`lint+typecheck+test+build`), Playwright E2E & Full `saas-audit`. | `TESTING_RUNBOOK.md`, `SECURITY_TENANCY.md` | CI xanh 100%, E2E pass, sẵn sàng deploy production lên Vercel. |
