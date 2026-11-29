# Current Project State

> **File duy nhất AI cần đọc khi mở phiên chat mới.** Luôn giữ ≤ 65 dòng; ghi đè thay vì nối dài.
> **Cập nhật lần cuối:** 2026-11-29

## 1. Trạng thái hiện tại
- **Bản v1.0 (Đồ án LHU):** Đã khóa an toàn tại git tag **`v1.0-lhu-baseline`** (commit `92a8e34`, giữ nguyên Phase 1–8D, 25/25 Vitest, trọn bộ `docs/report/*`).
- **Nhánh đang làm việc:** **`v2/cloud-saas`** — Triển khai mở rộng Cloud SaaS theo thứ tự chuẩn kỹ thuật **`B → A`**.
- **Stack v2 đã chốt:** **Supabase Postgres** (`drizzle-orm/pg-core`) + **Supabase Auth** (`@supabase/ssr`) + **Vercel** + **Cloudflare R2** + **Resend**. Tên thương hiệu tạm trì hoãn (sẽ gom vào `src/config/brand.ts`).
- **Tiến độ v2:** Đã hoàn tất **Phiên 0 (Baseline Lock & v2 Technical RFC + Bộ doc/skill chuẩn SaaS)**; codebase ứng dụng hiện vẫn đang ở nền tảng v1.0 sạch (25/25 test, 0 lỗi TS) sẵn sàng vào Phiên 1.

## 2. Các mốc đã hoàn tất
- [x] **v1.0 (Phase 1–8D + Report):** MVP Scheduler 0% trùng, AI Tools/OCR/Voice, Subject Vault/Cram/Grades/Focus, Lịch 30 ngày/What-If/ĐRL, Lộ trình 4 năm (GPA 4.0, PVCĐ, AI Portfolio/CV) & Hồ sơ LHU (`v1.0-lhu-baseline`).
- [x] **v2 Phiên 0 (Baseline & RFC):** Tag `v1.0-lhu-baseline`, tách nhánh `v2/cloud-saas`, khóa stack Supabase+Vercel+R2, lập bộ contract (`SECURITY_TENANCY`, `API_CONTRACTS`, `DECISIONS`, `TESTING_RUNBOOK`), bản đồ 10 phiên trong `V2_EXPANSION_PLAN.md` và skill `saas-audit`.

## 3. Lộ trình v2 Cloud SaaS (Đang chờ Phiên 1)
- [ ] **Phiên 1:** Postgres Schema (`pg-core`), 11 bảng cũ + `user_id`/`workspace_id`, 5 bảng mới + `workspace_quotas`, Drizzle migrations.
- [ ] **Phiên 2:** Supabase Auth (`@supabase/ssr`) + `requireWorkspaceContext()` + RLS chặn `anon` + Integration test IDOR Matrix.
- [ ] **Phiên 3–4:** DAL `src/server/repositories/` + Refactor toàn bộ API routes + Zod + `ApiError` + `src/config/brand.ts`.
- [ ] **Phiên 5–6:** Atomic AI Quota + `ai_usage_logs` + Encrypted BYOK (`AES-256-GCM`) + Cloudflare R2 Media Pipeline.
- [ ] **Phiên 7–10:** Adaptive Persona Engine (4 vai trò) + Public CV `/p/[slug]` (PII Firewall + QR) + Cloud Cron/Resend + `/admin`, AI Evals, CI & E2E.

## 4. Luật kỹ thuật sống còn (Bắt buộc nhớ)
1. **Gemini 3.x:** Giữ 2-phase `maxSteps: 1` trong `/api/chat` (`ADR-002`); không hardcode model; không dùng `gemini-2.5-*`.
2. **Zero-IDOR:** Server Auth chỉ dùng `supabase.auth.getUser()` (cấm `getSession()`); cấm raw `db.*` trong route handler; resource ngoài workspace trả `404`.
3. **Windows / PowerShell 5.1:** Dùng `npm.cmd`/`npx.cmd` + `$LASTEXITCODE`; không `--turbopack`; không `npm.cmd run build` đè `.next` đang chạy (dùng `$env:NEXT_DIST_DIR='.next-verify'`).

## 5. Việc tiếp theo (Bắt đầu Phiên 1 trong phiên chat mới)
1. Chuẩn bị biến môi trường Supabase (`DATABASE_URL` pooler + `DIRECT_URL`) trong `.env.local` (hoặc chạy Postgres local/Supabase project mới).
2. Mở phiên chat mới cho **Phiên 1 (Postgres Schema & Multi-Tenant Migrations)** — chỉ đọc `CURRENT_STATE.md`, `DB_SCHEMA.md`, `SECURITY_TENANCY.md`, `DECISIONS.md` theo 2 nhịp: chốt Schema Spec trước → code & chạy migration test sau.
