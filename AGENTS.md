# StudyFlow AI / v2 Cloud SaaS — Project Rules (Always-On)

> **Giữ file này ≤ 80 dòng.** Không nhồi chi tiết kiến trúc/schema/lịch sử vào đây để tiết kiệm token mỗi lượt chat.

## 1. Tóm tắt dự án & Nhánh hiện tại
- **Nguồn gốc v1.0 (đã khóa tại tag `v1.0-lhu-baseline`):** Đồ án LHU (Next.js 15 PWA, SQLite local, 25/25 test).
- **Nhánh hiện tại (`v2/cloud-saas`):** Mở rộng lên Multi-tenant Cloud SaaS (1 lõi chung + Adaptive Persona 4 vai trò + Public CV `/p/[slug]` Verified Proof). Tên thương hiệu tạm tách vào `src/config/brand.ts`.
- **Stack v2 đã chốt:** Next.js 15 (App Router, TypeScript), Tailwind + `shadcn/ui`, Vercel AI SDK (`ai` + `@ai-sdk/google`), `zod`, **Supabase Postgres** (`drizzle-orm/pg-core`), **Supabase Auth** (`@supabase/ssr`), **Vercel** (App + HTTPS Cron), **Cloudflare R2** (0đ egress), **Resend** (Email fallback).

## 2. Nguyên tắc kỹ thuật bất biến (Không được vi phạm)
1. **Kiến trúc lai (Hybrid AI + Deterministic Core):** AI chỉ hiểu ngôn ngữ, OCR Vision, rã mục tiêu, viết thông báo. Thuật toán TypeScript thuần (`src/lib/scheduler/`, `grades`, `gpa`, `drl`, `readiness`) chịu trách nhiệm 100% tính khung giờ trống, **0% trùng lịch**, điểm số & quá tải. Cấm để LLM ghi trực tiếp lịch vào DB.
2. **AI Routing & Gemini 3.x:** Không hardcode model; luôn gọi qua `src/lib/ai/provider.ts`. Giữ 2-phase `maxSteps: 1` trong `/api/chat` (AI SDK v4 mất `thought_signature` nếu `maxSteps > 1`); cấm thêm `gemini-2.5-*`.
3. **Zero-IDOR Multi-Tenancy (v2):** Mọi private API gọi `requireWorkspaceContext()` (dùng `supabase.auth.getUser()`, cấm `getSession()`). Cấm raw `db.*` trong route handler; mọi query đi qua `src/server/repositories/` có `workspaceId`. Quota AI phải trừ nguyên tử trong Postgres.
4. **Timezone & Idempotency:** Lưu `timestamptz` (UTC) trên Postgres, định dạng theo `workspace.timezone` (mặc định `Asia/Ho_Chi_Minh`). Mọi Push/Cron dùng `referenceKey` UNIQUE (`ON CONFLICT DO NOTHING`) chống gửi trùng.
5. **Windows / PowerShell 5.1:** Dùng `npm.cmd`/`npx.cmd` + `$LASTEXITCODE` (không `&&`); `npm.cmd run dev` (không `--turbopack`); không chạy `npm.cmd run build` đè `.next` đang chạy (dùng `$env:NEXT_DIST_DIR='.next-verify'`).

## 3. Chiến lược đọc ngữ cảnh tiết kiệm Quota (Lazy Context Loading)
**BẮT BUỘC:** Đầu phiên chat mới CHỈ đọc **1 file** `docs/ai-context/CURRENT_STATE.md`. KHÔNG tự đọc toàn bộ `docs/ai-context/`; chỉ mở đúng file khi tác vụ chạm mảng đó:

| Khi làm việc với... | Chỉ đọc file này |
| :--- | :--- |
| Trạng thái dự án, phiên đang làm, bước tiếp theo | `docs/ai-context/CURRENT_STATE.md` |
| Lộ trình 10 phiên v2, stack Cloud, 4 Persona, Public CV | `docs/ai-context/V2_EXPANSION_PLAN.md` |
| Auth, chống IDOR, RLS, Atomic Quota, BYOK, R2, PII `/p/[slug]` | `docs/ai-context/SECURITY_TENANCY.md` |
| Chuẩn JSON API, Error Codes, Zod, Phân tầng `src/server/`, Logging | `docs/ai-context/API_CONTRACTS.md` |
| Lý do quyết định kiến trúc & Trade-off (ADR chống refactor ngược) | `docs/ai-context/DECISIONS.md` |
| Chiến lược 4 tầng Test, AI Evals, CI & Definition of Done | `docs/ai-context/TESTING_RUNBOOK.md` |
| Kiến trúc tổng thể, AI Model Routing, Worker/PWA, cây thư mục | `docs/ai-context/ARCHITECTURE.md` |
| Drizzle Schema, bảng, quan hệ & bất biến dữ liệu | `docs/ai-context/DB_SCHEMA.md` |
| Rubric LHU (v1.0) / Lịch sử thay đổi *(chỉ mở khi tra cứu)* | `docs/ai-context/RUBRIC_DEMO.md`, `CHANGELOG.md` |

## 4. Giao thức đóng phiên (Audit + Auto-Sync)
- Cuối mỗi phiên có chạm Auth/DB/API/Quota/R2/Cron/`/p/[slug]`: kích hoạt skill `saas-audit` (`.agents/skills/saas-audit/SKILL.md`).
- Trước khi kết thúc phiên: **bắt buộc** kích hoạt skill `project-memory` (`.agents/skills/project-memory/SKILL.md`) để cập nhật `CURRENT_STATE.md` (≤ 65 dòng), file chuyên biệt liên quan và nối 1 dòng ≤ 20 từ vào `CHANGELOG.md`.
