# StudyFlow AI / AutoStudy AI — Project Rules (Always-On)

> **Giữ file này ≤ 80 dòng.** Không nhồi chi tiết kiến trúc/schema/lịch sử vào đây để tiết kiệm token mỗi lượt chat.

## 1. Tóm tắt dự án
- **Đồ án:** Môn Nhập môn ngành (ĐH Lạc Hồng - LHU) — Web App PWA Full-stack lập kế hoạch & điều phối học tập tự động bằng AI (*Zero-Friction AI Study Planner*).
- **Stack:** Next.js (App Router, TypeScript), Tailwind CSS, `shadcn/ui`, Framer Motion, Vercel AI SDK (`ai` + `@ai-sdk/google`), `zod`, SQLite + Drizzle ORM, PWA (`public/sw.js` + `web-push`), Background Worker (`node-cron` chạy song song qua `concurrently`).
- **Phạm vi:** Single-user dùng API key trong `.env`, kiến trúc sạch dễ mở rộng BYOK sau này.

## 2. Nguyên tắc kỹ thuật bất biến (Không được vi phạm)
1. **Kiến trúc lai (Hybrid AI + Deterministic Scheduler):**
   - **AI (LLM)** chỉ làm: hiểu ngôn ngữ tự nhiên, đọc ảnh TKB (Vision), rã mục tiêu (*Backward Planning*), ước lượng thời lượng/ưu tiên, viết thông báo chống trì hoãn.
   - **Thuật toán TypeScript thuần** (`src/lib/scheduler/`) chịu trách nhiệm 100% việc tính khung giờ trống, chia phiên học, đảm bảo **0% trùng lịch**, và tính chính xác tình trạng quá tải (*Overload*). Tuyệt đối KHÔNG để LLM tự bịa ngày giờ chèn trực tiếp vào DB.
2. **Dùng AI Routing thông minh qua `.env` (tối ưu Google AI Studio Free Tier):** Không hardcode model trong code. Luôn gọi qua `src/lib/ai/provider.ts` (`gemini-3.8-flash` cho Vision/Deep, `gemini-3.5-flash-lite` cho Chat 500 RPD, `gemini-3.1-flash-lite` cho Worker 500 RPD, `gemini-3.6-flash` dự phòng + tự xoay vòng khi 429; sẵn nâng cấp Gemini 4 nếu bật billing).
3. **Múi giờ chuẩn:** Toàn bộ tính toán ngày/giờ lịch học và cron worker cố định theo `Asia/Ho_Chi_Minh`.
4. **Thông báo an toàn (Idempotent):** Mọi Push Notification phải kiểm tra/lưu `referenceKey` hoặc `remindedAt` để không bao giờ bắn trùng.

## 3. Chiến lược đọc ngữ cảnh tiết kiệm Quota (Lazy Context Loading)
**BẮT BUỘC tuân thủ để không đốt token/quota vô ích:**
- **Đầu phiên chat mới:** CHỈ đọc **1 file** `docs/ai-context/CURRENT_STATE.md`.
- **KHÔNG** tự ý đọc toàn bộ thư mục `docs/ai-context/`. Chỉ mở đúng file liên quan khi tác vụ chạm tới mảng đó:
  | Khi làm việc với... | Chỉ đọc file này |
  | :--- | :--- |
  | Trạng thái dự án, việc đang dở, bước tiếp theo | `docs/ai-context/CURRENT_STATE.md` |
  | Kiến trúc hệ thống, AI Model Routing, Worker/PWA, cấu trúc thư mục | `docs/ai-context/ARCHITECTURE.md` |
  | Drizzle Schema, SQLite, quan hệ bảng, API CRUD | `docs/ai-context/DB_SCHEMA.md` |
  | Tính năng Demo, Rubric LHU (CLO 1–4), báo cáo PDF, thuyết trình | `docs/ai-context/RUBRIC_DEMO.md` |
  | Lịch sử thay đổi / xuất minh chứng tiến độ nhóm (CLO 4) | `docs/ai-context/CHANGELOG.md` *(chỉ đọc khi cần tra cứu)* |

## 4. Giao thức tự cập nhật bộ nhớ (Auto-Sync)
- Sau mỗi phiên chỉnh sửa đáng kể, hoàn thành 1 tính năng, hoặc đổi quyết định kỹ thuật/schema: **bắt buộc** kích hoạt skill `project-memory` (`.agents/skills/project-memory/SKILL.md`) để cập nhật gọn `CURRENT_STATE.md` (ghi đè trạng thái mới, giữ ≤ 65 dòng), cập nhật file chuyên biệt tương ứng nếu đổi thiết kế, và nối đúng 1 dòng ngắn vào `CHANGELOG.md`.
