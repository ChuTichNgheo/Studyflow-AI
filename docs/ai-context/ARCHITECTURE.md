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

## 2. Cấu hình AI tối ưu Google AI Studio Free Tier (Smart Pool Routing)
Hệ thống tận dụng tối đa quỹ miễn phí của Google AI Studio (**> 1,040 requests/ngày**, không cần bật Billing) bằng cách tách pool theo đúng hạn mức RPM/RPD trong `src/lib/ai/provider.ts`, kèm cooldown 65 giây tự động xoay vòng nếu một model chạm `429`:

| Tier | Biến `.env` | Model mặc định (Free Tier) | Hạn mức Free | Vai trò trong sản phẩm |
| :--- | :--- | :--- | :--- | :--- |
| **Vision OCR** | `AI_MODEL_VISION` | `gemini-3.8-flash` | 5 RPM · 20 RPD | Multimodal OCR đọc bảng ảnh Thời khóa biểu tiếng Việt sắc nét (ít gọi/ngày). |
| **Deep Advisor** | `AI_MODEL_DEEP` | `gemini-3.8-flash` | 5 RPM · 20 RPD | Phân tích & đề xuất phương án giải cứu khi quá tải (*Overload Advisor*). |
| **Primary Chat** | `AI_MODEL_PRIMARY` | `gemini-3.5-flash-lite` | **15 RPM · 500 RPD** | Chat Agent + Tool Calling tương tác nhiều lượt mà không đụng trần 20 RPD. |
| **Fast Worker** | `AI_MODEL_FAST` | `gemini-3.1-flash-lite` | **15 RPM · 500 RPD** | Background Worker viết lời nhắc chống trì hoãn / bản tin sáng (tách quỹ riêng khỏi Chat). |
| **Fallback** | `AI_MODEL_FALLBACK` | `gemini-3.6-flash` | 5 RPM · 20 RPD | Dự phòng chất lượng cao khi xoay vòng pool. |

- **Sẵn sàng nâng cấp Paid/BYOK:** Nếu sau này bật Billing, chỉ cần sửa biến `.env.local` sang `gemini-4-carbon` / `gemini-4-neon` / `gemini-4-hydrogen` mà không phải sửa code.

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
