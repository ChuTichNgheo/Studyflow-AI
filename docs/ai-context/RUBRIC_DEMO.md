# LHU Rubric, Demo Script & Defense Talking Points

> Chỉ đọc file này khi thiết kế tính năng phục vụ Demo, viết Báo cáo PDF (CLO 3), hoặc chuẩn bị Slide thuyết trình & phản biện (CLO 1 & CLO 4).

## 1. Tiêu chí chấm điểm (Rubric LHU — Nhập môn ngành)
- **CLO 2 — Sản phẩm & Ứng dụng AI (30%):** Web PWA chạy thật, UI thương mại trực quan, ứng dụng sâu AI (Structured Outputs với Zod, Tool Calling, Multimodal Vision OCR, workflow tự động), giải quyết đúng nỗi đau sinh viên.
- **CLO 3 — Hồ sơ Báo cáo PDF (30%):** Chuẩn học thuật LHU, có sơ đồ kiến trúc Hybrid AI, ERD 8 bảng, bảng test kiểm chứng 0% trùng lịch, trích dẫn chuẩn mực.
- **CLO 1 — Thuyết trình & Phản biện (20%):** Demo trực tiếp mượt mà (có nút gửi thông báo ngay + nút reset dữ liệu mẫu), trả lời thuyết phục các câu hỏi phản biện kỹ thuật.
- **CLO 4 — Làm việc nhóm & Quản lý (20%):** Phân công công việc rõ ràng, có lịch sử tiến độ (`CHANGELOG.md`, Git commits, phân chia Phase 1–4).

## 2. Bộ tính năng MVP "Chắc thắng" cần biểu diễn khi Demo
1. **Zero-Friction Input:**
   - Upload ảnh chụp Thời khóa biểu → AI đọc tự động ra các khung giờ học cố định.
   - Bấm micro nói tiếng Việt (hoặc gõ 1 câu): *"2 tuần nữa thuyết trình đồ án nhập môn ngành"* → AI tự rã việc (*Backward Planning*) và xếp kín hợp lý vào các giờ trống trên lịch.
2. **Split-View + PWA:**
   - Giao diện chia đôi Chat AI + Lịch Tuần/Ngày cập nhật thời gian thực, cài đặt được như app thật.
3. **Auto-Reschedule 1 chạm ("Chữa cháy"):**
   - Bấm **[Vỡ kế hoạch - Xếp lại hộ tôi]** hoặc nhắn *"Tối nay mình mệt quá không học nổi"* → lịch tự phân bổ lại toàn bộ phần dở dang sang ngày sau, hiện rõ thay đổi trước/sau hoặc **Cảnh báo quá tải** nếu không thể kịp deadline.
4. **Proactive Push Notifications + `.ics`:**
   - Bấm **[Gửi thử thông báo ngay]** ngay trên màn hình để Hội đồng thấy thông báo PWA nổ trực tiếp kèm câu nhắc chống trì hoãn do AI viết.
   - Xuất file `.ics` đẩy sang Google/Apple Calendar.

## 3. Luận điểm "chốt hạ" khi Hội đồng phản biện (CLO 1)
- **Hỏi: Khác gì mở ChatGPT/Gemini lên hỏi "lập lịch học giúp tôi"?**
  - *Trả lời:* Chatbot thông thường chỉ trả về đoạn chữ tĩnh, hay bịa ngày giờ (hallucination), không biết lịch học cố định thực tế của bạn, không tự đẩy lên lịch trực quan, không tự xếp lại khi vỡ kế hoạch, và không chủ động gọi dậy/nhắc học qua Push Notification.
- **Hỏi: Làm sao đảm bảo AI không xếp trùng giờ học trên trường hoặc giờ ngủ?**
  - *Trả lời:* Hệ thống dùng **Kiến trúc lai (Hybrid AI + Deterministic Scheduler)**. LLM không bao giờ tự gán timestamp trực tiếp; LLM chỉ phân tích ngữ nghĩa và rã đầu việc qua Zod Structured Output, còn toàn bộ việc tìm khoảng trống và xếp lịch do thuật toán TypeScript thuần đảm nhiệm (đã có bộ unit test chứng minh **0% trùng lịch**).
- **Hỏi: Nếu sinh viên quá tải (gần sát deadline mới nhập) thì sao?**
  - *Trả lời:* Thay vì "nhồi bừa" xuyên đêm hay bịa thêm giờ trong ngày như LLM thuần, thuật toán tính chính xác số phút thiếu (`overloadMinutes`) và kích hoạt cảnh báo quá tải kèm gợi ý cắt giảm/ưu tiên từ AI.
