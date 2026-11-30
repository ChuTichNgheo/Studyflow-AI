# Testing, AI Evals & Verification Runbook (v2 Cloud SaaS)

> Chỉ đọc file này khi viết test, dựng CI, xây bộ AI Evals, hoặc nghiệm thu Definition of Done (DoD) trước khi kết thúc phiên.

## 1. Chiến lược Kiểm chứng 4 Tầng (Chống "AI Wrapper Slop")

| Tầng | Công cụ | Phạm vi bắt buộc | Mục tiêu chất lượng |
| :--- | :--- | :--- | :--- |
| **Tier 1: Unit & Stress** | `vitest` | `src/lib/scheduler/*`, `grades`, `gpa`, `drl`, `readiness`, `portfolio`, `PII sanitizer`, `AES-256-GCM crypto`, `PersonaRegistry`. | **0% overlap** trên stress test (≥ 60–1.000 trials), thuật toán xếp lịch < 5ms/run, 100% pure logic pass. |
| **Tier 2: Security & Integration** | `vitest` + Postgres test DB | **IDOR Matrix** (User A gọi GET/PATCH/DELETE vào ID của User B → bắt buộc `404`); **Atomic Quota Concurrency** (10 request song song không vượt hạn mức); **Cron Idempotency** (chạy đúp cùng phút chỉ ghi 1 `notification_logs`). | 0 lỗ hổng cross-tenant; 0 race condition; 0 double-push. |
| **Tier 3: AI Eval Suite** | `npm.cmd run eval:ai` (`tests/evals/`) | 25 ca thực tế (10 Chat Intent/slang, 5 Backward Plan + 0% overlap, 5 Vault/Poster Vision, 5 TKB OCR mờ/nghiêng/tiết/non-TKB) + ảnh PNG sinh bằng `sharp`. | `schema_valid_rate ≥ 98%`, `field_accuracy ≥ 85%`, đo `p50/p95 latency` & USD; hỗ trợ `--dry-run` (0đ) và `--category/--limit`. |
| **Tier 4: E2E Critical Flows** | `npm.cmd run test:e2e` (`tests/e2e/`) | Auth Boundary (`/`, `/admin`, `/login`), Cron & Admin 401 guard, Health Zero-PII, Incognito `/p/[slug]` Verified Proof + PIN Gate + Zero-PII HTML/RSC, 404 private. | 100% luồng lõi pass trên production build (`PLAYWRIGHT_USE_START=1`); chạy tự động trên GitHub Actions CI (`.github/workflows/ci.yml`). |

## 2. Lệnh kiểm chứng chuẩn trên Windows (PowerShell 5.1)
```powershell
npm.cmd run lint; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm.cmd run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm.cmd run test; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm.cmd run eval:ai -- --dry-run; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
```
Kiểm tra production build & Playwright E2E **an toàn không phá dev server**:
```powershell
$env:NEXT_DIST_DIR='.next-verify'; npm.cmd run build; $code=$LASTEXITCODE
if ($code -eq 0) { $env:PLAYWRIGHT_USE_START='1'; $env:PLAYWRIGHT_PORT='3005'; $env:PLAYWRIGHT_BROWSER_CHANNEL='msedge'; npm.cmd run test:e2e; $code=$LASTEXITCODE }
Remove-Item -Recurse -Force .next-verify -ErrorAction SilentlyContinue; git checkout -- tsconfig.json; exit $code
```

## 3. Definition of Done (DoD) cho MỖI Phiên v2
Trước khi tuyên bố hoàn thành một phiên (Phiên 1 → Phiên 10), bắt buộc đạt đủ 5 điều kiện:
1. **Code sạch & đúng biên:** Không còn query DB trực tiếp trong route handler mới/sửa; input qua Zod; response theo `API_CONTRACTS.md`.
2. **Test mới cho rủi ro mới:** Mỗi phiên thêm ít nhất 1 bộ test tương ứng (schema/IDOR/quota/R2/PII/idempotency).
3. **Xanh toàn bộ kiểm chứng:** `vitest` pass 100%, `tsc --noEmit` 0 lỗi (và `NEXT_DIST_DIR='.next-verify'` build pass ở cuối các mốc lớn).
4. **Rà soát bảo mật nhanh:** Kích hoạt skill `saas-audit` nếu phiên có đụng tới Auth, DB, API, R2, Quota hoặc `/p/[slug]`.
5. **Đồng bộ bộ nhớ:** Kích hoạt skill `project-memory` để cập nhật `CURRENT_STATE.md`, doc chuyên biệt liên quan và nối 1 dòng ≤ 20 từ vào `CHANGELOG.md`, sau đó commit gọn 1 phiên = 1 commit rõ ràng.
