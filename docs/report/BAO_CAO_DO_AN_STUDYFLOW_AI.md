# BÁO CÁO ĐỒ ÁN MÔN HỌC NHẬP MÔN NGÀNH

**TRƯỜNG ĐẠI HỌC LẠC HỒNG (LHU)**
**KHOA CÔNG NGHỆ THÔNG TIN**

---

## ĐỀ TÀI
### **STUDYFLOW AI — HỆ THỐNG TRỢ LÝ ĐIỀU PHỐI HỌC TẬP TỰ ĐỘNG & ĐỒNG HÀNH 4 NĂM ĐẠI HỌC THEO KIẾN TRÚC LAI (HYBRID AI + DETERMINISTIC SCHEDULER)**

- **Môn học:** Nhập môn ngành Công nghệ Thông tin
- **Sinh viên thực hiện:** *(Điền Họ tên & MSSV)*
- **Lớp:** *(Điền Lớp)*
- **Giảng viên hướng dẫn:** *(Điền Họ tên GVHD)*
- **Năm học:** 2026 – 2027 (Biên Hòa, Đồng Nai)

---

## TÓM TẮT ĐỀ TÀI (ABSTRACT)

Sinh viên đại học theo học chế tín chỉ thường xuyên đối mặt với bốn thách thức cốt lõi: (1) tốn thời gian nhập liệu thủ công khi lập kế hoạch học tập trên các công cụ truyền thống (Google Calendar, Notion), (2) hiện tượng vỡ kế hoạch domino khi phát sinh lịch bận đột xuất hoặc sự kiện ngoại khóa, (3) phân tán dữ liệu môn học, ảnh bảng, điểm cộng và minh chứng Điểm Rèn Luyện (ĐRL) / Điểm Phục vụ Cộng đồng (PVCĐ), và (4) thiếu cái nhìn tổng thể suốt 4 năm đại học (GPA tích lũy, tín chỉ tốt nghiệp, chứng chỉ ngoại ngữ/tin học). Mặt khác, việc dùng trực tiếp các mô hình ngôn ngữ lớn (LLM) như ChatGPT để lập thời khóa biểu thường gặp lỗi ảo giác thời gian (*temporal hallucination*), xếp trùng lịch học cố định hoặc đề xuất lịch xuyên đêm thiếu tính khả thi.

Đề tài xây dựng **StudyFlow AI** — một ứng dụng Web Full-stack chuẩn **PWA (Progressive Web App)** áp dụng **Kiến trúc lai (Hybrid AI + Deterministic Scheduler)**. Trong đó, tầng AI đa phương thức (Gemini 3.x qua Vercel AI SDK & Zod Structured Outputs) đảm nhiệm hiểu ngôn ngữ tự nhiên tiếng Việt (văn bản/giọng nói), nhận diện ảnh Thời khóa biểu / Poster sự kiện / bài tập (Multimodal Vision OCR), rã nhỏ mục tiêu theo kỹ thuật *Backward Planning*, và tổng hợp đề cương / CV. Toàn bộ việc tính toán khung giờ trống, phân bổ phiên học, mô phỏng *What-If Dry-Run*, tự động dời lịch (*Auto-Reschedule*), tính điểm quá trình, GPA 4.0, ĐRL và Chuẩn đầu ra 4 năm được thực thi bởi **lõi thuật toán TypeScript thuần tất định**, đảm bảo bất biến **0% trùng lịch** và **0% sai số toán học**. Hệ thống đã vượt qua **25/25 kiểm thử tự động (Vitest)**, **60 kịch bản stress test ngẫu nhiên đạt 0% vi phạm bất biến**, và vận hành hoàn chỉnh Background Worker (`node-cron`) bắn thông báo PWA Web Push chủ động.

---

## MỤC LỤC

1. **Chương 1: Tổng quan & Đặt vấn đề**
2. **Chương 2: Phân tích Yêu cầu & Kiến trúc hệ thống (Hybrid AI)**
3. **Chương 3: Thiết kế Cơ sở dữ liệu (11 bảng SQLite) & Thuật toán cốt lõi**
4. **Chương 4: Triển khai các phân hệ Đồng hành 4 năm Đại học**
5. **Chương 5: Kiểm thử, Thực nghiệm & So sánh đánh giá**
6. **Chương 6: Kết luận & Hướng phát triển**
7. **Tài liệu tham khảo (Chuẩn IEEE)**
8. **Phụ lục: Bảng phân công công việc & Nhật ký tiến độ (CLO 4)**

---

## CHƯƠNG 1: TỔNG QUAN & ĐẶT VẤN ĐỀ

### 1.1. Bối cảnh và nỗi đau thực tế của sinh viên đại học
Trong môi trường đại học theo học chế tín chỉ tại Việt Nam (đặc biệt tại Đại học Lạc Hồng — LHU), sinh viên không chỉ học các môn trên lớp mà còn phải cân đối đồng thời đồ án nhóm, kiểm tra giữa kỳ/cuối kỳ, hoạt động CLB/hội thảo tích lũy **Điểm Rèn Luyện (ĐRL)**, hoạt động tình nguyện tích lũy **Điểm Phục vụ Cộng đồng (PVCĐ)** và các **chứng chỉ chuẩn đầu ra** (TOEIC/IELTS, Tin học MOS/IC3, GDQP, GDTC).

Khảo sát các công cụ phổ biến hiện nay cho thấy ba khoảng trống lớn:
- **Công cụ lịch thủ công (Google Calendar, Notion, Todoist):** Đòi hỏi nhập liệu nhiều bước (tạo từng sự kiện, tự nhẩm giờ trống, tự kéo thả lại từng ô khi lịch thay đổi), dẫn đến tỷ lệ bỏ cuộc cao sau 1–2 tuần.
- **Chatbot AI thuần túy (ChatGPT, Gemini Web):** Chỉ trả về văn bản tĩnh, không kết nối trực tiếp với thời khóa biểu cố định của sinh viên, dễ bịa ngày/thứ (*hallucination*), không có cơ chế nhắc nhở chủ động theo thời gian thực và không lưu trữ trạng thái xuyên suốt 4 năm.
- **Quản lý rời rạc giữa học tập và tốt nghiệp:** Ảnh chụp bảng, điểm cộng trên lớp, ảnh check-in sự kiện thường trôi mất trong thư viện ảnh/Zalo; nhiều sinh viên đến năm 3–4 mới phát hiện thiếu tín chỉ tự chọn, thiếu điểm PVCĐ hoặc trễ hạn chứng chỉ ngoại ngữ.

### 1.2. Mục tiêu đề tài
Xây dựng ứng dụng **StudyFlow AI** theo triết lý **Zero-Friction (Không ma sát nhập liệu)** và **Đồng hành 4 năm đại học**, đáp ứng 4 mục tiêu trọng tâm:
1. Nhập liệu không ma sát qua giọng nói tiếng Việt (`vi-VN`), chat tự nhiên và nhận diện ảnh đa phương thức (ảnh TKB, ảnh bảng/điểm cộng, ảnh đề bài Zalo, ảnh Poster sự kiện).
2. Tự động rã mục tiêu và xếp lịch đảm bảo **0% trùng lịch** cố định/giờ ngủ bằng thuật toán tất định, đi kèm cơ chế **Auto-Reschedule 1 chạm** và **Mô phỏng What-If Dry-Run** trước khi nhận thêm sự kiện.
3. Chủ động nhắc nhở đúng ngữ cảnh qua **PWA Web Push** (trước phiên học, trước giờ lên lớp 30 phút kèm nhắc mang bài tập/ảnh điểm cộng, trước sự kiện trường 30 phút nhắc check-in ĐRL, bản tin sáng và check-in tối).
4. Quản trị vòng đời 4 năm trên 4 trụ cột: **Lịch học** (Tuần/Ngày/30 ngày), **Môn học** (8 học kỳ, GPA 4.0, tín chỉ), **Hoạt động** (ĐRL & minh chứng check-in), và **Lộ trình** (Chuẩn đầu ra, Điểm PVCĐ, Tự xuất CV/Portfolio 4 năm).

---

## CHƯƠNG 2: PHÂN TÍCH YÊU CẦU & KIẾN TRÚC HỆ THỐNG

### 2.1. Ngăn xếp công nghệ (Technology Stack)

| Tầng hệ thống | Công nghệ sử dụng | Lý do lựa chọn |
| :--- | :--- | :--- |
| **Frontend & Full-stack** | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Framer Motion | Kiến trúc Full-stack thống nhất SSR + API Routes, kiểm tra kiểu tĩnh chặt chẽ, giao diện phản hồi mượt. |
| **AI & Multimodal** | Vercel AI SDK (`ai`, `@ai-sdk/google`), Google Gemini 3.x Pool, Zod | Hỗ trợ Tool Calling & Structured Output kiểm định bằng Zod; cơ chế xoay vòng model thông minh tối ưu Free Tier (>1,040 RPD). |
| **Thuật toán cốt lõi** | TypeScript thuần (`src/lib/scheduler/`, `src/lib/subjects/`, `src/lib/graduation/`) | 100% tất định, kiểm thử tự động bằng Vitest, tách biệt hoàn toàn khỏi tính ngẫu nhiên của LLM. |
| **Cơ sở dữ liệu** | SQLite (`better-sqlite3`, WAL mode) + Drizzle ORM | Lưu trữ cục bộ siêu nhanh, zero-config, hỗ trợ giao dịch nguyên tử (ACID transaction) và auto-migration an toàn. |
| **PWA & Background Worker** | Web Manifest, Service Worker (`public/sw.js`), `web-push` (VAPID), `node-cron` + `concurrently` | Cài đặt như ứng dụng di động/desktop, Worker chạy tiến trình độc lập không bị nhân bản khi HMR. |

### 2.2. Kiến trúc lai (Hybrid AI + Deterministic Scheduler)

Nguyên tắc kiến trúc bất biến của StudyFlow AI là **phân tách rạch ròi vai trò của AI (xác suất) và Thuật toán (tất định)**:

```mermaid
flowchart TD
    U["Người dùng: Chat / Giọng nói vi-VN / Ảnh TKB, Đề bài, Poster / Nút 1 chạm"]
    AI["Tầng AI Đa phương thức (Gemini 3.x + Zod)\n• Hiểu ý định & Tool Calling (2 pha)\n• Vision OCR (TKB, Bảng, Poster ĐRL)\n• Backward Planning & Tóm tắt Đề cương / CV"]
    DET["Tầng Lõi Tất định (TypeScript Thuần — Asia/Ho_Chi_Minh)\n• Free-Slot Complement & Bin-Packing (0% trùng)\n• Auto-Reschedule & What-If Dry-Run Simulator\n• Tính điểm Quá trình, GPA 4.0, ĐRL & Điểm PVCĐ"]
    DB[("SQLite + Drizzle ORM\n(11 bảng + WAL Mode)")]
    WK["Background Worker (node-cron)\nQuét mỗi phút · Idempotent referenceKey"]
    PWA["PWA Web Push (VAPID -> sw.js)\nFocus Mode · Class Prep · Event Prep"]

    U --> AI
    AI -->|"JSON chuẩn hóa (Zod)"| DET
    U -->|"Thao tác trực tiếp"| DET
    DET -->|"ACID Transaction"| DB
    DB <--> WK
    WK --> PWA
    PWA -->|"Deep-link /?focus= hoặc /?subject="| U
```

### 2.3. Chiến lược điều phối AI thông minh & xử lý thực tế Gemini 3.x
- **Smart Pool Routing (`src/lib/ai/provider.ts`):** Phân tách hạn mức Google AI Studio Free Tier theo nhóm tác vụ — `gemini-3.5-flash-lite` (500 RPD) cho Chat Agent, `gemini-3.1-flash-lite` (500 RPD) cho Background Worker, `gemini-3.8-flash` cho Vision OCR & phân tích sâu, `gemini-3.6-flash` dự phòng — kết hợp cơ chế **cooldown 90 giây** tự động xoay vòng khi gặp `429` hoặc `503`.
- **Two-Phase Tool Calling (`maxSteps: 1`):** Khắc phục triệt để lỗi thiếu `thought_signature` khi gọi tool nhiều bước trên Gemini 3.x qua AI SDK v4, giảm thời gian phản hồi thực tế xuống ~2.5 giây kèm `AbortSignal.timeout`.

---

## CHƯƠNG 3: THIẾT KẾ CƠ SỞ DỮ LIỆU & THUẬT TOÁN CỐT LÕI

### 3.1. Mô hình Cơ sở dữ liệu quan hệ (11 bảng SQLite)

| STT | Tên bảng | Vai trò nghiệp vụ | Trường trọng yếu & Ràng buộc |
| :---: | :--- | :--- | :--- |
| 1 | `user_preferences` | Cấu hình thói quen sinh hoạt | `timezone` (`Asia/Ho_Chi_Minh`), `sleepStart`, `sleepEnd`, `defaultSessionMinutes`, `maxDailyStudyMinutes`, `breakMinutes`, `morningBriefTime`, `eveningCheckinTime`. |
| 2 | `fixed_blocks` | TKB cố định & sự kiện đột xuất | `title`, `category` (`class\|work\|personal\|busy_once`), `isRecurring`, `dayOfWeek`, `specificDate`, `startTime`, `endTime`, `source`. |
| 3 | `goals` | Mục tiêu lớn / Đồ án / Kỳ thi | `title`, `deadlineAt` (ms), `priority` (`high\|medium\|low`), `color`, `status` (`active\|completed\|at_risk\|archived`). |
| 4 | `tasks` | Đầu việc nhỏ (Backward Planning) | `goalId` (FK cascade), `title`, `estimatedMinutes`, `orderIndex`, `difficulty`, `status`. |
| 5 | `study_sessions` | Các phiên học cụ thể do thuật toán xếp | `taskId`, `goalId`, `startAt`, `endAt`, `status` (`scheduled\|completed\|missed\|rescheduled`), `remindedAt`, `rescheduleCount`. |
| 6 | `chat_messages` | Lịch sử hội thoại & log Tool Calling | `role`, `content`, `toolCallsJson` (`usedModelId`, `attachedImageUrl`, `toolResults`), `createdAt`. |
| 7 | `push_subscriptions` | Thiết bị đăng ký Web Push | `endpoint` (UNIQUE), `p256dh`, `auth`, `userAgent`. |
| 8 | `notification_logs` | Nhật ký Push chống gửi trùng | `type` (`session_reminder\|morning_brief\|evening_checkin\|class_prep\|event_prep\|...`), `referenceKey` (UNIQUE), `status`. |
| 9 | `subjects` | Danh sách Môn học & Vòng đời 4 năm | `name`, `code`, `lecturer`, `room`, `credits`, `semester`, `status`, `finalScore10`, `categoryGroup`. |
| 10 | `subject_items` | Kho ảnh minh chứng, điểm cộng, bài tập | `subjectId` (FK cascade), `category`, `title`, `aiSummary`, `scoreValue`, `imagePath`, `capturedAt`. |
| 11 | `graduation_milestones` | Checklist Chuẩn đầu ra & Điểm PVCĐ | `key` (UNIQUE: `community_service\|english_cert\|it_cert\|defense_ed\|physical_ed\|internship\|thesis`), `currentValue`, `targetValue`, `unit`, `targetYear`, `status`. |

### 3.2. Thuật toán Lập lịch Tất định & Bất biến 0% Trùng lịch
Toàn bộ lịch được mô hình hóa trên trục thời gian số nguyên (millisecond) cố định theo múi giờ **`Asia/Ho_Chi_Minh` (UTC+7)**:
1. **Tính tập khoảng bận $B$:** Hợp nhất tất cả khung giờ ngủ ($[sleepStart, sleepEnd]$ xử lý chính xác trường hợp vắt qua nửa đêm), các khối cố định lặp hàng tuần và sự kiện 1 lần (`fixed_blocks`), và các phiên học đang khóa (`scheduled`).
2. **Phần bù tìm khoảng trống (*Free-Slot Complement*):** Lấy hiệu tập hợp trên khoảng $[t_{now}, t_{deadline}]$ để thu được danh sách các đoạn rảnh rỗi tối đa $F = \{[a_i, b_i]\}$.
3. **Phân bổ ưu tiên (*Priority/Order Bin-Packing*):** Sắp xếp đầu việc theo `(deadlineAt ASC, priority DESC, orderIndex ASC)`. Cắt mỗi đầu việc thành các phiên có độ dài chuẩn `defaultSessionMinutes` kèm khoảng nghỉ `breakMinutes`, tuân thủ trần học lành mạnh `maxDailyStudyMinutes` và khung giờ ưu tiên (`preferredSlots`).
4. **Kiểm chứng bất biến (*Zero-Overlap Invariant Verifier*):** Trước khi ghi DB, hàm `verifyScheduleInvariants()` kiểm tra hai bất biến bắt buộc:
   - Không tồn tại cặp phiên học $(s_i, s_j)$ giao nhau: $\max(s_i.start, s_j.start) < \min(s_i.end, s_j.end)$.
   - Không tồn tại phiên học nào giao với giờ ngủ hoặc `fixed_blocks`.
5. **Tính chính xác Quá tải (*Overload*) & Mô phỏng *What-If Dry-Run*:** Nếu tổng thời lượng trống trước deadline nhỏ hơn nhu cầu, thuật toán không "nhồi bừa" xuyên đêm mà báo chính xác số phút thiếu (`shortfallMinutes`). Tương tự, `simulateExternalEventImpact()` mô phỏng việc thêm một sự kiện ngoại khóa trên bản sao bộ nhớ (không ghi DB) để trả lời ngay *"Đi sự kiện này có bị trễ deadline đồ án không?"*.

---

## CHƯƠNG 4: TRIỂN KHAI CÁC PHÂN HỆ ĐỒNG HÀNH 4 NĂM ĐẠI HỌC

Giao diện chính tổ chức theo bố cục **Split-View**: bên trái là **Trợ lý AI đa phương thức** (gõ, nói tiếng Việt, dán ảnh `Ctrl+V`/kéo thả), bên phải là **4 trụ cột quản trị vòng đời 4 năm**:

1. **Trụ cột 1 — `Lịch học` (Vận hành hằng ngày, tuần & tầm nhìn 30 ngày):**
   - Chế độ xem **`Tuần | Ngày | 30 ngày`**: Bảng 30 ngày tô nổi bật **Hạn Đồ án** (đỏ hồng), **Bài kiểm tra/Thi** (vàng cam), **Sự kiện trường** (tím) kèm thanh đếm ngược mốc quan trọng.
   - **Auto-Reschedule 1 chạm (`Vỡ kế hoạch`)** hiện bảng đối chiếu Trước → Sau, **Missed Auto-Catch** xếp bù phiên lỡ 1 chạm, **Focus Mode** đếm ngược theo phiên (`/?focus=<id>`), và xuất `.ics` sang Google/Apple Calendar.
2. **Trụ cột 2 — `Môn học` (Kho học liệu thông minh, Học kỳ & GPA 4 năm):**
   - Quét ảnh TKB tự trích Phòng học, Giảng viên, Mã môn đồng bộ thẳng sang bảng `subjects`.
   - Quăng ảnh bảng/điểm cộng/đề bài Zalo vào Chat AI tự phân môn, tóm tắt Vision, phóng to ảnh gốc qua Global Lightbox; ảnh đề bài có deadline vừa lưu môn vừa tự xếp lịch 0% trùng trong 1 bước.
   - **AI Cram Sheet** tổng hợp đề cương ôn thi 1 chạm từ kho ảnh của môn; **Trợ lý tính điểm quá trình** tính điểm thi cuối kỳ cần đạt cho mốc Qua môn (4.0) / Khá (7.0) / Giỏi (8.5).
   - **Vòng đời 8 học kỳ & GPA 4.0:** Lọc theo học kỳ, nút **`Kết thúc kỳ`** lưu trữ gọn không mất dữ liệu, **`Chốt điểm tổng kết`** quy đổi Hệ 10 → Chữ → 4.0, thanh tín chỉ tốt nghiệp (`130 TC`) và cảnh báo học vụ/học bổng.
3. **Trụ cột 3 — `Hoạt động` (ĐRL, Sự kiện trường & Minh chứng check-in):**
   - Quăng ảnh Poster hội thảo/CLB vào Chat → tự bóc ngày/giờ/địa điểm/ĐRL → chạy ngay **What-If Dry-Run** và cho bấm **`Chốt tham gia & tự dời phiên bị trùng`** trong 1 chạm.
   - Thanh tiến độ **ĐRL** (nền 70đ → Tốt 80 → Xuất sắc 90), kiểm soát hoạt động thiếu ảnh check-in, liên kết trực tiếp với **Điểm Phục vụ Cộng đồng (PVCĐ)**.
   - **Background Worker chủ động:** Tự bắn Push trước 30 phút giờ lên lớp (nhắc mang bài tập & ảnh điểm cộng) và trước 30 phút sự kiện trường (nhắc mang thẻ SV quét QR & chụp ảnh check-in ĐRL).
4. **Trụ cột 4 — `Lộ trình` (Chuẩn đầu ra 4 năm, Điểm PVCĐ & Xuất CV/Portfolio):**
   - Đồng bộ LIVE 3 trụ cột (`Tín chỉ`, `GPA`, `ĐRL`) + 7 mốc bắt buộc: **Điểm Phục vụ Cộng đồng (PVCĐ)** (có nút `+5/+10 PVCĐ` và tự bóc điểm PVCĐ từ kho Hoạt động), **Ngoại ngữ (TOEIC/IELTS)**, **Tin học (MOS/IC3)**, **GDQP**, **GDTC**, **Thực tập Doanh nghiệp**, **Đồ án Tốt nghiệp** kèm nút **`AI xếp lịch ôn`**.
   - **AI Portfolio & Xuất CV 4 năm:** Gom 100% thành tích thật từ SQLite (không bịa số liệu) xuất bản nháp CV chuẩn ngành CNTT ra Markdown hoặc in/lưu PDF tức thì.

---

## CHƯƠNG 5: KIỂM THỬ, THỰC NGHIỆM & SO SÁNH ĐÁNH GIÁ

### 5.1. Kết quả Kiểm thử Tự động (Automated Verification)

| Nhóm kiểm thử | Bộ test (Vitest) | Số lượng | Kết quả | Ý nghĩa kiểm chứng |
| :--- | :--- | :---: | :---: | :--- |
| Lõi Scheduler & Auto-Reschedule | `scheduler.test.ts` (gồm **60 kịch bản stress test ngẫu nhiên**) | 6/6 | **PASS (0% trùng)** | Khẳng định bất biến 0% trùng TKB/giờ ngủ & tính đúng `overload`. |
| Mô phỏng What-If Dry-Run | `what-if.test.ts` | 2/2 | **PASS** | Chứng minh mô phỏng thử không ghi DB & phát hiện chính xác trễ hạn. |
| Tính điểm Quá trình | `grades.test.ts` | 3/3 | **PASS** | Kiểm chứng công thức tính điểm thi cuối kỳ cần đạt & độ minh bạch. |
| GPA 4.0 & Tín chỉ 4 năm | `gpa.test.ts` | 3/3 | **PASS** | Kiểm chứng quy đổi hệ 10→4.0, cảnh báo học vụ `< 2.0`, phát hiện môn `F`. |
| Điểm Rèn Luyện (ĐRL) | `drl.test.ts` | 3/3 | **PASS** | Kiểm chứng cộng điểm, trần 100đ, xếp loại & đếm thiếu ảnh minh chứng. |
| Chuẩn đầu ra & Điểm PVCĐ | `readiness.test.ts` | 2/2 | **PASS** | Kiểm chứng trích điểm PVCĐ/CTXH tự động & phần trăm sẵn sàng tốt nghiệp. |
| Xuất CV / Portfolio 4 năm | `portfolio.test.ts` | 2/2 | **PASS** | Chứng minh tính trung thực 100% dữ liệu thật, không bịa GPA chưa có. |
| Worker Class Prep & Event Prep | `class-prep.test.ts`, `event-prep.test.ts` | 4/4 | **PASS** | Kiểm chứng cửa sổ nhắc 30 phút trước giờ học/sự kiện & tính idempotent. |
| **Tổng cộng** | **9 file test + `tsc --noEmit`** | **25/25** | **100% PASS · 0 lỗi TS** | Đảm bảo chất lượng kỹ thuật sẵn sàng trình diễn Hội đồng. |

### 5.2. So sánh StudyFlow AI với các giải pháp hiện có

| Tiêu chí | Google Calendar | Notion / Todoist | ChatGPT / Gemini Web | **StudyFlow AI (Đề tài)** |
| :--- | :---: | :---: | :---: | :---: |
| Quét ảnh TKB / Đề bài / Poster tự xếp lịch | Không | Không | Chỉ đọc chữ, không xếp lên lịch | **Có (Multimodal OCR + Scheduler)** |
| Đảm bảo 0% trùng TKB & giờ ngủ | Thủ công | Thủ công | Dễ bịa giờ (Hallucination) | **100% tất định (25/25 test)** |
| Dời lịch 1 chạm khi vỡ kế hoạch + Cảnh báo quá tải | Không | Không | Phải prompt lại từ đầu | **Có (Diff Trước/Sau + Advisor)** |
| Mô phỏng *What-If* trước khi đi sự kiện trường | Không | Không | Ước lượng cảm tính | **Có (Dry-Run toán học + Chốt 1 chạm)** |
| Chủ động nhắc trước lớp học / sự kiện 30p (PWA Push) | Nhắc tĩnh | Nhắc tĩnh | Không hỗ trợ | **Có (Context-aware Push theo kho môn)** |
| Đồng hành 4 năm (GPA 4.0, ĐRL, PVCĐ, Chuẩn đầu ra, CV) | Không | Phải tự thiết kế template | Không lưu trạng thái | **Tích hợp sẵn trọn bộ 4 năm chuẩn LHU** |

---

## CHƯƠNG 6: KẾT LUẬN & HƯỚNG PHÁT TRIỂN

### 6.1. Kết quả đạt được
Đề tài đã xây dựng hoàn chỉnh sản phẩm **StudyFlow AI** chạy thực tế (Full-stack Next.js 15 PWA + SQLite 11 bảng + Background Worker), chứng minh hiệu quả vượt trội của mô hình **Hybrid AI + Deterministic Scheduler** trong bài toán điều phối thời gian và quản trị hành trình 4 năm đại học cho sinh viên LHU.

### 6.2. Hướng phát triển mở rộng
- **Đa người dùng & Cloud Sync (BYOK / OAuth LHU):** Mở rộng xác thực tài khoản sinh viên LHU và đồng bộ đám mây (Turso/PostgreSQL) giữa điện thoại và máy tính.
- **Đồng bộ 2 chiều Google Calendar & Cổng sinh viên LHU:** Tự động cập nhật thay đổi phòng học/lịch thi từ cổng thông tin đào tạo.
- **Nhóm học tập & Đồ án nhóm:** Hỗ trợ tìm khung giờ rảnh chung (*group free-slot intersection*) giữa các thành viên nhóm đồ án.

---

## TÀI LIỆU THAM KHẢO (CHUẨN IEEE)

[1] Vercel Inc., *Vercel AI SDK Documentation — Tool Calling and Structured Data Generation*, 2025. [Online]. Available: https://sdk.vercel.ai/docs  
[2] Google DeepMind, *Gemini API Developer Documentation — Multimodal Vision & Function Calling*, Google AI for Developers, 2025. [Online]. Available: https://ai.google.dev/gemini-api/docs  
[3] Next.js Team, *Next.js 15 App Router & Progressive Web Applications Guide*, Vercel, 2025. [Online]. Available: https://nextjs.org/docs  
[4] Drizzle Team, *Drizzle ORM with SQLite (`better-sqlite3`) Reference*, 2025. [Online]. Available: https://orm.drizzle.team/docs/overview  
[5] W3C Web Applications Working Group, *Push API & Service Workers Specification*, W3C Candidate Recommendation, 2024. [Online]. Available: https://www.w3.org/TR/push-api/  
[6] Bộ Giáo dục và Đào tạo, *Thông tư 08/2021/TT-BGDĐT ban hành Quy chế đào tạo trình độ đại học theo hệ thống tín chỉ*, Hà Nội, 2021.  
[7] Trường Đại học Lạc Hồng (LHU), *Quy định đánh giá kết quả rèn luyện, hoạt động phục vụ cộng đồng và chuẩn đầu ra sinh viên đại học hệ chính quy*, Đồng Nai.

---

## PHỤ LỤC: PHÂN CÔNG CÔNG VIỆC & NHẬT KÝ TIẾN ĐỘ (CLO 4)

| Giai đoạn | Hạng mục hoàn thành | Minh chứng kỹ thuật |
| :--- | :--- | :--- |
| **Phase 0–1** | Thiết kế Kiến trúc lai, CSDL SQLite, Lõi Deterministic Scheduler + 60-trial Stress Test | `src/db/schema.ts`, `src/lib/scheduler/*`, `scheduler.test.ts` |
| **Phase 2–3** | AI Agent Tool Calling (2 pha Gemini 3.x), OCR ảnh TKB, Voice `vi-VN`, Auto-Reschedule 1 chạm & Overload Advisor | `src/lib/ai/*`, `src/app/api/chat/route.ts`, `PanicRescheduleDialog.tsx` |
| **Phase 4** | PWA (`manifest.ts`, `sw.js`), Web Push VAPID, Background Worker (`node-cron`), xuất `.ics`, Demo Reset | `worker/index.ts`, `public/sw.js`, `DemoToolkitModal.tsx` |
| **Phase 5–6** | Smart Subject Vault, AI Cram Sheet, Tính điểm quá trình, Focus Mode, Proactive Class Prep 30p, Auto-schedule từ ảnh đề bài, Missed Auto-Catch | `src/lib/subjects/grades.ts`, `src/lib/push/class-prep.ts`, `FocusSessionModal.tsx` |
| **Phase 7** | Bảng Lịch 30 ngày nổi bật Đồ án/Kiểm tra, What-If Dry-Run Simulator, OCR Poster ĐRL, ĐRL Tracker & Worker nhắc sự kiện 30p | `Calendar30DayView.tsx`, `what-if.ts`, `drl.ts`, `event-prep.ts` |
| **Phase 8 (8A–8D)** | Tách tab `Hoạt động`, Vòng đời 8 Học kỳ & GPA 4.0, Tab `Lộ trình` 4 năm + Điểm Phục vụ Cộng đồng (PVCĐ), AI Portfolio & Xuất CV | `ActivitiesWorkspace.tsx`, `gpa.ts`, `readiness.ts`, `RoadmapWorkspace.tsx`, `portfolio.ts` |
