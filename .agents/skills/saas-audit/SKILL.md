---
name: saas-audit
description: >-
  Run a production-grade SaaS security, multi-tenancy, cost-guard, and
  reliability audit at the end of any v2 phase touching Auth, DB repositories,
  API routes, AI Quota/BYOK, Cloudflare R2, Cron, or Public CV /p/[slug].
---

# SaaS Security & Production Readiness Audit

Mục tiêu: Đảm bảo mọi thay đổi trên nhánh `v2/cloud-saas` đạt chuẩn kỹ sư doanh nghiệp trước khi commit — không lọt lỗ hổng IDOR, race condition, rò rỉ PII hay lỗi đốt tiền AI.

## Bước 1: Chỉ kiểm tra các file vừa thay đổi (`git diff --name-only`)
Không quét lan man toàn repo; tập trung soát đúng vùng code bị tác động trong phiên.

## Bước 2: Checklist 7 Hạng mục Bắt buộc (Pass / Fail / N/A)
1. **Auth & Session Boundary:**
   - Mọi private API route gọi `requireWorkspaceContext()` ngay dòng đầu.
   - Không có `supabase.auth.getSession()` trên server (bắt buộc `getUser()`).
2. **Zero-IDOR & Tenant Isolation:**
   - Không có query `db.select/insert/update/delete` trực tiếp trong `src/app/api/**`.
   - Mọi hàm repository nhận `workspaceId` bắt buộc và lọc `and(eq(id), eq(workspaceId))`; resource ngoài workspace trả `404` (không lộ `403`).
   - Không còn phụ thuộc singleton `id = 1`.
3. **Input Validation & API Envelope:**
   - 100% body/query/params qua Zod schema; response theo đúng `docs/ai-context/API_CONTRACTS.md` (không lộ stack trace / SQL raw error).
4. **AI Cost Guard & Concurrency:**
   - Khấu trừ quota thực hiện nguyên tử trong Postgres (chống race condition request song song); có ghi `ai_usage_logs`.
   - Giữ đúng `ADR-002` (`maxSteps: 1` trong `/api/chat`, gọi qua `src/lib/ai/provider.ts`, không dùng `gemini-2.5-*`).
5. **Secrets, BYOK & PII Firewall:**
   - Không log API key, JWT, cookie, hoặc `BYOK_ENCRYPTION_KEY`.
   - Nếu chạm `/p/[slug]`: chỉ trả DTO allowlist (`PublicPortfolioDTO`), không rò `email`, `phone`, `workspaceId`, `privateNotes`; PIN được hash + rate-limit.
6. **Media (R2) & Distributed Idempotency:**
   - Upload R2 kiểm tra magic bytes + giới hạn dung lượng + key UUID.
   - Cron/Webhook xác thực `CRON_SECRET` bằng `timingSafeEqual` và chống trùng bằng `ON CONFLICT DO NOTHING`.
7. **Verification Gate:**
   - `npm.cmd run test` và `npm.cmd run typecheck` đều xanh; có ít nhất 1 test mới phủ rủi ro chính của phiên.

## Bước 3: Báo cáo gọn
Trả về bảng ngắn 7 dòng (`PASS | FAIL | N/A`). Nếu có bất kỳ mục `FAIL` nào, **bắt buộc sửa xong và kiểm chứng lại** trước khi chốt phiên hoặc kích hoạt `project-memory`.
