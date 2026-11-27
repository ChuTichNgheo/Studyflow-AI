# Current Project State

> **File duy nhất AI cần đọc khi mở phiên chat mới.** Luôn giữ ≤ 65 dòng; ghi đè thay vì nối dài.
> **Cập nhật lần cuối:** 2026-11-27

## 1. Trạng thái hiện tại
- **Giai đoạn:** **Hoàn tất MVP (Phase 1 → Phase 4) + Tính năng mở rộng Smart Subject Vault (Danh sách Môn học & Kho ảnh minh chứng AI)**.
- **Kiểm chứng mới nhất:** `drizzle-kit push` OK (**10 bảng SQLite**), `vitest` **6/6 pass**, `tsc --noEmit` **0 lỗi**, `next build` thành công 0 cảnh báo (**19 API Route + `/manifest.webmanifest`**).
- **Môi trường:** `.env.local` có sẵn API key Gemini Free Tier + VAPID keys; dùng 2-phase Tool Calling (`maxSteps: 1` → tóm tắt text) trên pool Gemini 3.x.

## 2. Toàn bộ tính năng đã hoàn thiện
- [x] **Phase 1 — Foundation & Deterministic Engine:** Next.js 15, Drizzle SQLite (10 bảng), Deterministic Scheduler (`src/lib/scheduler/`) 0% trùng lịch + stress test 60 kịch bản.
- [x] **Phase 2 — AI Đa phương thức & Split-View UI:** 6 AI Tools (lập kế hoạch, lịch bận, dời lịch, tra lịch, lưu ghi chú môn, tra cứu kho môn), OCR ảnh TKB, Voice `vi-VN`, Custom Week/Day Calendar Grid.
- [x] **Phase 3 — Auto-Reschedule 1 chạm & Overload Guard:** `POST /api/schedule/reschedule` (5 kịch bản), `overload-advisor.ts`, `PanicRescheduleDialog` (Diff Trước/Sau), `OverloadBanner`.
- [x] **Phase 4 — PWA, Web Push Worker, `.ics` & Demo Toolkit:** `manifest.ts`, icon PNG, `public/sw.js`, Web Push idempotent + `worker/index.ts` (`node-cron` + `concurrently`), xuất `.ics`, Demo Reset & `DemoToolkitModal`.
- [x] **Smart Subject Vault & UI Declutter:** Bảng `subjects` & `subject_items`, lưu ảnh cục bộ (`/api/uploads/*`), luồng 2 tầng gọn gàng (**Chọn thẻ Môn học → Xem từng tab Điểm cộng / Ảnh bảng / Bài tập / Điểm KT / Tài liệu**), quăng/dán `Ctrl+V`/kéo thả ảnh vào Chat AI tự nhận môn & tóm tắt Vision, hỏi Voice/Chat tìm ảnh hiện ngay ảnh thu nhỏ + **Global Lightbox** phóng to ngay trong Chat, render markdown in đậm chuẩn và gom thanh Mục tiêu trên Lịch thành dropdown 1 dòng.

## 3. Bước tiếp theo tùy chọn
1. Khởi động lại `npm.cmd run dev` và test thực tế tính năng quăng/dán ảnh vào Chat AI + mở tab **Môn học & Kho ảnh**.
2. Hỗ trợ viết **Hồ sơ Báo cáo PDF (CLO 3)**, **Slide thuyết trình & bộ câu hỏi phản biện (CLO 1)** hoặc tinh chỉnh thêm tính năng.

## 4. Lưu ý môi trường Windows
- Node.js **v22.14.0**; dùng `npm.cmd` / `npx.cmd` trong PowerShell 5.1; chạy cả Web + Worker bằng `npm.cmd run dev`.
- Khi chạy `next build` kiểm thử mà user đang mở `next dev`, LUÔN đặt `$env:NEXT_DIST_DIR='.next-verify'` (và xóa `.next-verify` sau đó) để không ghi đè `.next` làm mất hydration của `next dev`!
