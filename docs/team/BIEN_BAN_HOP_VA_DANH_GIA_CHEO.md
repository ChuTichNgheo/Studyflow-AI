# Nhật ký Biên bản Họp Nhóm & Bảng Đánh giá Chéo Thành viên (CLO 4)

- **Học phần**: Nhập môn ngành — Khoa Công nghệ Thông tin, Trường Đại học Lạc Hồng
- **Giảng viên hướng dẫn**: Nguyễn Vũ Duy Quang
- **Thành viên tham dự đầy đủ (4/4)**:
  1. Nguyễn Thành Lộc (`126000081`) — Nhóm trưởng
  2. Tống Phước Gia Phát (`126000969`)
  3. Phạm Hoàng Gia Bảo (`126001165`)
  4. Phan Minh Quân (`126002534`)

---

## 1. Tổng hợp 5 Biên bản Họp Nhóm Định kỳ

### Biên bản Họp số 01 — Khởi động Đề tài & Khảo sát Nhu cầu Sinh viên LHU
- **Thời gian**: 28/10/2026 (19:30 – 20:45) | **Hình thức**: Họp trực tiếp tại LHU & Google Meet
- **Tham dự**: 4/4 thành viên (Lộc, Phát, Bảo, Quân)
- **Nội dung thảo luận**:
  - Thống nhất bài toán thực tế của sinh viên LHU: xếp lịch học tránh trùng TKB, lưu ảnh minh chứng điểm cộng/tài liệu môn học, theo dõi ĐRL/KN-PVCĐ và xuất CV thực tập.
  - Phân tích nhược điểm khi chỉ dùng ChatGPT (dễ bịa giờ học, không kết nối TKB/điểm số thật).
- **Quyết định chốt & Phân công**:
  - Chốt đề tài **StudyFlow AI (WorkAgent)** theo kiến trúc Lai *Hybrid AI + Deterministic Core*.
  - Bảo thu thập Phiếu ĐRL 3 Mục chính thức của LHU và định mức điểm KN-PVCĐ; Lộc thiết kế kiến trúc tổng thể; Phát phác thảo luồng chụp ảnh/tài liệu; Quân thiết kế luồng Lộ trình 4 năm & CV.

### Biên bản Họp số 02 — Chốt Kiến trúc Dữ liệu, Bảo mật & Lộ trình 6 Tuần
- **Thời gian**: 06/11/2026 (20:00 – 21:15) | **Hình thức**: Google Meet
- **Tham dự**: 4/4 thành viên (Lộc, Phát, Bảo, Quân)
- **Nội dung thảo luận**:
  - Chốt stack kỹ thuật: Next.js 15, Supabase PostgreSQL (17 bảng + RLS + `btree_gist`), Cloudflare R2, Vercel AI SDK + Gemini 3.x.
  - Thảo luận bài toán kết nối với Cổng ME LHU (`me.lhu.edu.vn`): thống nhất **không yêu cầu mật khẩu ME LHU** để bảo vệ an toàn tài khoản sinh viên, thay bằng cơ chế **Copy-Paste Parser (0đ AI) + OCR ảnh chụp màn hình ME App**.
- **Quyết định chốt & Phân công**:
  - Lộc hoàn thiện lõi Deterministic Scheduler 0% trùng lịch và Auth Zero-IDOR.
  - Phát chuẩn bị luồng lưu ảnh/tài liệu lên Cloudflare R2 và nén ảnh WebP ≤ 400KB.
  - Bảo chốt bảng quy đổi LHU (`+10đ` tham dự, `+20đ` hiến máu/khám sức khỏe).
  - Quân xây dựng bộ tiêu chí kiểm thử và tường lửa PII cho Public CV `/p/[slug]`.

### Biên bản Họp số 03 — Review Bản Chạy thử Lõi Lịch trình & Kho Môn học
- **Thời gian**: 18/11/2026 (19:30 – 21:00) | **Hình thức**: Họp nhóm thực hành
- **Tham dự**: 4/4 thành viên (Lộc, Phát, Bảo, Quân)
- **Nội dung thảo luận**:
  - Chạy thử tính năng What-If sự kiện trường, Auto-Reschedule 1 chạm và OCR Thời khóa biểu.
  - Phát hiện 2 nhu cầu cấp thiết từ trải nghiệm thực tế: (1) nút Camera trên máy tính/PWA mới chỉ mở trình chọn file chưa mở camera trực tiếp; (2) sinh viên cần tải trực tiếp file PDF slide môn học chứ không chỉ ảnh.
- **Quyết định chốt & Phân công**:
  - Phát bổ sung `CameraCaptureModal` (WebRTC + lưới căn bảng) và mở khóa upload/xem trước tài liệu PDF ≤ 15MB kèm nâng cấp AI Cram Sheet đọc PDF.
  - Bảo chuyển đổi hoàn toàn logic ĐRL từ nền 70đ chung sang đúng **Phiếu ĐRL 3 Mục LHU** (Mục I 40đ, Mục II KN-PVCĐ 40đ thưởng vượt trần +5đ = 45đ, Mục III 20đ, 6 bậc xếp loại).

### Biên bản Họp số 04 — Hoàn thiện CV Studio 4 Mẫu & Nghiệm thu Kiểm thử Tự động
- **Thời gian**: 01/12/2026 (20:00 – 21:30) | **Hình thức**: Google Meet
- **Tham dự**: 4/4 thành viên (Lộc, Phát, Bảo, Quân)
- **Nội dung thảo luận**:
  - Đánh giá giao diện xuất CV Markdown cũ còn đơn điệu; thống nhất chọn **4 mẫu CV A4 thiết kế hiện đại** (*Xanh Dương Pill*, *Vàng Kem*, *Đen Trắng Studio*, *Navy Sóng*) giữ nguyên dữ liệu 100% thật và mã QR Verified Proof.
  - Chạy rà soát toàn bộ bộ kiểm thử tự động: phát hiện 2 test cũ đang kiểm tra nền ĐRL 70đ → cập nhật đồng bộ theo Phiếu ĐRL 3 Mục LHU mới.
- **Quyết định chốt & Phân công**:
  - Quân chốt 4 mẫu CV A4 Live Preview và hoàn tất chạy kiểm thử toàn hệ thống (**34/34 file · 133/133 Vitest PASS**, `tsc` 0 lỗi, `eslint` 0 cảnh báo).
  - Cả 4 thành viên bắt đầu biên soạn Báo cáo PDF mới và chuẩn bị bộ dữ liệu demo trực tiếp.

### Biên bản Họp số 05 — Tổng duyệt Báo cáo PDF & Chạy thử Demo Trực tiếp 4 Người
- **Thời gian**: 05/12/2026 (08:00 – 09:30) | **Hình thức**: Tổng duyệt trực tiếp
- **Tham dự**: 4/4 thành viên (Lộc, Phát, Bảo, Quân)
- **Nội dung thảo luận**:
  - Thống nhất phương án **không dùng Slide PowerPoint** mà **Demo App trực tiếp 4 người nối tiếp** (tổng 9.5 phút) để thể hiện rõ năng lực thực chiến của sản phẩm.
  - Kiểm tra chính tả, định dạng A4 của `BAO_CAO_DO_AN_CUOI_KY.pdf` và chạy bấm giờ từng lượt demo (Lộc → Phát → Bảo → Quân) cùng 12 câu hỏi phản biện Hội đồng (mỗi thành viên chuẩn bị 3 câu).
- **Quyết định chốt**:
  - Đóng gói hoàn chỉnh hồ sơ báo cáo PDF, hồ sơ làm việc nhóm và bộ `docs/demo-kit/` sẵn sàng bảo vệ trước Giảng viên hướng dẫn **Nguyễn Vũ Duy Quang**.

---

## 2. Bảng Đánh giá Chéo & Xác nhận Mức độ Đóng góp Thành viên

*Thang đánh giá từng tiêu chí từ 1–10 điểm; mức độ hoàn thành được cả 4 thành viên thống nhất công khai trong buổi họp tổng duyệt ngày 05/12/2026.*

| STT | Họ và tên | MSSV | Đúng tiến độ | Chất lượng công việc | Tinh thần hợp tác & Thuyết trình | Tỷ lệ đóng góp | Xác nhận (Ký tên) |
| :-: | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | **Nguyễn Thành Lộc** | `126000081` | 10/10 | 10/10 | 10/10 | **25%** | *(Đã xác nhận)* |
| 2 | **Tống Phước Gia Phát** | `126000969` | 10/10 | 10/10 | 10/10 | **25%** | *(Đã xác nhận)* |
| 3 | **Phạm Hoàng Gia Bảo** | `126001165` | 10/10 | 10/10 | 10/10 | **25%** | *(Đã xác nhận)* |
| 4 | **Phan Minh Quân** | `126002534` | 10/10 | 10/10 | 10/10 | **25%** | *(Đã xác nhận)* |
| | **Tổng tỷ lệ đóng góp** | | | | | **100%** | **Thống nhất 4/4** |
