# System Architecture & AI Model Routing

> Chỉ đọc file này khi thiết kế/sửa luồng dữ liệu, AI provider, Scheduler, PWA/Worker, hoặc vẽ sơ đồ cho Báo cáo CLO 3.

## 1. Kiến trúc lai (Hybrid AI + Deterministic Scheduler)

```text
[User: Chat / Voice vi-VN / Ảnh TKB / Nút Vỡ kế hoạch]
                        │
                        ▼
        ┌───────────────────────────────┐
        │   AI Reasoning & Vision Layer │  (Vercel AI SDK + Zod)
        │   - Intent & Tool Calling     │
        │   - Multimodal TKB OCR        │
        │   - Backward Planning         │
        │   - Anti-procrastination Copy │
        └───────────────┬───────────────┘
                        │ Structured JSON (Zod validated)
                        ▼
        ┌───────────────────────────────┐
        │ Deterministic Scheduler (TS)  │  (Pure TS, Timezone Asia/Ho_Chi_Minh)
        │ - Free-slot Complement Engine │
        │ - Priority/Order Bin-Packing  │
        │ - Zero-Overlap Invariant      │
        │ - Exact Overload Calculator   │
        └───────────────┬───────────────┘
                        │ Transaction
                        ▼
        ┌───────────────────────────────┐
        │    SQLite + Drizzle ORM       │◄──► Background Worker (node-cron)
        └───────────────────────────────┘          │
                                                   ▼
                                         PWA Web Push (VAPID) -> sw.js
```

## 2. Cấu hình AI mạnh (Tiered Flagship Routing)
Vì sản phẩm chạy đơn người dùng với API Key cá nhân, ưu tiên tối đa chất lượng suy luận, đọc ảnh TKB tiếng Việt chính xác và phản hồi tự nhiên. Mọi model đều cấu hình qua `.env` tại `src/lib/ai/provider.ts`:

| Tier | Biến `.env` | Model mặc định đề xuất | Vai trò trong sản phẩm |
| :--- | :--- | :--- | :--- |
| **Deep Planning** | `AI_MODEL_DEEP` | `gemini-4-carbon` | Rã đồ án lớn (*Backward Planning*), phân tích & đề xuất phương án xử lý khi quá tải (*Overload Advisor*). |
| **Primary & Vision** | `AI_MODEL_PRIMARY` | `gemini-4-neon` | Chat Agent + Tool Calling tương tác thời gian thực; Multimodal OCR trích xuất bảng ảnh Thời khóa biểu tiếng Việt. |
| **Fast Background** | `AI_MODEL_FAST` | `gemini-4-hydrogen` | Sinh lời nhắc chống trì hoãn, bản tin sáng & check-in tối trong Background Worker. |
| **Fallback** | `AI_MODEL_FALLBACK` | `gemini-3.8-flash` | Tự động chuyển dự phòng nếu model chính gặp rate-limit / lỗi tạm thời khi demo trực tiếp. |

- **Mở rộng BYOK / Đa nhà cung cấp:** `provider.ts` hỗ trợ công tắc `AI_PROVIDER=google | openai` (dùng `@ai-sdk/google` mặc định; dễ cắm thêm `@ai-sdk/openai` hoặc OpenAI-compatible base URL mà không sửa business logic).
- **Chính sách Thinking/Reasoning:** Bật reasoning cấu hình cao cho tác vụ `DEEP` (rã kế hoạch), giữ độ trễ thấp cho `PRIMARY` (chat stream mượt khi thuyết trình).

## 3. Cấu trúc thư mục chuẩn
```text
├── AGENTS.md                     # Luật lõi luôn nạp (≤ 80 dòng)
├── .agents/skills/project-memory # Skill tự đồng bộ bộ nhớ
├── docs/ai-context/              # Bộ nhớ phân mảnh tiết kiệm quota
├── data/studyflow.db             # SQLite local (gitignored)
├── public/
│   ├── icons/                    # PWA icons
│   └── sw.js                     # Service Worker (push + notificationclick)
├── worker/index.ts               # node-cron chạy song song qua concurrently
└── src/
    ├── app/
    │   ├── manifest.ts           # PWA Manifest
    │   ├── page.tsx              # Split-View (AI Chat + Calendar Grid)
    │   └── api/
    │       ├── chat/route.ts
    │       ├── timetable/parse/route.ts
    │       ├── schedule/{route.ts, reschedule/route.ts, export-ics/route.ts}
    │       ├── sessions/[id]/route.ts
    │       ├── fixed-blocks/route.ts
    │       ├── preferences/route.ts
    │       ├── push/{subscribe/route.ts, test/route.ts}
    │       └── demo/reset/route.ts
    ├── components/               # ui/, chat/, calendar/, reschedule/, settings/
    ├── db/                       # index.ts, schema.ts, seed.ts
    └── lib/
        ├── ai/                   # provider.ts, prompts.ts, schemas.ts, tools.ts
        ├── scheduler/            # types.ts, free-slots.ts, planner.ts, reschedule.ts, *.test.ts
        ├── push/web-push.ts
        └── ics/generator.ts
```

## 4. Cơ chế chạy ngầm & PWA
- `npm run dev` dùng `concurrently` chạy song song `next dev` và `tsx watch worker/index.ts` → tránh tuyệt đối lỗi nhân bản cron job khi Next.js Hot Module Reload (HMR).
- Worker quét mỗi phút theo `Asia/Ho_Chi_Minh`: nhắc trước phiên học (`remindBeforeMinutes`), bản tin sáng (`morningBriefTime`), check-in tối (`eveningCheckinTime`).
- Khóa chống trùng `referenceKey` (`session:<id>`, `morning:YYYY-MM-DD`, `evening:YYYY-MM-DD`) đảm bảo mỗi sự kiện chỉ gửi Push tối đa 1 lần.
