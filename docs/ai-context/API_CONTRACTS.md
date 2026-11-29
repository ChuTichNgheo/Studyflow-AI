# API & Service Contracts (v2 Cloud SaaS)

> Chỉ đọc file này khi thiết kế/refactor `src/app/api/**`, `src/server/**`, client fetchers, hoặc chuẩn hóa lỗi & logging.

## 1. JSON Response Envelope (Bắt buộc đồng nhất trên mọi Route mới/refactor)
- **Thành công:**
  ```json
  { "ok": true, "data": {}, "meta": { "requestId": "uuid", "pagination": null, "quota": null } }
  ```
- **Thất bại:**
  ```json
  { "ok": false, "error": { "code": "VALIDATION_ERROR", "message": "Mô tả dễ hiểu", "details": null, "requestId": "uuid" } }
  ```
- Mọi response đính kèm header `x-request-id: <uuid>`. Client luôn đọc `res.ok` + `body.ok` thông qua 1 wrapper `src/lib/http/api-client.ts`.

## 2. Bảng mã lỗi chuẩn (`src/lib/http/errors.ts`)
| `error.code` | HTTP | Khi nào dùng |
| :--- | :---: | :--- |
| `VALIDATION_ERROR` | `400` | Sai Zod schema (body, query, params, file MIME/size). |
| `UNAUTHORIZED` | `401` | Chưa đăng nhập hoặc Supabase JWT hết hạn/không hợp lệ. |
| `FORBIDDEN` | `403` | Đã đăng nhập nhưng thiếu vai trò (VD: không phải admin/owner workspace). |
| `NOT_FOUND` | `404` | Tài nguyên không tồn tại **hoặc** thuộc workspace khác (chống IDOR enumeration). |
| `CONFLICT` | `409` | Trùng `slug`, trùng unique key, hoặc xung đột phiên bản dữ liệu. |
| `QUOTA_EXCEEDED` | `402` | Hết hạn mức AI/OCR gói Free (trả kèm `meta.quota` để UI mở modal nâng cấp). |
| `RATE_LIMITED` | `429` | Vượt tần suất request/phút hoặc nhập sai PIN `/p/[slug]` quá 5 lần (kèm `Retry-After`). |
| `AI_UPSTREAM_UNAVAILABLE` | `503` | Toàn bộ pool Gemini 429/503/timeout (app lõi vẫn hoạt động bình thường). |
| `INTERNAL_ERROR` | `500` | Lỗi không mong đợi (không bao giờ trả stack trace hay SQL error ra client). |

## 3. Phân tầng mã nguồn Server (`src/server/`)
Giữ rõ 3 lớp để AI không trộn logic HTTP, DB và Thuật toán:
1. **Route Handler (`src/app/api/**/route.ts`):** Nhận request → tạo `requestId` → `requireWorkspaceContext` → parse `zod` → gọi Service/Repository → trả envelope chuẩn. **Tối đa ~60–80 dòng/handler.**
2. **Domain / Service (`src/lib/scheduler/*`, `src/lib/subjects/*`, `src/lib/graduation/*`, `src/server/services/*`):** Logic nghiệp vụ thuần (deterministic) và điều phối AI + Quota. Không phụ thuộc trực tiếp vào `NextRequest`.
3. **Repository (`src/server/repositories/*.ts`):** Toàn bộ Drizzle Postgres queries, luôn scoped theo `workspaceId`.

## 4. Validation, Pagination & Idempotency
- **Validation:** 100% input đi qua `zod` (`safeParse`); từ chối field thừa ở các endpoint nhạy cảm (`.strict()`).
- **Pagination:** Danh sách lớn (`chat_messages`, `subject_items`, `notification_logs`, `ai_usage_logs`) dùng cursor-based hoặc `limit` (mặc định 20, tối đa 100) + `offset/cursor`.
- **Idempotency:** Các mutation tốn chi phí hoặc dễ bị click đúp (`/api/schedule/reschedule`, `/api/fixed-blocks/bulk`, `/api/cron/*`) bảo vệ bằng transaction + unique constraint hoặc `Idempotency-Key`.

## 5. Structured Observability & Brand Config
- **Logger (`src/server/logger.ts`):** Xuất 1 dòng JSON/event chứa `{ ts, level, requestId, route, userId?, workspaceId?, latencyMs, status, modelId?, fallbackUsed?, errorCode? }`. Không log PII hoặc secret.
- **Brand Config (`src/config/brand.ts`):** Tập trung `appName`, `tagline`, `ownerTeam`, `primaryColor`, `publicDomain`, `supportEmail` tại 1 file duy nhất để đổi thương hiệu v2 mà không phải find-replace toàn codebase.
