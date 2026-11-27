# Current Project State

> **File duy nhất AI cần đọc khi mở phiên chat mới.** Luôn giữ ≤ 65 dòng; ghi đè thay vì nối dài.
> **Cập nhật lần cuối:** 2026-11-27

## 1. Trạng thái hiện tại
- **Giai đoạn:** **HOÀN TẤT TRỌN BỘ PHASE 1 → PHASE 6 (6A–6C)** — Sản phẩm **StudyFlow AI** đạt chuẩn Zero-Friction toàn diện, sẵn sàng demo hội đồng LHU hoặc mở rộng thêm mảng Hoạt động ngoại khóa / Điểm rèn luyện (Phase 7 nếu user chọn).
- **Kiểm chứng mới nhất:** `vitest` **11/11 pass**, `tsc --noEmit` **0 lỗi**, `worker/index.ts` (`WORKER_SMOKE_OK`).
- **Môi trường:** `.env.local` có API key Gemini Free Tier + VAPID keys; 2-phase Tool Calling (`maxSteps: 1`) trên pool Gemini 3.x.

## 2. Toàn bộ các giai đoạn đã hoàn tất
- [x] **Phase 1–4 (MVP đầy đủ):** Next.js 15, Drizzle SQLite (10 bảng), Deterministic Scheduler (0% trùng + stress test 60 kịch bản), AI Tools + OCR TKB + Voice `vi-VN`, Auto-Reschedule 1 chạm + Overload Advisor, PWA + Web Push Worker (`node-cron` + `concurrently`) + `.ics` + Demo Reset.
- [x] **Smart Subject Vault & UI Declutter:** Môn học 2 tầng, quăng/dán `Ctrl+V` ảnh vào Chat AI tự nhận môn & tóm tắt Vision, Global Lightbox phóng to ảnh từ Chat/Voice, dropdown Mục tiêu 1 dòng.
- [x] **Phase 5 (5A–5D):** `AI Cram Sheet`, `Trợ lý Tính điểm Quá trình` (`grades.ts`), `Focus Mode "Vào học ngay"` (`/?focus=`), `Proactive Class Prep` (`worker/index.ts` nhắc trước giờ lên lớp 30p + `/?subject=`).
- [x] **Phase 6 (6A–6C — Zero-Friction Automation):**
  - **6A:** Quét ảnh TKB tự trích Phòng/Giảng viên/Mã môn & đồng bộ thẳng sang `subjects`.
  - **6B:** Ảnh đề bài / tin nhắn Zalo có deadline quăng vào Chat → vừa cất vào môn, vừa tự chạy Deterministic Scheduler xếp lịch 0% trùng trong 1 bước.
  - **6C:** `MissedSessionsBanner` 1 chạm xếp bù phiên lỡ ở quá khứ + Bản tin sáng 07:30 trong `worker/index.ts` tự báo gộp số phiên bị lỡ hôm qua.

## 3. Hướng mở rộng tiếp theo (Chờ user chọn)
- Ý tưởng **Hoạt động bên ngoài của trường (ĐRL / Hội thảo / CLB / Sự kiện Khoa)**: Bóc ảnh Poster sự kiện tự né lịch, Kho minh chứng Điểm Rèn Luyện (`ĐRL Tracker`), và Mô phỏng Dry-Run *"Đi sự kiện này có bị trễ deadline đồ án không?"*.
- Hoặc chuyển sang **Hồ sơ Báo cáo PDF (CLO 3)** & **Slide thuyết trình + phản biện (CLO 1 & 4)**.

## 4. Lưu ý môi trường Windows
- Node.js **v22.14.0**; dùng `npm.cmd` / `npx.cmd` trong PowerShell 5.1; chạy cả Web + Worker bằng `npm.cmd run dev`.
- Luôn dùng `$env:NEXT_DIST_DIR='.next-verify'` khi chạy `next build` kiểm thử để không phá `.next` của server dev đang chạy.
