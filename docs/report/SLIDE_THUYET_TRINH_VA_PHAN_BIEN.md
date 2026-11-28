# KỊCH BẢN SLIDE THUYẾT TRÌNH (12 SLIDE) & PHẢN BIỆN HỘI ĐỒNG LHU (CLO 1 & CLO 4)

> **Thời lượng khuyến nghị:** 10 phút trình bày (5 phút Slide + 5 phút Live Demo trực tiếp trên `http://localhost:3000`) + 5 phút Q&A phản biện.

---

## PHẦN 1: DÀN Ý 12 SLIDE THUYẾT TRÌNH

### Slide 1 — Trang bìa
- **Tiêu đề lớn:** **STUDYFLOW AI**
- **Phụ đề:** *Trợ lý Điều phối Học tập Tự động & Đồng hành 4 năm Đại học (Hybrid AI + Deterministic Scheduler)*
- **Thông tin:** Nhóm thực hiện · Lớp · Khoa CNTT — ĐH Lạc Hồng (LHU) · Môn Nhập môn ngành.

### Slide 2 — Nỗi đau thực tế của sinh viên tín chỉ (Hook mở đầu)
- 4 vấn đề sinh viên nào cũng gặp:
  1. Lười nhập lịch thủ công lên Google Calendar / Notion → bỏ app sau 1 tuần.
  2. Tối mệt hoặc có hội thảo đột xuất → **vỡ kế hoạch domino** cả tuần.
  3. Ảnh bảng, điểm cộng, đề bài Zalo, minh chứng ĐRL trôi mất khắp nơi.
  4. Đến **Năm 3–4 mới tá hỏa** vì thiếu Điểm Phục vụ Cộng đồng (PVCĐ), thiếu TOEIC/MOS hoặc hụt GPA học bổng.

### Slide 3 — Tại sao ChatGPT/Gemini thuần không giải quyết được?
- Bảng đối chiếu ngắn 3 dòng:
  - LLM thuần chỉ trả **chữ tĩnh**, dễ **bịa ngày giờ (Hallucination)**.
  - Không biết TKB thật, không khóa lịch 0% trùng, không tự dời lịch khi vỡ kế hoạch.
  - Không bắn thông báo nhắc mang bài tập hay check-in ĐRL trước giờ.

### Slide 4 — Giải pháp: Kiến trúc lai (Hybrid AI + Deterministic Scheduler)
- *(Chèn sơ đồ khối Kiến trúc lai từ Báo cáo)*
- **Câu chốt ghi điểm:** *"AI chỉ làm việc AI giỏi (nghe hiểu, đọc ảnh OCR, rã việc Backward Planning, viết câu chống trì hoãn). Toàn bộ phép toán thời gian, 0% trùng lịch, GPA 4.0, ĐRL và Điểm PVCĐ do thuật toán TypeScript thuần đảm nhiệm — 0% ảo giác!"*

### Slide 5 — Tối ưu Chi phí & Kỹ thuật AI (Smart Pool Routing)
- Vận hành **100% miễn phí trên Google AI Studio Free Tier (>1,040 lượt/ngày)** bằng định tuyến đa model:
  - Vision OCR: `gemini-3.8-flash` | Chat Agent: `gemini-3.5-flash-lite` (500 RPD) | Worker: `gemini-3.1-flash-lite` (500 RPD).
- Thiết kế **Two-Phase Tool Calling (`maxSteps: 1`)** xử lý triệt để ràng buộc `thought_signature` trên Gemini 3.x, tốc độ phản hồi ~2.5 giây.

### Slide 6 — Thiết kế CSDL 11 bảng SQLite & Thuật toán 0% Trùng
- Trình bày gọn 4 nhóm bảng: Lịch & Scheduler (`preferences, fixed_blocks, goals, tasks, study_sessions`), AI & Push (`chat_messages, push_subscriptions, notification_logs`), Học tập 4 năm (`subjects, subject_items`), Chuẩn đầu ra (`graduation_milestones`).
- Nêu bật **Bất biến Zero-Overlap** đã vượt qua **60 kịch bản stress test ngẫu nhiên (0% lỗi)**.

### Slide 7 — Hệ sinh thái 4 Trụ cột Đồng hành 4 Năm Đại học
- Hiển thị ảnh chụp 4 tab trên thanh điều hướng:
  1. **`Lịch học`:** Tuần / Ngày / **30 ngày** nổi bật Đồ án & Kiểm tra + Vỡ kế hoạch 1 chạm + Focus Mode.
  2. **`Môn học`:** 8 học kỳ, GPA 4.0, tín chỉ tốt nghiệp (`130 TC`), AI Cram Sheet, tính điểm quá trình.
  3. **`Hoạt động`:** OCR Poster sự kiện, mô phỏng **What-If Dry-Run**, ĐRL Tracker & minh chứng ảnh.
  4. **`Lộ trình`:** Điểm Phục vụ Cộng đồng (**PVCĐ**), TOEIC, MOS, GDQP, GDTC, Thực tập, Đồ án TN & **Xuất CV 4 năm**.

### Slide 8 — Kiến trúc PWA & Background Worker Chủ động
- Chạy song song Next.js + `node-cron` Worker (`concurrently`), chống gửi trùng bằng `referenceKey`.
- 4 kịch bản nhắc thông minh: **Trước phiên học (mở Focus Mode)**, **Trước lớp học 30p (nhắc bài tập + ảnh điểm cộng)**, **Trước sự kiện trường 30p (nhắc thẻ SV + chụp ảnh check-in ĐRL)**, **Bản tin sáng 07:30 báo phiên lỡ**.

### Slide 9 — LIVE DEMO TRỰC TIẾP (5 Phút "Ăn điểm tuyệt đối" — CLO 1 & 2)
*(Chi tiết kịch bản bấm chuột ở Phần 2 bên dưới)*

### Slide 10 — Kết quả Kiểm thử & Đánh giá (25/25 Vitest Pass)
- Chụp màn hình terminal chạy `npm.cmd run test` (9 file test, **25/25 PASS**, `tsc --noEmit` **0 lỗi**).
- Bảng so sánh StudyFlow AI vs Google Calendar / Notion / ChatGPT.

### Slide 11 — Phân công công việc & Quản lý dự án (CLO 4)
- Lộ trình 8 Phase tăng trưởng liên tục (Phase 1 → Phase 8D), quản lý mã nguồn bằng Git & nhật ký `CHANGELOG.md`.

### Slide 12 — Kết luận & Hướng mở rộng
- Tóm tắt 3 giá trị cốt lõi: **Zero-Friction — 0% Trùng lịch — Đồng hành trọn 4 năm LHU**.
- Cảm ơn Hội đồng & Mời đặt câu hỏi phản biện.

---

## PHẦN 2: KỊCH BẢN LIVE DEMO 5 PHÚT (BẤM ĐÂU TRÚNG ĐÓ)

> **Chuẩn bị trước khi lên bảng 2 phút:**
> - Chạy sẵn `npm.cmd run dev` (đảm bảo cả WEB & WORKER xanh).
> - Mở `http://localhost:3000`, bấm **`Push & Demo`** → bấm **Reset dữ liệu mẫu** (nếu cần lịch sạch đẹp) và bật **Web Push** trên trình duyệt.

1. **Phút 1 — Zero-Friction & Lịch 30 ngày:**
   - Bấm tab **`30 ngày`** cho Hội đồng thấy ngay các mốc Đồ án (đỏ) & Kiểm tra (vàng) nổi bật trên toàn tháng.
   - Bấm micro nói (hoặc gõ): *"Chiều mai 14:00 đến 17:00 trường có hội thảo AI cộng 5 điểm rèn luyện, mình đi có bị trễ deadline đồ án không?"*
   - Chỉ vào thẻ **What-If Dry-Run** (`✅ Đi được · Kịp deadline`) → bấm luôn **`Chốt tham gia & tự dời phiên bị trùng`** cho lịch tự chạy mượt mà!
2. **Phút 2 — Chữa cháy 1 chạm (`Vỡ kế hoạch`):**
   - Bấm nút đỏ **`Vỡ kế hoạch`** góc phải → chọn *Tối nay mệt không học được* → xem bảng đối chiếu Trước → Sau (0% trùng giờ ngủ & TKB).
3. **Phút 3 — Proactive Push Notification chạy thật:**
   - Bấm **`Push & Demo`** → chọn **`🎒 Nhắc trước giờ lên lớp 30p`** (hoặc **`🎫 Nhắc trước sự kiện trường 30p`**) → bấm **Gửi thử thông báo ngay** → thông báo hệ thống Windows nổ ngay góc màn hình! Bấm vào thông báo → tự mở đúng kho môn học/ĐRL.
4. **Phút 4 — Kho Môn học & Đề cương AI:**
   - Vào tab **`Môn học`** → mở môn **Toán rời rạc** → chỉ thanh **Tính điểm quá trình** (`Qua môn / Khá / Giỏi`), thử **Chốt điểm tổng kết** thấy GPA 4.0 nhảy lập tức.
5. **Phút 5 — Tầm nhìn 4 năm (Hoạt động → Lộ trình → Xuất CV):**
   - Lướt nhanh tab **`Hoạt động`** (thanh ĐRL + chip Phục vụ CĐ) → sang tab **`Lộ trình`** (điểm **PVCĐ**, checklist TOEIC/MOS/GDQP/GDTC) → bấm **`Xuất CV / Portfolio 4 năm`** → bấm **Tạo CV** cho Hội đồng thấy toàn bộ dữ liệu thật kết tinh thành CV in được PDF!

---

## PHẦN 3: TOP 8 CÂU HỎI PHẢN BIỆN CỦA HỘI ĐỒNG & CÂU TRẢ LỜI "CHỐT HẠ"

1. **Hỏi: Sản phẩm này khác gì việc em mở ChatGPT lên gõ "lập lịch học giúp tôi"?**
   - *Đáp:* ChatGPT chỉ sinh chữ tĩnh, không nối với SQLite/TKB thật, rất dễ bịa giờ hoặc xếp trùng giờ lên lớp/giờ ngủ, không có giao diện lịch tương tác, không tự dời lịch 1 chạm khi vỡ kế hoạch và không bắn Web Push nhắc trước giờ học 30 phút. StudyFlow AI giải quyết trọn vẹn bằng **Kiến trúc lai**.
2. **Hỏi: Làm sao đảm bảo 100% AI không bịa ngày giờ hay xếp trùng lịch?**
   - *Đáp:* LLM trong hệ thống **bị cấm tuyệt đối** tự ghi timestamp vào DB. LLM chỉ xuất JSON cấu trúc qua Zod, sau đó lõi thuật toán TypeScript thuần (`src/lib/scheduler/`) tính phần bù khoảng trống theo `Asia/Ho_Chi_Minh` và chạy hàm kiểm chứng `verifyScheduleInvariants()` (đã chứng minh **0% vi phạm** qua 60 kịch bản stress test + 25/25 Vitest pass).
3. **Hỏi: Nếu sinh viên nước đến chân mới nhảy (sát deadline 1 ngày mới giao đồ án 10 tiếng) thì hệ thống xử lý thế nào?**
   - *Đáp:* Thuật toán **không nhồi bừa xuyên giờ ngủ**. Nó tính chính xác số phút thiếu (`shortfallMinutes`), gắn trạng thái `at_risk` lên mục tiêu và gọi `Overload Advisor` đề xuất 3 phương án thực tế (cắt gọn phạm vi, dời ưu tiên thấp hoặc điều chỉnh giờ học tối đa).
4. **Hỏi: Tại sao AI báo điểm quá trình / điểm rèn luyện không bị ảo giác số liệu?**
   - *Đáp:* Toàn bộ phép tính điểm quá trình (`grades.ts`), GPA hệ 4.0 (`gpa.ts`), ĐRL (`drl.ts`), Điểm Phục vụ Cộng đồng (`readiness.ts`) và CV (`portfolio.ts`) đều tính bằng **hàm TypeScript tất định** đọc trực tiếp từ SQLite; thậm chí khi môn chưa có điểm giữa kỳ, hệ thống ghi chú công khai giả định nền `7.0` thay vì âm thầm bịa.
5. **Hỏi: Dùng Gemini API có tốn tiền không? Nếu gọi nhiều bị giới hạn (429) thì app có chết không?**
   - *Đáp:* Hệ thống thiết kế riêng **Smart Pool Routing** cho Google AI Studio Free Tier (>1,040 request/ngày): tách pool 500 RPD cho Chat (`gemini-3.5-flash-lite`), 500 RPD cho Worker (`gemini-3.1-flash-lite`) và `gemini-3.8-flash` cho Vision OCR, kèm cooldown 90s tự xoay vòng model khi 429/503.
6. **Hỏi: Thông báo Web Push chạy kiểu gì nếu sinh viên tắt tab web? Có bị bắn trùng 10 lần không?**
   - *Đáp:* Hệ thống chạy `worker/index.ts` độc lập bằng `node-cron` + chuẩn VAPID Web Push gửi qua Service Worker (`public/sw.js`), nên kể cả khi đóng tab web thông báo vẫn nổ trên máy/điện thoại. Mọi thông báo đều khóa bằng `referenceKey` `UNIQUE` trong bảng `notification_logs` (idempotent 100%), tuyệt đối không bắn trùng.
7. **Hỏi: Sao nhóm chọn SQLite thay vì PostgreSQL/MongoDB?**
   - *Đáp:* Với phạm vi Single-user PWA chạy cục bộ tốc độ cao, `better-sqlite3` (WAL mode) đạt độ trễ đọc/ghi < 1ms, hỗ trợ ACID transaction đầy đủ, zero-config khi cài đặt Demo, và nhờ **Drizzle ORM** nên sau này chuyển lên PostgreSQL/Turso chỉ cần đổi driver mà không phải viết lại nghiệp vụ.
8. **Hỏi: Tại sao nhóm phát triển rộng tới 4 năm đại học (GPA, ĐRL, Điểm PVCĐ, Xuất CV)?**
   - *Đáp:* Nếu app chỉ là bảng To-do thì sinh viên dùng 1 tuần sẽ chán. Khi gắn liền với mọi nỗi đau xuyên suốt 4 năm tại LHU — từ lịch ngày, điểm cộng môn học, điểm rèn luyện, điểm phục vụ cộng đồng đến chuẩn đầu ra ra trường và xuất CV thực tập — dữ liệu càng dùng lâu càng có giá trị, tạo động lực đồng hành trọn khóa.
