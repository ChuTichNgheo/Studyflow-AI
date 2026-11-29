# Security, Auth & Multi-Tenancy Contract (v2 Cloud SaaS)

> Chỉ đọc file này khi code Auth, Repository/DB query, API routes, AI Quota/BYOK, Cloudflare R2 upload, Cron, hoặc Public CV `/p/[slug]`.

## 1. Auth & Session Boundary (Supabase Auth + `@supabase/ssr`)
- Dùng `@supabase/ssr` cho Server Components, Route Handlers và Middleware.
- **BẮT BUỘC gọi `supabase.auth.getUser()` trên server** (xác thực chữ ký JWT trực tiếp với Auth server). **CẤM tin `getSession()`** trong API routes/Server Actions vì cookie có thể bị giả mạo.
- Mọi private API route bắt buộc gọi đúng 1 hàm tập trung ngay dòng đầu:
  `const ctx = await requireWorkspaceContext(req)` → trả `{ userId, workspaceId, role, persona, plan }`.
- Nếu chưa đăng nhập → `401 UNAUTHORIZED`. Nếu `workspaceId` không thuộc quyền của `userId` → `404 NOT_FOUND` *(không trả `403` để chống dò ID/enumeration)*.

## 2. Zero-IDOR Data Access Layer (DAL)
- **CẤM gọi `db.select/insert/update/delete` trực tiếp trong `src/app/api/**`** (trừ health/cron đặc thù).
- Toàn bộ query đi qua `src/server/repositories/*.ts`. Mọi hàm repository nghiệp vụ bắt buộc nhận `workspaceId: string` là tham số đầu tiên và luôn kèm điều kiện:
  `and(eq(table.id, resourceId), eq(table.workspaceId, workspaceId))`.
- **Bỏ hoàn toàn singleton `id = 1`** của v1.0 (`user_preferences` chuyển sang khóa theo `workspaceId`).
- **Defense-in-Depth trên Supabase Postgres:**
  - Bật **RLS** trên toàn bộ bảng ứng dụng và **REVOKE quyền từ role `anon`/`authenticated`** trên schema ứng dụng (ngăn client gọi thẳng PostgREST bằng `NEXT_PUBLIC_SUPABASE_ANON_KEY`).
  - Server Drizzle kết nối qua `DATABASE_URL` (Supabase Transaction Pooler `prepare: false`) cho runtime và `DIRECT_URL` cho `drizzle-kit migrate`.

## 3. Atomic AI Quota & Anti-Abuse Guard
- Kiểm tra và khấu trừ quota phải thực hiện **nguyên tử (atomic)** trong Postgres để chặn race condition khi user bắn 10 request song song:
  - Dùng `UPDATE workspace_quotas SET used = used + $cost WHERE workspace_id = $1 AND period = $2 AND used + $cost <= limit RETURNING used, limit` (hoặc transaction + row lock `FOR UPDATE`).
  - Nếu AI upstream lỗi hệ thống (`5xx`/timeout) trước khi trả kết quả → hoàn lại (refund) quota đã giữ chỗ.
- Ghi đầy đủ vào `ai_usage_logs`: `requestId`, `userId`, `workspaceId`, `actionType`, `modelId`, `promptTokens`, `completionTokens`, `estimatedUsd`, `status`, `latencyMs`, `keySource` (`managed|byok`).
- Áp **Rate Limit** theo `userId` / IP cho `/api/chat`, `/api/timetable/parse`, và `/p/[slug]` (nhập PIN).

## 4. BYOK Encryption (AES-256-GCM)
- Khi Power User/Enterprise lưu API key riêng (`user_ai_keys`):
  - Mã hóa server-side bằng `AES-256-GCM` với `BYOK_ENCRYPTION_KEY` (32-byte hex/base64 trong env, không lưu trong DB), random 12-byte IV và lưu kèm `authTag` + `keyVersion` (sẵn sàng xoay khóa).
  - **Không bao giờ** trả plaintext key về client (chỉ trả `maskedLast4` + `provider` + `updatedAt`).
  - **Cấm** in key, authorization header hoặc raw env ra `console.log` / structured logs.

## 5. Public CV `/p/[slug]` — PII Firewall (Whitelist-Only)
- Trang công khai chỉ được phép đọc qua `getPublicPortfolioDTO(slug)` dùng **Allowlist trường dữ liệu**.
- **Tuyệt đối cấm rò rỉ** trong SSR HTML, Next.js RSC payload, hoặc JSON API: `email`, `phone`, `authUserId`, `workspaceId`, `chatMessages`, `privateNotes`, `aiUsageLogs`, `pushSubscriptions`, nội dung môn bị user tắt hiển thị.
- 3 chế độ: `private` (404), `unlisted` (`noindex, nofollow` meta + `X-Robots-Tag`), `public` (cho phép SEO + OpenGraph).
- Nếu bật PIN: lưu `pinHash` bằng `crypto.scrypt` + random salt; so sánh bằng `crypto.timingSafeEqual`; chặn brute-force tối đa 5 lần sai / 15 phút / IP.

## 6. Safe Media Upload (Cloudflare R2) & Cron Auth
- **R2 Upload:** Validate bằng **magic bytes** (chỉ nhận PNG, JPEG, WebP, PDF), giới hạn ≤ 5MB trước nén, nén WebP ≤ 400KB trước khi put R2. Key lưu dạng `workspaces/{workspaceId}/{category}/{uuid}.webp` (không dùng filename gốc của user). Xóa bản ghi DB phải kích hoạt xóa object tương ứng trên R2 (hoặc đưa vào queue dọn file mồ côi).
- **Cron HTTPS (`/api/cron/*`):** Bắt buộc xác thực `Authorization: Bearer <CRON_SECRET>` bằng `crypto.timingSafeEqual`. Chống bắn trùng đa instance bằng `INSERT INTO notification_logs (...) ON CONFLICT (reference_key) DO NOTHING RETURNING id` trước khi gửi Web Push / Email.
