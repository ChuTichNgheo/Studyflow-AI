# System Architecture & AI Model Routing

> Chỉ đọc file này khi thiết kế/sửa luồng dữ liệu, AI provider, Scheduler, PWA/Worker, hoặc cấu trúc thư mục.

## 1. Kiến trúc lai (Hybrid AI + Deterministic Scheduler)

```text
[User: Chat / Voice vi-VN / Ảnh TKB, Đề bài, Poster / 4 Tab: Lịch · Môn · Hoạt động · Lộ trình]
                                        │
                                        ▼
        ┌───────────────────────────────────────────────┐
        │   AI Reasoning & Vision Layer (Gemini 3.x)    │  (Vercel AI SDK v4 + Zod)
        │   - 2-Phase Tool Calling (maxSteps: 1)        │
        │   - Vision OCR (TKB, Bảng, Đề bài, Poster)    │
        │   - Backward Planning, Cram Sheet, CV Polish  │
        └───────────────────────┬───────────────────────┘
                                │ Structured JSON (Zod validated)
                                ▼
        ┌───────────────────────────────────────────────┐
        │ Deterministic Core (Pure TS — Asia/Ho_Chi_Minh)│
        │ - Scheduler: Free-slot, Bin-Packing, 0% trùng │
        │ - Auto-Reschedule & What-If Dry-Run Simulator │
        │ - Grades, GPA 4.0, ĐRL, PVCĐ & Readiness      │
        └───────────────────────┬───────────────────────┘
                                │ ACID Transaction
                                ▼
        ┌───────────────────────────────────────────────┐
        │   SQLite (11 bảng, WAL) + Drizzle ORM         │◄──► Worker (node-cron)
        └───────────────────────────────────────────────┘          │
                                                                   ▼
                                                         PWA Web Push (VAPID -> sw.js)
```

## 2. Cấu hình AI & Luật sống còn trên Gemini 3.x (`src/lib/ai/provider.ts`)
Hệ thống tối ưu Google AI Studio Free Tier (**> 1,040 RPD**) + cooldown **90 giây** tự xoay vòng khi gặp `429`/`503`:

| Tier | Biến `.env` | Model mặc định (Free Tier) | Hạn mức Free | Vai trò |
| :--- | :--- | :--- | :--- | :--- |
| **Vision / Deep** | `AI_MODEL_VISION` / `DEEP` | `gemini-3.8-flash` | 5 RPM · 20 RPD | OCR TKB, ảnh bảng/đề bài/poster & Overload Advisor. |
| **Primary Chat** | `AI_MODEL_PRIMARY` | `gemini-3.5-flash-lite` | **15 RPM · 500 RPD** | Chat Agent + Tool Calling tương tác chính (~2.5s). |
| **Fast Worker** | `AI_MODEL_FAST` | `gemini-3.1-flash-lite` | **15 RPM · 500 RPD** | Background Worker viết Push nhắc học/lớp/sự kiện. |
| **Fallback** | `AI_MODEL_FALLBACK` | `gemini-3.6-flash` | 5 RPM · 20 RPD | Dự phòng xoay vòng pool. |

- **BẮT BUỘC giữ Two-Phase Tool Calling (`maxSteps: 1`)** trong `src/app/api/chat/route.ts`: `@ai-sdk/google@1.2.22` (AI SDK v4) làm mất `thought_signature` ở bước 2+ của `maxSteps > 1` gây lỗi 400 trên Gemini 3.x. Luôn chạy Pha 1 `generateText(..., maxSteps: 1, maxRetries: 0, abortSignal)` rồi Pha 2 plain-text tóm tắt không truyền `tools`.
- **KHÔNG dùng `gemini-2.5-flash` / `gemini-2.5-flash-lite`** (đã trả về `404` cho key mới).

## 3. Cấu trúc thư mục hiện tại (Phase 1 → Phase 8D)
```text
├── AGENTS.md                        # Luật lõi luôn nạp (≤ 80 dòng)
├── .agents/skills/project-memory/   # Skill tự đồng bộ bộ nhớ
├── docs/
│   ├── ai-context/                  # Bộ nhớ phân mảnh tiết kiệm quota
│   └── report/                      # Hồ sơ báo cáo LHU (.pdf, .html, .md, slide)
├── data/studyflow.db                # SQLite 11 bảng (gitignored)
├── public/{icons/, sw.js}           # PWA icons + Service Worker (Web Push)
├── worker/index.ts                  # node-cron chạy song song qua concurrently
└── src/
    ├── app/
    │   ├── manifest.ts, page.tsx
    │   └── api/
    │       ├── chat/, timetable/parse/, fixed-blocks/, preferences/, demo/reset/
    │       ├── schedule/{route, reschedule, export-ics}/, sessions/[id]/, goals/[id]/
    │       ├── subjects/{route, [id]/route, [id]/cram-sheet, items/*}/, uploads/[...path]/
    │       ├── graduation/{route, [id]/route, portfolio/route}/
    │       └── push/{subscribe, test}/
    ├── components/
    │   ├── StudyFlowWorkspace.tsx   # Split-View: Chat + 4 tab (Lịch | Môn | Hoạt động | Lộ trình)
    │   ├── chat/                    # ChatPanel, ToolResultCard, TimetableUploadModal
    │   ├── calendar/                # CalendarWorkspace, Calendar30DayView, SessionDetailModal, MissedSessionsBanner, OverloadBanner
    │   ├── subjects/                # SubjectsWorkspace (8 kỳ, GPA 4.0, Chốt điểm), CramSheetModal
    │   ├── activities/              # ActivitiesWorkspace (ĐRL Tracker, chip PVCĐ, sự kiện)
    │   ├── roadmap/                 # RoadmapWorkspace (Chuẩn đầu ra + PVCĐ), PortfolioModal
    │   ├── focus/, reschedule/, settings/
    ├── db/                          # index.ts (auto-migration), schema.ts (11 bảng), graduation.ts, seed.ts
    └── lib/
        ├── ai/                      # provider, prompts, schemas, tools, subject-vault, cram-sheet, overload-advisor, notifications
        ├── scheduler/               # timezone, free-slots, planner, reschedule, what-if, *.test.ts
        ├── subjects/                # grades, gpa, drl, *.test.ts
        ├── graduation/              # readiness, portfolio, *.test.ts
        ├── push/                    # web-push, class-prep, event-prep, *.test.ts
        ├── ics/, storage/
```

## 4. Background Worker & Lưu ý Windows
- `npm.cmd run dev` chạy song song `next dev` (KHÔNG dùng `--turbopack` vì đường dẫn tiếng Việt trên Windows) và `tsx watch worker/index.ts`.
- Worker quét mỗi phút (`Asia/Ho_Chi_Minh`) với `referenceKey` chống trùng: (1) Trước phiên học (`/?focus=`), (2) Bản tin sáng 07:30 kèm số phiên lỡ hôm qua, (3) Check-in tối 21:30, (4) **Class Prep** trước giờ lên lớp 30p (`/?subject=`), (5) **Event Prep** trước sự kiện trường 30p nhắc thẻ SV & check-in ĐRL.
- **Không chạy `npm.cmd run build` trực tiếp** khi `next dev` đang chạy (sẽ phá `.next` gây mất hydration); dùng `$env:NEXT_DIST_DIR='.next-verify'` rồi xóa `.next-verify` sau đó.
