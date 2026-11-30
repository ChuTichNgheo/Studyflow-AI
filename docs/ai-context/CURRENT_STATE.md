# Current Project State

> **File duy nhất AI cần đọc khi mở phiên chat mới.** Luôn giữ ≤ 65 dòng; ghi đè thay vì nối dài.
> **Cập nhật lần cuối:** 2026-11-30

## 1. Trạng thái hiện tại
- **Bản v1.0 (Đồ án LHU):** Đã khóa an toàn tại git tag **`v1.0-lhu-baseline`** (commit `92a8e34`, Phase 1–8D, 25/25 test).
- **Nhánh đang làm việc:** **`v2/cloud-saas`** — **ĐÃ HOÀN TẤT TOÀN BỘ LỘ TRÌNH 10 PHIÊN (Phiên 0–10)**, sẵn sàng triển khai Production lên Vercel.
- **Stack v2 đã kiểm chứng thật:** **Supabase Postgres** (17 bảng + RLS/`REVOKE`/`btree_gist`) + **Supabase Auth** (`@supabase/ssr`) + **Cloudflare R2** (Live S3 client + Zero-IDOR Proxy) + **Vercel** (App + HTTPS Cron `vercel.json`) + **Resend** (Email Digest Fallback) + **GitHub Actions CI** + **Playwright E2E**.
- **Cổng chất lượng cuối cùng:** `eslint` **0 lỗi / 0 cảnh báo**, `tsc --noEmit` **0 lỗi**, **116/116 Vitest PASS** (30/30 files, gồm live Supabase Postgres + R2 + Static Guardrails), **25/25 AI Eval dry-run + 3/3 live Gemini 3.x smoke PASS (100%)**, **8/8 Playwright E2E PASS** trên production build, `next build` xanh **44 routes + Middleware**, Full `saas-audit` **PASS 7/7**.

## 2. Các mốc đã hoàn tất (10/10 Phiên v2)
- [x] **v1.0 (Phase 1–8D + Report):** MVP Scheduler 0% trùng, AI Tools/OCR/Voice, Subject Vault/Cram/Grades/Focus, Lịch 30 ngày/What-If/ĐRL, Lộ trình 4 năm & Hồ sơ LHU (`v1.0-lhu-baseline`).
- [x] **v2 Phiên 0 (Baseline & RFC):** Tag `v1.0-lhu-baseline`, nhánh `v2/cloud-saas`, bộ contract SaaS & skill `saas-audit`.
- [x] **v2 Phiên 1 (Postgres Schema & Migrations):** 17 bảng `pg-core` (`src/db/pg/`), Composite FKs, 2 migrations đã áp lên Supabase thật (RLS 17/17 + `REVOKE ALL` + `btree_gist`).
- [x] **v2 Phiên 2 (Supabase Auth & Tenant Guard):** `@supabase/ssr`, `src/middleware.ts`, `requireWorkspaceContext()`, `ensureUserAndDefaultWorkspace()`, HTTP envelope/logger, Auth routes & `/login`, 41/41 Vitest.
- [x] **v2 Phiên 3 (DAL & API Batch 1 — Core):** 8 Repositories, `schedule.service.ts`, 13 Route Handlers Core qua Postgres + Zod + Envelope, `api-client.ts`, 50/50 Vitest.
- [x] **v2 Phiên 4 (DAL & API Batch 2 — Extended & Remove SQLite):** 6 Repositories mới/mở rộng, 3 Services, 12 AI Tools & Vision/Cram/WebPush sang Postgres, 13 API routes Batch 2 (0 raw `db.*`), `brand.ts`, Full Postgres SSR, gỡ hoàn toàn SQLite, 55/55 Vitest.
- [x] **v2 Phiên 5 (AI Cost Guard, Atomic Quota & Encrypted BYOK):** `ai-plans.ts`, `byok.ts` (`AES-256-GCM` + AAD), 3 Repositories, `rate-limit.service.ts`, `ai-guard.service.ts`, Managed Circuit Breaker, `/api/settings/ai-{quota,keys}`, tab **AI & BYOK**, 69/69 Vitest.
- [x] **v2 Phiên 6 (Cloudflare R2 & Media Pipeline):** `@aws-sdk/client-s3` + `sharp`, `media-validator.ts`, `media-processor.ts` (WebP ≤ 400KB + strip EXIF), `r2.ts`, `media.service.ts` (atomic `storage_kb` + rollback), Zero-IDOR proxy `/api/uploads/[...path]`, 76/76 Vitest.
- [x] **v2 Phiên 7 (Adaptive Persona Engine, Onboarding & Multi-Workspace UI):** `PERSONA_REGISTRY` (`src/config/personas.ts`) khai báo 4 vai trò (`student | educator | pro | team`), `PLAN_WORKSPACE_LIMITS`, `users.repository.ts`, `workspace.service.ts`, API `/api/workspaces/[id]` & `/api/onboarding/complete`, `PersonaProvider`, `WorkspaceSwitcher`, `CreateWorkspaceModal`, `OnboardingModal`, 83/83 Vitest.
- [x] **v2 Phiên 8 (Public CV `/p/[slug]` Verified Proof & QR PDF A4):** `pin.ts` (scrypt + `timingSafeEqual` + signed `HttpOnly` cookie), `qr.ts` (`qrcode` SVG), PIN rate-limit (5 sai/15p/IP), `public-profiles.repository.ts`, `public-portfolio.service.ts` (Strict Allowlist `PublicPortfolioDTO`), SSR `/p/[slug]` + Dynamic OG + 3 themes, `PublicCvStudioModal` + QR PDF A4, 89/89 Vitest.
- [x] **v2 Phiên 9 (Cloud Cron Worker & Resend Email Digest):** `src/lib/cron/auth.ts` (`CRON_SECRET` + `timingSafeEqual`), đa múi giờ IANA, `src/lib/email/{resend,templates}.ts`, `notification-dispatcher.service.ts` (Atomic `ON CONFLICT DO NOTHING` + Push → Resend → In-App fallback), `cron-notifications.service.ts`, 3 routes `/api/cron/*`, `vercel.json`, 104/104 Vitest.
- [x] **v2 Phiên 10 (Admin Telemetry `/admin`, AI Evals, CI & Playwright E2E):** `requireAdminContext()` + optional `ADMIN_BOOTSTRAP_EMAILS`, `admin-telemetry.{repository,service}.ts` (0 PII), `GET /api/admin/telemetry`, `/admin` Dashboard, 25-case AI Eval Suite (`tests/evals/`), `eslint.config.mjs` (0 warn/err), `saas-guardrails.contract.test.ts`, `.github/workflows/ci.yml` (kèm Postgres 16 integration), Playwright E2E (`8/8 PASS`), **116/116 Vitest PASS**.
- [x] **v2 UX/UI 2026 Refresh:** Warm Paper Light (`#F9F9F8`) / Deep Zinc Dark (`#09090B`) + `ThemeProvider` (Light/Dark/System), `Plus Jakarta Sans` + `JetBrains Mono` (`tabular-nums`), Persona-Adaptive Accents (`student` Deep Teal, `educator` Sage, `pro` Graphite, `team` Ocean), `CommandPalette` (`Ctrl+K`), Mobile PWA Bottom Tab Bar, AI Thinking Shimmer, Ambient Focus Mode, Split `/login`, Bento Grid 2.0 `/p/[slug]` (`eslint` 0/0, `tsc` 0, `next build` xanh, 116/116 Vitest).

## 3. Luật kỹ thuật sống còn (Bắt buộc nhớ)
1. **Gemini 3.x:** Giữ 2-phase `maxSteps: 1` trong `/api/chat` (`ADR-002`); không hardcode model; không dùng `gemini-2.5-*`.
2. **Zero-IDOR, Admin Guard, PII Firewall, Cron & R2:** Server Auth chỉ dùng `supabase.auth.getUser()`; cấm raw `db.*` trong route handler; `/api/admin/**` bắt buộc `requireAdminContext()`; `/p/[slug]` chỉ đọc qua `public-portfolio.service.ts` + SQL loại `private`; `/api/cron/*` bắt buộc `requireCronAuth()` + `ON CONFLICT DO NOTHING`.
3. **Windows / PowerShell 5.1:** Dùng `npm.cmd`/`npx.cmd` + `$LASTEXITCODE`; không `--turbopack`; build kiểm chứng dùng `$env:NEXT_DIST_DIR='.next-verify'` (dọn `.next-verify` & `git checkout -- tsconfig.json` sau build).

## 4. Việc tiếp theo (Go-Live Production trên Vercel)
1. Commit sạch nhánh `v2/cloud-saas` và push lên GitHub để kích hoạt pipeline CI (`.github/workflows/ci.yml`).
2. Cấu hình biến môi trường production trên Vercel (Supabase, Gemini, `BYOK_ENCRYPTION_KEY`, `CRON_SECRET`, Cloudflare R2, Resend, VAPID, `ADMIN_BOOTSTRAP_EMAILS`) và deploy.
3. Chốt tên thương hiệu chính thức tại 1 file duy nhất `src/config/brand.ts` và gắn domain thật.
