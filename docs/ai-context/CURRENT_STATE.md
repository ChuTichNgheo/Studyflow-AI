# Current Project State

> **File duy nhất AI cần đọc khi mở phiên chat mới.** Luôn giữ ≤ 65 dòng; ghi đè thay vì nối dài.
> **Cập nhật lần cuối:** 2026-11-28

## 1. Trạng thái hiện tại
- **Giai đoạn:** **HOÀN TẤT 100% SẢN PHẨM (PHASE 1 → PHASE 8D) & TRỌN BỘ HỒ SƠ BÁO CÁO LHU (PDF + MD + SLIDE + PHẢN BIỆN)** — Sản phẩm **StudyFlow AI** sẵn sàng nộp và thuyết trình bảo vệ trước Hội đồng ĐH Lạc Hồng (LHU).
- **Kiểm chứng mới nhất:** `vitest` **25/25 pass** (9 file test), `tsc --noEmit` **0 lỗi**, đã xuất trực tiếp **`docs/report/BAO_CAO_DO_AN_STUDYFLOW_AI.pdf`** (344 KB).
- **Môi trường:** `.env.local` có API key Gemini Free Tier + VAPID keys; 2-phase Tool Calling (`maxSteps: 1`) trên pool Gemini 3.x.

## 2. Toàn bộ các giai đoạn đã hoàn tất
- [x] **Phase 1–4 (MVP đầy đủ):** Next.js 15, Drizzle SQLite, Deterministic Scheduler (0% trùng + stress test 60 kịch bản), AI Tools + OCR TKB + Voice `vi-VN`, Auto-Reschedule 1 chạm + Overload Advisor, PWA + Web Push Worker (`node-cron` + `concurrently`) + `.ics` + Demo Reset.
- [x] **Phase 5–6 (Smart Subject Vault & Zero-Friction):** Môn học 2 tầng, dán ảnh `Ctrl+V`, Lightbox, `AI Cram Sheet`, Tính điểm quá trình (`grades.ts`), `Focus Mode`, `Proactive Class Prep` 30p, TKB OCR đồng bộ Phòng/GV, ảnh đề bài vừa lưu môn vừa tự xếp lịch, `MissedSessionsBanner`.
- [x] **Lịch 30 ngày + Phase 7 (7A–7B):** Lịch `30 ngày` nổi bật Đồ án/Kiểm tra; `What-If Dry-Run` + OCR Poster sự kiện; ĐRL Tracker (`drl.ts`) + Worker nhắc sự kiện trường 30p (`event-prep.ts`).
- [x] **Phase 8 (8A–8D — Đồng hành 4 Năm Đại học):**
  - **8A:** Tách tab `Hoạt động` (`ActivitiesWorkspace.tsx`) trên thanh 4 trụ cột `Lịch học | Môn học | Hoạt động | Lộ trình`.
  - **8B:** Vòng đời 8 Học kỳ, Tín chỉ (`130 TC`), GPA 4.0 tất định (`gpa.ts`), nút `Kết thúc kỳ` & `Chốt điểm tổng kết`.
  - **8C:** Bảng `graduation_milestones`, bộ tính `readiness.ts`, tab `Lộ trình` gồm **Điểm Phục vụ Cộng đồng (PVCĐ)** & 6 mốc chuẩn đầu ra (TOEIC, MOS, GDQP, GDTC, Thực tập, Đồ án TN).
  - **8D:** **AI Portfolio & Xuất CV 4 năm** (`portfolio.ts`, `/api/graduation/portfolio`, `PortfolioModal.tsx`) tổng hợp 100% thành tích thật ra Markdown hoặc In/Lưu PDF.
- [x] **Hồ sơ nộp môn LHU (CLO 1–4):**
  - `docs/report/BAO_CAO_DO_AN_STUDYFLOW_AI.pdf` (xuất sẵn A4 đẹp chuẩn học thuật) + bản `.html` & `.md` dễ sửa tên/MSSV.
  - `docs/report/SLIDE_THUYET_TRINH_VA_PHAN_BIEN.md` (12 Slide + Kịch bản Live Demo 5 phút + 8 câu hỏi phản biện).

## 3. Việc cần làm của sinh viên trước giờ bảo vệ
- Điền Họ tên, MSSV, Lớp và GVHD vào `docs/report/BAO_CAO_DO_AN_STUDYFLOW_AI.html` (rồi in lại PDF nếu cần) và chụp 3–4 ảnh màn hình thật chèn vào Slide.

## 4. Lưu ý môi trường Windows
- Node.js **v22.14.0**; dùng `npm.cmd` / `npx.cmd` trong PowerShell 5.1; chạy cả Web + Worker bằng `npm.cmd run dev`.
- Luôn dùng `$env:NEXT_DIST_DIR='.next-verify'` khi chạy `next build` kiểm thử để không phá `.next` của server dev đang chạy.
