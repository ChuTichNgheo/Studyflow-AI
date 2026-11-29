# LHU Rubric, Demo Script & Defense Talking Points

> Chỉ đọc file này khi phục vụ Demo, chỉnh sửa Báo cáo PDF (CLO 3), hoặc chuẩn bị Slide thuyết trình & phản biện (CLO 1 & CLO 4).

## 1. Tiêu chí chấm điểm (Rubric LHU — Nhập môn ngành)
- **CLO 2 — Sản phẩm & Ứng dụng AI (30%):** Web PWA Full-stack 4 trụ cột (`Lịch học | Môn học | Hoạt động | Lộ trình`), AI đa phương thức (Zod Structured Output, Tool Calling, Vision OCR TKB/Đề bài/Poster, Voice `vi-VN`, AI Cram Sheet, AI Portfolio/CV) kết hợp lõi thuật toán tất định 0% trùng lịch.
- **CLO 3 — Hồ sơ Báo cáo PDF (30%):** Đã hoàn thiện trọn bộ trong `docs/report/`:
  - `docs/report/BAO_CAO_DO_AN_STUDYFLOW_AI.pdf` (A4 xuất sẵn, 344 KB)
  - `docs/report/BAO_CAO_DO_AN_STUDYFLOW_AI.html` (chỉnh Họ tên/MSSV/Lớp/GVHD rồi `Ctrl+P` xuất lại PDF)
  - `docs/report/BAO_CAO_DO_AN_STUDYFLOW_AI.md` (đầy đủ 6 chương, sơ đồ Mermaid, ERD 11 bảng, bảng test **25/25 Vitest + 60-trial stress test**, chuẩn IEEE).
- **CLO 1 — Thuyết trình & Phản biện (20%):** Đã có kịch bản 12 Slide, lộ trình Live Demo 5 phút và 8 câu hỏi phản biện mẫu trong `docs/report/SLIDE_THUYET_TRINH_VA_PHAN_BIEN.md`.
- **CLO 4 — Làm việc nhóm & Quản lý (20%):** Nhật ký tăng trưởng đầy đủ Phase 0 → Phase 8D trong `docs/ai-context/CHANGELOG.md` và Git history.

## 2. Kịch bản Demo 5 phút "Chắc thắng" trên `http://localhost:3000`
1. **Lịch 30 ngày & What-If Dry-Run (Phút 1):** Bấm tab `30 ngày` xem hạn Đồ án/Kiểm tra nổi bật → hỏi AI *"Chiều mai 14:00–17:00 có hội thảo AI +5 ĐRL, đi có trễ deadline đồ án không?"* → bấm **`Chốt tham gia & tự dời phiên bị trùng`**.
2. **Auto-Reschedule 1 chạm (Phút 2):** Bấm nút đỏ **`Vỡ kế hoạch`** → xem bảng đối chiếu Trước → Sau (0% trùng TKB & giờ ngủ) hoặc Cảnh báo quá tải.
3. **Proactive Web Push chạy thật (Phút 3):** Bấm **`Push & Demo`** → gửi thử **`🎒 Nhắc trước giờ lên lớp 30p`** hoặc **`🎫 Nhắc trước sự kiện trường 30p`** → thông báo Windows nổ thật & bấm vào nhảy đúng kho môn/ĐRL.
4. **Môn học & GPA 4.0 (Phút 4):** Vào tab **`Môn học`** → xem thanh Tính điểm quá trình, thử **`Chốt điểm tổng kết`** để GPA 4.0 & tiến độ 130 tín chỉ nhảy ngay lập tức.
5. **Đồng hành 4 năm & Xuất CV (Phút 5):** Lướt tab **`Hoạt động`** (ĐRL + chip PVCĐ) → sang tab **`Lộ trình`** (Điểm Phục vụ Cộng đồng PVCĐ + checklist TOEIC/MOS/GDQP/GDTC) → bấm **`Xuất CV / Portfolio 4 năm`**.

## 3. Luận điểm phản biện cốt lõi (Chi tiết 8 câu ở `docs/report/SLIDE_THUYET_TRINH_VA_PHAN_BIEN.md`)
- **Khác gì ChatGPT?** ChatGPT chỉ sinh chữ tĩnh, dễ bịa ngày giờ, không nối TKB thật, không tự dời lịch, không bắn Web Push chủ động và không theo dõi vòng đời 4 năm.
- **Chống ảo giác 100%:** Mọi phép tính thời gian, 0% trùng lịch, điểm quá trình, GPA 4.0, ĐRL, PVCĐ và số liệu CV đều chạy bằng TypeScript tất định đọc từ SQLite (**25/25 Vitest pass**).
