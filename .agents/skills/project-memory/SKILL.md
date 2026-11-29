---
name: project-memory
description: >-
  Use at the end of a work session, after completing a feature/phase, or whenever
  architecture, database schema, AI model config, or project decisions change.
  Updates docs/ai-context/ files concisely while keeping token footprint minimal.
---

# Project Memory Maintenance Protocol

Mục tiêu: Giữ bộ nhớ dự án luôn chính xác 100% cho các phiên AI dài hạn mà **không làm phình kích thước file** (bảo vệ quota/context window).

## Bước 1: Xác định đúng file cần cập nhật (Không sửa thừa)
Chỉ chỉnh sửa những file chịu ảnh hưởng trực tiếp từ thay đổi vừa làm:
1. **`docs/ai-context/CURRENT_STATE.md`** — *Luôn cập nhật* khi xong phiên/task, chuyển phase, thêm/sửa quyết định, hoặc gặp lỗi đang chờ xử lý.
2. **`docs/ai-context/DB_SCHEMA.md`** — *Chỉ cập nhật* khi sửa bảng/cột/index/migration trong `src/db/`.
3. **`docs/ai-context/ARCHITECTURE.md`** — *Chỉ cập nhật* khi thêm module/route lớn, đổi AI model routing, hoặc đổi cơ chế Scheduler/Worker/PWA.
4. **`docs/ai-context/SECURITY_TENANCY.md`** — *Chỉ cập nhật* khi đổi cơ chế Auth, Tenant Guard, RLS, Quota, BYOK, R2 hoặc PII Firewall.
5. **`docs/ai-context/API_CONTRACTS.md`** — *Chỉ cập nhật* khi đổi envelope response, error code, hoặc cấu trúc phân tầng `src/server/`.
6. **`docs/ai-context/DECISIONS.md`** — *Chỉ cập nhật* khi chốt thêm một quyết định kiến trúc/trade-off quan trọng mới (ADR).
7. **`docs/ai-context/TESTING_RUNBOOK.md`** — *Chỉ cập nhật* khi thay đổi lệnh test, CI gate, hoặc bộ AI Eval.
8. **`docs/ai-context/V2_EXPANSION_PLAN.md`** — *Chỉ cập nhật* khi đổi lộ trình phiên hoặc trạng thái kiến trúc v2.
9. **`docs/ai-context/CHANGELOG.md`** — *Luôn append* 1 dòng tóm tắt sau mỗi phiên có thay đổi thực tế.

## Bước 2: Luật giới hạn dung lượng (Anti-Bloat Rules)
- **`AGENTS.md`**: Giữ ≤ 80 dòng. Chỉ sửa khi thay đổi quy tắc cốt lõi cấp dự án.
- **`CURRENT_STATE.md`**: Giữ ≤ 65 dòng.
  - **Ghi đè (replace)** trạng thái cũ bằng trạng thái mới, KHÔNG nối dài nhật ký vào file này.
  - Các phiên/phase đã xong chỉ tóm gọn trong đúng 1 dòng (`- [x] ...`).
  - Mục `Việc tiếp theo` chỉ giữ tối đa 3–5 đầu việc cụ thể kế tiếp.
- **Không chép code dài** vào `docs/ai-context/`. Chỉ lưu đường dẫn file, contract API/schema, và lý do quyết định kỹ thuật.

## Bước 3: Định dạng chuẩn cho `CHANGELOG.md`
Thêm 1 dòng mới vào cuối bảng theo định dạng gọn (**mô tả ≤ 20 từ**):
```markdown
| YYYY-MM-DD | Phase/Session | Mô tả ngắn ≤ 20 từ | Đường dẫn file chính |
```

## Bước 4: Xác nhận hoàn tất
Sau khi cập nhật xong, thông báo ngắn gọn 1 dòng cho người dùng biết các file ngữ cảnh nào đã được đồng bộ (không cần in lại toàn bộ nội dung file).
