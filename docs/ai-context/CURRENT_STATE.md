# Current Project State

> **File duy nhất AI cần đọc khi mở phiên chat mới.** Luôn giữ ≤ 65 dòng; ghi đè thay vì nối dài.
> **Cập nhật lần cuối:** 2026-11-27

## 1. Trạng thái hiện tại
- **Giai đoạn:** Hoàn tất **Phase 1**, sẵn sàng bước sang **Phase 2 (AI Đa phương thức & Giao diện Split-View)**.
- **Kiểm chứng mới nhất:** `drizzle-kit push` OK (8 bảng), `db:seed` OK (8 phiên mẫu, 0% trùng), `vitest` **6/6 pass** (gồm stress test 60 kịch bản ngẫu nhiên), `tsc --noEmit` 0 lỗi, `next build` thành công (Next.js 15.5.29).
- **Tên ứng dụng:** `StudyFlow AI` · **Calendar UI:** Custom Week/Day Grid (Tailwind + Framer Motion).

## 2. Quyết định kỹ thuật đã xác nhận chạy thật
- **Database:** SQLite (`data/studyflow.db`, WAL + FK) + Drizzle ORM + `better-sqlite3` (cài mượt không lỗi trên Windows Node 22.14.0).
- **Lõi Deterministic Scheduler (`src/lib/scheduler/`):** Thuần TypeScript, múi giờ cố định `Asia/Ho_Chi_Minh`, phân bổ 3 lớp (Balanced Pacing → Full Daily Cap → Emergency Relaxation), bộ kiểm tra bất biến độc lập `verifyScheduleInvariants()`, sẵn hàm `computeReschedulePlan()` cho Phase 3.
- **AI Routing (`src/lib/ai/provider.ts`):** Đã cấu hình 4 tầng `.env` (`gemini-4-carbon`, `gemini-4-neon`, `gemini-4-hydrogen`, `gemini-3.8-flash`) kèm `withModelFallback()`.

## 3. Lộ trình 4 Phase
- [x] **Phase 1 — Foundation & Deterministic Engine:** Next.js 15, Drizzle SQLite (8 bảng + seed), Deterministic Scheduler + Auto-Reschedule core + 6/6 Vitest, API `/api/health`, `/api/preferences`, `/api/fixed-blocks`, `/api/schedule`.
- [ ] **Phase 2 — AI Đa phương thức & Split-View UI:** Chat Agent + Tool Calling (Backward Planning), OCR ảnh TKB (Gemini Vision), Voice `vi-VN`, Split-View UI (Chat + Custom Week/Day Calendar + CRUD session/TKB).
- [ ] **Phase 3 — Auto-Reschedule 1 chạm & Overload Guard:** Nút "Vỡ kế hoạch", dời lịch qua Chat, Diff trước/sau + Framer Motion, Overload Advisor bằng `gemini-4-carbon`.
- [ ] **Phase 4 — PWA, Web Push Worker, `.ics` & Demo Toolkit:** Service Worker, `node-cron` + `concurrently`, nút Demo Push ngay, xuất `.ics`, nút Reset dữ liệu mẫu.

## 4. Next Actions (Phase 2)
1. Yêu cầu user tạo `.env.local` từ `.env.example` và điền `GOOGLE_GENERATIVE_AI_API_KEY` để test AI thật.
2. Xây `src/lib/ai/{prompts.ts, schemas.ts, tools.ts}` + `/api/chat` (streaming + Tool Calling tạo mục tiêu & tự xếp lịch bằng Deterministic Engine) + `/api/timetable/parse` (Multimodal Vision OCR ảnh TKB) + `/api/sessions/[id]`.
3. Dựng giao diện **Split-View** (`src/components/chat/*` + `src/components/calendar/*`): Chat AI + Voice `vi-VN` + Modal xem trước ảnh TKB + Custom Week/Day Calendar Grid tương tác thời gian thực.

## 5. Lưu ý môi trường Windows
- Node.js **v22.14.0**; PowerShell 5.1 chặn `npm.ps1` và không hỗ trợ `&&` → luôn dùng `npm.cmd` / `npx.cmd` và `; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }`.
