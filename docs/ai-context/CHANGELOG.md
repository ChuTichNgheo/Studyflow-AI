# Project Changelog (Append-Only)

> **Lưu ý tiết kiệm Quota:** AI không cần đọc file này khi lập trình thông thường. Chỉ append 1 dòng sau mỗi mốc hoàn thành và dùng khi cần xuất minh chứng tiến độ nhóm (CLO 4) hoặc tra cứu lịch sử.

| Ngày | Giai đoạn | Tóm tắt thay đổi | File chính |
| :--- | :--- | :--- | :--- |
| 2026-11-27 | Phase 0 | Chốt lộ trình 4 Phase, cấu hình AI Flagship Routing (Gemini 4), và dựng hệ thống bộ nhớ phân mảnh tiết kiệm quota (`AGENTS.md`, skill `project-memory`, `docs/ai-context/*`). | `AGENTS.md`, `.agents/skills/project-memory/SKILL.md`, `docs/ai-context/*` |
| 2026-11-27 | Phase 1 | Khởi tạo Next.js 15 + Tailwind v4, Drizzle SQLite (8 bảng + seed), Deterministic Scheduler + Auto-Reschedule core (6/6 Vitest pass, 60-trial stress test 0% overlap), AI routing & API nền tảng. | `package.json`, `src/db/*`, `src/lib/scheduler/*`, `src/lib/ai/provider.ts`, `src/app/api/*` |
