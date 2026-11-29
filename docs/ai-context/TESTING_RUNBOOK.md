# Testing, AI Evals & Verification Runbook (v2 Cloud SaaS)

> Chỉ đọc file này khi viết test, dựng CI, xây bộ AI Evals, hoặc nghiệm thu Definition of Done (DoD) trước khi kết thúc phiên.

## 1. Chiến lược Kiểm chứng 4 Tầng (Chống "AI Wrapper Slop")

| Tầng | Công cụ | Phạm vi bắt buộc | Mục tiêu chất lượng |
| :--- | :--- | :--- | :--- |
| **Tier 1: Unit & Stress** | `vitest` | `src/lib/scheduler/*`, `grades`, `gpa`, `drl`, `readiness`, `portfolio`, `PII sanitizer`, `AES-256-GCM crypto`, `PersonaRegistry`. | **0% overlap** trên stress test (≥ 60–1.000 trials), thuật toán xếp lịch < 5ms/run, 100% pure logic pass. |
| **Tier 2: Security & Integration** | `vitest` + Postgres test DB | **IDOR Matrix** (User A gọi GET/PATCH/DELETE vào ID của User B → bắt buộc `404`); **Atomic Quota Concurrency** (10 request song song không vượt hạn mức); **Cron Idempotency** (chạy đúp cùng phút chỉ ghi 1 `notification_logs`). | 0 lỗ hổng cross-tenant; 0 race condition; 0 double-push. |
| **Tier 3: AI Eval Suite** | Script `tests/evals/` (chạy thủ công / nightly) | 20–30 ca dữ liệu thực tế khó: ảnh TKB mờ/nghiêng, câu chat tiếng Việt lóng/mơ hồ, đề bài có deadline phức tạp, poster sự kiện ĐRL. | `schema_valid_rate ≥ 98%`, đo `field_accuracy` & `p95 latency` trước/sau khi sửa prompt hoặc đổi model. |
| **Tier 4: E2E Critical Flows** | Playwright *(Phiên 10)* | Login → Onboarding Persona → Tạo Goal & xếp lịch → Upload ảnh R2 → Bật `/p/[slug]` → Mở ẩn danh xác nhận hiển thị đẹp & không lộ PII. | 100% luồng thương mại lõi chạy xanh trên môi trường preview. |

## 2. Lệnh kiểm chứng chuẩn trên Windows (PowerShell 5.1)
```powershell
npm.cmd run test; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm.cmd run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
```
Kiểm tra production build **an toàn không phá dev server**:
```powershell
$env:NEXT_DIST_DIR='.next-verify'; npm.cmd run build; $code=$LASTEXITCODE; Remove-Item -Recurse -Force .next-verify -ErrorAction SilentlyContinue; exit $code
```

## 3. Definition of Done (DoD) cho MỖI Phiên v2
Trước khi tuyên bố hoàn thành một phiên (Phiên 1 → Phiên 10), bắt buộc đạt đủ 5 điều kiện:
1. **Code sạch & đúng biên:** Không còn query DB trực tiếp trong route handler mới/sửa; input qua Zod; response theo `API_CONTRACTS.md`.
2. **Test mới cho rủi ro mới:** Mỗi phiên thêm ít nhất 1 bộ test tương ứng (schema/IDOR/quota/R2/PII/idempotency).
3. **Xanh toàn bộ kiểm chứng:** `vitest` pass 100%, `tsc --noEmit` 0 lỗi (và `NEXT_DIST_DIR='.next-verify'` build pass ở cuối các mốc lớn).
4. **Rà soát bảo mật nhanh:** Kích hoạt skill `saas-audit` nếu phiên có đụng tới Auth, DB, API, R2, Quota hoặc `/p/[slug]`.
5. **Đồng bộ bộ nhớ:** Kích hoạt skill `project-memory` để cập nhật `CURRENT_STATE.md`, doc chuyên biệt liên quan và nối 1 dòng ≤ 20 từ vào `CHANGELOG.md`, sau đó commit gọn 1 phiên = 1 commit rõ ràng.
