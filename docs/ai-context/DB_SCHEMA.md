# Database Schema Contract (Drizzle ORM + SQLite)

> Chỉ đọc file này khi chỉnh sửa `src/db/`, viết query, hoặc thiết kế API CRUD.

## 1. Driver & Lưu trữ
- **File cục bộ:** `data/studyflow.db` (1 file duy nhất, zero-config, nằm trong `.gitignore`).
- **ORM:** Drizzle ORM (`drizzle-orm/sqlite-core`).
- **Driver:** Ưu tiên `better-sqlite3`; nếu máy Windows thiếu C++ Build Tools khi cài native addon thì dùng `@libsql/client` (`url: "file:./data/studyflow.db"`) giữ nguyên 100% schema SQLite.

## 2. Danh sách 11 bảng cốt lõi

| Bảng | Vai trò | Cột trọng yếu & Ràng buộc |
| :--- | :--- | :--- |
| `user_preferences` | Cấu hình sinh hoạt (singleton `id = 1`) | `timezone` (`Asia/Ho_Chi_Minh`), `sleepStart` (`23:00`), `sleepEnd` (`06:30`), `preferredSlotsJson`, `defaultSessionMinutes` (`60`), `maxDailyStudyMinutes` (`180`), `breakMinutes` (`15`), `remindBeforeMinutes` (`15`), `morningBriefTime` (`07:30`), `eveningCheckinTime` (`21:30`). |
| `fixed_blocks` | Lịch học cố định & lịch bận đột xuất | `id` (UUID), `title`, `category` (`class\|work\|personal\|busy_once`), `isRecurring` (bool), `dayOfWeek` (`0..6`), `specificDate` (`YYYY-MM-DD`), `startTime`/`endTime` (`HH:mm`), `source` (`manual\|ocr_timetable\|chat`). |
| `goals` | Mục tiêu lớn / Đồ án / Kỳ thi | `id`, `title`, `description`, `deadlineAt` (ms), `priority` (`high\|medium\|low`), `color`, `status` (`active\|completed\|at_risk\|archived`). |
| `tasks` | Đầu việc nhỏ AI rã theo Backward Planning | `id`, `goalId` (FK `goals` cascade), `title`, `estimatedMinutes`, `orderIndex` (thứ tự phụ thuộc), `difficulty` (`easy\|medium\|hard`), `status` (`todo\|in_progress\|done`). |
| `study_sessions` | Khung giờ học cụ thể do Thuật toán xếp | `id`, `taskId` (FK `tasks` cascade), `goalId` (FK `goals` cascade), `startAt`/`endAt` (ms), `status` (`scheduled\|completed\|missed\|rescheduled`), `aiMotivationNote`, `remindedAt`, `rescheduleCount`. |
| `chat_messages` | Lịch sử hội thoại & log Tool Calling | `id`, `role` (`user\|assistant\|tool`), `content`, `toolCallsJson` (gồm `usedModelId`, `attachedImageUrl`, `toolResults`), `createdAt`. |
| `push_subscriptions` | Đăng ký Web Push của thiết bị | `id`, `endpoint` (UNIQUE), `p256dh`, `auth`, `userAgent`. |
| `notification_logs` | Nhật ký Push & khóa chống gửi trùng | `id`, `type` (`session_reminder\|morning_brief\|evening_checkin\|overload_alert\|class_prep\|event_prep\|demo_test`), `referenceKey` (UNIQUE), `title`, `body`, `sentAt`, `status`. |
| `subjects` | Danh sách Môn học & Vòng đời 4 năm | `id`, `name`, `code`, `lecturer`, `room`, `credits`, `semester` (`HK1 2026-2027`..), `status` (`active\|completed\|archived`), `finalScore10` (`0..10`), `categoryGroup` (`general\|foundation\|major\|elective`), `color`, `notes`, `createdAt`. |
| `subject_items` | Kho ảnh minh chứng, điểm cộng, ảnh bảng & ghi chú theo môn | `id`, `subjectId` (FK `subjects` cascade), `category` (`bonus_point\|board_note\|homework\|exam_score\|resource`), `title`, `note`, `aiSummary`, `scoreValue`, `tagsJson`, `imagePath` (`/api/uploads/subjects/*`), `capturedAt`. |
| `graduation_milestones` | Checklist Chuẩn đầu ra 4 năm & Điểm Phục vụ Cộng đồng (Phase 8C) | `id`, `key` (UNIQUE: `community_service\|english_cert\|it_cert\|defense_ed\|physical_ed\|internship\|thesis`), `title`, `category`, `status` (`not_started\|in_progress\|completed`), `currentValue`, `targetValue`, `unit`, `targetYear`, `deadlineDate`, `notes`, `updatedAt`. |

## 3. Thiết kế trọng tâm & Bất biến dữ liệu
1. **Tách `tasks` và `study_sessions`:** Một task 180 phút có thể tự tách thành hai phiên 90 phút ở hai tối khác nhau; khi Auto-Reschedule chạy, chỉ các `study_sessions` chưa hoàn thành bị tính lại mà không mất cấu trúc mục tiêu/công việc.
2. **Thống nhất lịch bận đột xuất:** Khi sinh viên nhắn *"Tối nay 19h–22h mình bận"*, hệ thống thêm 1 dòng `fixed_blocks` với `isRecurring = false`, `specificDate = hôm nay`, `category = 'busy_once'`, rồi chạy lại Scheduler → bảo toàn nguyên lý kiểm tra xung đột hợp nhất.
3. **Zero-Overlap Invariant:** Không tồn tại 2 `study_sessions` (trạng thái `scheduled`) giao nhau về `[startAt, endAt]`, và không phiên nào giao với `sleepStart..sleepEnd` hoặc `fixed_blocks`.
