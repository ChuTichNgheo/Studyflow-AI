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
        │ Supabase Postgres (17 bảng, RLS, btree_gist)  │◄──► Cloud Cron (/api/cron/* + vercel.json)
        │ + DAL src/server/{repositories,services}/*    │          │  (Local: thin worker/index.ts)
        └───────────────────────────────────────────────┘          ▼
                                                     Web Push (VAPID) -> Resend Email Digest Fallback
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

## 3. Cấu trúc thư mục hiện tại (v2 Cloud SaaS — Phiên 1 → Phiên 9)
```text
├── AGENTS.md                        # Luật lõi luôn nạp (≤ 80 dòng)
├── vercel.json                      # Vercel Cron schedule (/api/cron/{reminders,daily-brief,evening-checkin})
├── .agents/skills/{project-memory,saas-audit}/
├── docs/ai-context/                 # Bộ nhớ phân mảnh tiết kiệm quota
├── drizzle/migrations/              # Postgres migrations (17 bảng + RLS + btree_gist)
├── public/{icons/, sw.js}           # PWA icons + Service Worker (Web Push)
├── worker/index.ts                  # Thin local runner gọi lại cron-notifications.service.ts
└── src/
    ├── middleware.ts                # Supabase SSR session refresh + x-request-id (bỏ qua /p/, /api/public/, /api/cron/)
    ├── config/                      # brand.ts, ai-plans.ts, personas.ts (4 Persona Packs)
    ├── db/pg/                       # Postgres client (max_pipeline: 1), schema/{core,domain}.ts
    ├── server/
    │   ├── auth/                    # workspace-context.ts (getUser), bootstrap.ts
    │   ├── repositories/            # 16 repositories scoped workspaceId (0 raw db.* trong API)
    │   └── services/                # schedule, portfolio, public-portfolio, ai-guard, media, rate-limit, workspace, push, notification-dispatcher, cron-notifications, demo-seed
    ├── app/
    │   ├── page.tsx, login/, auth/callback/, manifest.ts
    │   ├── p/[slug]/                # Public CV SSR, not-found, opengraph-image (PII Firewall + PIN + QR)
    │   └── api/
    │       ├── auth/*, workspaces/*, onboarding/complete/, health/
    │       ├── cron/{reminders,daily-brief,evening-checkin}/route.ts
    │       ├── chat/, timetable/parse/, fixed-blocks/*, preferences/, demo/reset/
    │       ├── schedule/*, sessions/[id]/, goals/*, tasks/*, push/*
    │       ├── subjects/*, graduation/*, settings/ai-{quota,keys}/, uploads/[...path]/
    │       ├── public-profile/{route,avatar/route}
    │       └── public/cv/[slug]/{unlock,assets/[token]}/route
    ├── components/
    │   ├── StudyFlowWorkspace.tsx   # Split-View: Chat + 4 tab điều khiển bởi PersonaProvider
    │   ├── persona/, workspace/, auth/, chat/, calendar/, subjects/, activities/, focus/, reschedule/, settings/
    │   ├── roadmap/                 # RoadmapWorkspace, PortfolioModal (QR PDF A4), PublicCvStudioModal
    │   └── public-cv/               # PublicPinGate, PublicCvView (3 themes + Print QR + Lightbox)
    └── lib/
        ├── ai/, cron/auth.ts, crypto/{byok,pin}.ts, cv/qr.ts, email/{resend,templates}.ts, http/, supabase/, storage/, ics/
        └── scheduler/, subjects/, graduation/, push/
```

## 4. Cloud Cron, Resend Digest Fallback & Lưu ý Windows
- **Cloud Cron (`/api/cron/*` + `vercel.json`):** Xác thực `Authorization: Bearer <CRON_SECRET>` bằng `crypto.timingSafeEqual` (fail-closed); chống gửi trùng nguyên tử qua `ON CONFLICT (workspace_id, reference_key) DO NOTHING`; hỗ trợ đa múi giờ IANA theo `workspace.timezone`; tự động fallback sang **Resend Email Digest** khi workspace không có thiết bị Web Push (hoặc Push lỗi) và degrade an toàn sang `in_app` nếu chưa cấu hình Resend.
- **Local Dev (`npm.cmd run dev`):** Chạy song song `next dev` (KHÔNG dùng `--turbopack` vì đường dẫn tiếng Việt trên Windows) và `tsx watch worker/index.ts` (thin runner gọi chung `cron-notifications.service.ts`).
- **Không chạy `npm.cmd run build` trực tiếp** khi `next dev` đang chạy (sẽ phá `.next` gây mất hydration); dùng `$env:NEXT_DIST_DIR='.next-verify'` rồi xóa `.next-verify` sau đó.
