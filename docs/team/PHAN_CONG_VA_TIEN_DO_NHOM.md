# Hồ sơ Phân công Công việc & Tiến độ Thực hiện Nhóm (CLO 4)

- **Trường**: Trường Đại học Lạc Hồng (LHU) — Khoa Công nghệ Thông tin
- **Học phần**: Nhập môn ngành
- **Giảng viên hướng dẫn**: Nguyễn Vũ Duy Quang
- **Đề tài**: *Xây dựng nền tảng trợ lý điều phối học tập đa phương thức StudyFlow AI (WorkAgent) tích hợp chuẩn ĐRL/KN-PVCĐ và CV Studio cho sinh viên Đại học Lạc Hồng*
- **Thời gian thực hiện**: 6 tuần (Từ 26/10/2026 đến 05/12/2026)

---

## 1. Danh sách Thành viên & Phân chia Vai trò (Chia đều 25% / thành viên)

| STT | Họ và tên | MSSV | Vai trò | Phân hệ phụ trách chính | Tỷ trọng đóng góp |
| :-: | :--- | :---: | :--- | :--- | :---: |
| 1 | **Nguyễn Thành Lộc** | `126000081` | **Nhóm trưởng** | Kiến trúc tổng thể Cloud SaaS, Lõi AI Agent 2-Phase (`maxSteps: 1`), Thuật toán Deterministic Scheduler (0% trùng lịch), Mô phỏng What-If, Auto-Reschedule & Điều phối tích hợp | **25%** |
| 2 | **Tống Phước Gia Phát** | `126000969` | Thành viên | Trải nghiệm Đa phương thức: Chụp ảnh trực tiếp (WebRTC `CameraCaptureModal`), Tải & xem tài liệu môn học PDF (≤ 15MB), Kho Môn học, AI Cram Sheet & Kịch bản Demo Màn 2 | **25%** |
| 3 | **Phạm Hoàng Gia Bảo** | `126001165` | Thành viên | Nghiệp vụ đặc thù Đại học Lạc Hồng: Chuẩn hóa Phiếu ĐRL 3 Mục (0–100đ), Quy tắc KN-PVCĐ (`+10đ/+20đ`, thưởng vượt trần `40đ → 45đ`), Trung tâm Đồng bộ ME LHU (Copy-Paste 0đ AI & OCR ME App) & Demo Màn 3 | **25%** |
| 4 | **Phan Minh Quân** | `126002534` | Thành viên | Lộ trình 4 năm (`4N`), CV Studio A4 với 4 mẫu thiết kế đẹp, Public CV `/p/[slug]` & QR Verified Proof (Tường lửa PII), Kiểm thử tự động QA (Vitest/E2E) & Demo Màn 4 | **25%** |
| | **Tổng cộng** | | **4 thành viên** | **Phủ trọn vẹn 4 trụ cột sản phẩm + Hồ sơ báo cáo + Demo trực tiếp** | **100%** |

---

## 2. Bảng Phân rã Công việc (WBS) & Ma trận Trách nhiệm (RACI)

*Quy ước RACI: **R** = Người trực tiếp thực hiện (Responsible), **A** = Người chịu trách nhiệm nghiệm thu (Accountable), **C** = Người góp ý chuyên môn (Consulted), **I** = Người được thông báo tiến độ (Informed).*

| Mã WBS | Gói công việc | Đầu ra bàn giao (Deliverable) | Lộc (`126000081`) | Phát (`126000969`) | Bảo (`126001165`) | Quân (`126002534`) | Trạng thái |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **W1** | Khảo sát bài toán sinh viên LHU & quy chế ĐRL/KN-PVCĐ | Bản đặc tả yêu cầu & Phiếu ĐRL 3 Mục LHU | A | C | **R** | C | Hoàn thành |
| **W2** | Thiết kế kiến trúc lai, CSDL 17 bảng Postgres & bảo mật RLS/Zero-IDOR | Sơ đồ kiến trúc, Drizzle Schema, RLS migrations | **R / A** | C | C | C | Hoàn thành |
| **W3** | Lõi Deterministic Scheduler (0% trùng lịch), What-If & Auto-Reschedule | `src/lib/scheduler/*`, `api/schedule/reschedule` | **R / A** | I | C | C | Hoàn thành |
| **W4** | AI Chat Đa phương thức, Chụp ảnh trực tiếp (WebRTC) & PDF ≤ 15MB | `CameraCaptureModal`, `ChatPanel`, `media-validator`, `subject-vault` | C | **R / A** | I | C | Hoàn thành |
| **W5** | Kho Môn học, PDF Viewer nội tuyến, GPA 4.0 & AI Cram Sheet | `SubjectsWorkspace`, `cram-sheet.ts`, `gpa.ts` | C | **R / A** | C | I | Hoàn thành |
| **W6** | Bộ quy tắc LHU (`lhu-rules.ts`), Phiếu ĐRL 3 Mục tương tác & Đồng bộ ME | `lhu-rules.ts`, `drl.ts`, `me-parser.ts`, `LhuSmartImportModal` | C | I | **R / A** | C | Hoàn thành |
| **W7** | Lộ trình 4 năm (`4N`), CV Studio A4 (4 mẫu) & Public CV + QR | `templates.ts`, `render-cv-html.ts`, `PortfolioModal`, `PublicCvView` | C | C | I | **R / A** | Hoàn thành |
| **W8** | Kiểm thử 4 tầng (`tsc`, `eslint`, 133 Vitest, 25 AI Evals, 8 E2E) | Báo cáo kiểm thử 100% PASS | C | C | C | **R / A** | Hoàn thành |
| **W9** | Soạn Báo cáo PDF cuối kỳ, Biên bản họp & Diễn tập Demo 4 người | `BAO_CAO_DO_AN_CUOI_KY.pdf`, `KICH_BAN_DEMO`, `demo-kit` | **R / A** | **R** | **R** | **R** | Hoàn thành |

---

## 3. Kế hoạch Tiến độ 6 Tuần (Kế hoạch vs. Thực tế)

| Tuần | Mốc thời gian | Mục tiêu kế hoạch | Kết quả nghiệm thu thực tế | Tình trạng |
| :---: | :---: | :--- | :--- | :---: |
| **Tuần 1** | 26/10 – 01/11 | Khảo sát nỗi đau sinh viên LHU, thu thập Phiếu ĐRL 3 Mục & định mức KN-PVCĐ, chốt đề tài và kiến trúc | Chốt xong phạm vi 4 trụ cột (`Lịch`, `Môn`, `ĐRL`, `4N`) và kiến trúc Lai Hybrid AI + Deterministic Core | Đúng hạn |
| **Tuần 2** | 02/11 – 08/11 | Dựng nền tảng Next.js 15, Supabase Postgres (17 bảng + RLS + `btree_gist`), Auth & Cloudflare R2 | Hoàn thiện Multi-tenant Zero-IDOR, Atomic Quota AI & bộ DAL `src/server/repositories/` | Đúng hạn |
| **Tuần 3** | 09/11 – 15/11 | Xây dựng Deterministic Scheduler 0% trùng lịch, What-If Dry-Run, Auto-Reschedule & AI Chat 2-Phase | Hoàn tất 100% lõi xếp lịch, tích hợp Web Push / Cron nhắc lịch & Email Digest | Đúng hạn |
| **Tuần 4** | 16/11 – 22/11 | Xây dựng Kho Môn học, GPA 4.0, Lộ trình 4 năm (`4N`) & Public CV `/p/[slug]` kèm QR Verified Proof | Hoàn thiện Tường lửa PII (Allowlist), PIN gate và giao diện Bento 2.0 trên Desktop/Mobile PWA | Đúng hạn |
| **Tuần 5** | 23/11 – 29/11 | Triển khai Camera trực tiếp WebRTC, Upload/Xem PDF ≤ 15MB, Phiếu ĐRL 3 Mục LHU, Đồng bộ ME & CV Studio 4 mẫu | Hoàn thiện toàn bộ 4 giai đoạn nâng cấp chuyên sâu cho sinh viên LHU mà không cần migration DB | Đúng hạn |
| **Tuần 6** | 30/11 – 05/12 | Kiểm thử toàn diện (133/133 Vitest), biên soạn Báo cáo PDF mới, tạo Demo Kit & tổng duyệt thuyết trình 4 người | Pass 100% `typecheck`/`lint`/`vitest`, hoàn thiện `BAO_CAO_DO_AN_CUOI_KY.pdf` & sẵn sàng demo trực tiếp | Đúng hạn |

---

## 4. Công cụ & Quy trình Quản lý Dự án
- **Quản lý mã nguồn & tài liệu**: Git / GitHub kết hợp phân nhánh tính năng (`v2/cloud-saas`), chuẩn hóa cấu trúc dự án theo tài liệu ngữ cảnh `AGENTS.md` và `docs/ai-context/`.
- **Quản lý tiến độ & giao việc**: Họp đồng bộ hàng tuần (online/trực tiếp tại cơ sở LHU), rà soát bảng WBS và nghiệm thu đầu ra bằng bộ kiểm thử tự động (`npm run typecheck`, `npm run lint`, `npm test`) trước mỗi mốc bàn giao.
- **Quy trình kiểm soát chất lượng (Definition of Done)**: Mọi tính năng mới chỉ được đánh dấu hoàn thành khi có (1) Unit/Integration test kiểm chứng thuật toán tất định, (2) Không phát sinh lỗi TypeScript/ESLint, và (3) Được tối thiểu 1 thành viên khác chạy thử trên trình duyệt trước khi tổng hợp vào bản demo.
