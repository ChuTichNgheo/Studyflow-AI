# BÁO CÁO ĐỒ ÁN CUỐI KỲ — MÔN NHẬP MÔN NGÀNH

- **Trường**: Trường Đại học Lạc Hồng (LHU) — Khoa Công nghệ Thông tin
- **Đề tài**: *Xây dựng nền tảng trợ lý điều phối học tập đa phương thức StudyFlow AI (WorkAgent) tích hợp chuẩn ĐRL/KN-PVCĐ và CV Studio cho sinh viên Đại học Lạc Hồng*
- **Giảng viên hướng dẫn**: Nguyễn Vũ Duy Quang
- **Nhóm sinh viên thực hiện**:
  1. **Nguyễn Thành Lộc** — MSSV: `126000081` (Nhóm trưởng)
  2. **Tống Phước Gia Phát** — MSSV: `126000969`
  3. **Phạm Hoàng Gia Bảo** — MSSV: `126001165`
  4. **Phan Minh Quân** — MSSV: `126002534`
- **Địa điểm & Thời gian**: Đồng Nai, tháng 12 năm 2026

---

## LỜI CẢM ƠN

Nhóm chúng em xin gửi lời cảm ơn chân thành đến giảng viên **Nguyễn Vũ Duy Quang** — người đã tận tình giảng dạy, định hướng tư duy giải quyết vấn đề kỹ thuật, phương pháp ứng dụng Trí tuệ nhân tạo có trách nhiệm và quy trình làm việc nhóm bài bản trong suốt học phần **Nhập môn ngành** tại Khoa Công nghệ Thông tin, Trường Đại học Lạc Hồng.

Chúng em cũng xin cảm ơn các bạn sinh viên LHU đã đóng góp ý kiến thực tế về quy trình tính Điểm Rèn Luyện, hoạt động Kết nối – Phục vụ Cộng đồng (KN-PVCĐ) và nhu cầu lưu trữ minh chứng học tập, giúp sản phẩm **StudyFlow AI (WorkAgent)** trở nên gần gũi và thiết thực hơn.

---

## TÓM TẮT ĐỀ TÀI (ABSTRACT)

Sinh viên đại học theo hệ tín chỉ — đặc biệt tại Trường Đại học Lạc Hồng — phải đồng thời quản lý bốn mảng dữ liệu phân tán: (1) Thời khóa biểu và các hạn chót đồ án/kiểm tra, (2) Ảnh chụp bảng, minh chứng điểm cộng và tài liệu slide PDF của từng học phần, (3) Phiếu Đánh giá Kết quả Rèn luyện 3 Mục gắn liền với điểm hoạt động Kết nối – Phục vụ Cộng đồng (KN-PVCĐ), và (4) Hồ sơ năng lực 4 năm (GPA 4.0, tín chỉ, chứng chỉ, CV thực tập). Các công cụ rời rạc như Google Calendar, Zalo hay ChatGPT thuần túy thường gặp vấn đề thao tác thủ công nhiều, thất lạc minh chứng và rủi ro **ảo giác AI (AI Hallucination)** khi tính toán thời gian hoặc điểm số.

Đề tài xây dựng nền tảng web **StudyFlow AI (WorkAgent)** theo **Kiến trúc Lai (Hybrid AI + Deterministic Core)** trên nền Next.js 15, Supabase PostgreSQL (17 bảng có Row-Level Security và ràng buộc `btree_gist`), Cloudflare R2 và Google Gemini 3.x (2-Phase Tool Calling). AI chỉ đảm nhận xử lý ngôn ngữ tự nhiên, giọng nói tiếng Việt, nhận diện ảnh/tài liệu PDF và tóm tắt nội dung; trong khi toàn bộ phép tính lịch **0% trùng lặp**, mô phỏng **What-If**, **Phiếu ĐRL 3 Mục chuẩn LHU**, **GPA 4.0** và số liệu **CV Studio A4 (4 mẫu thiết kế kèm mã QR Verified Proof)** được thực thi bằng thuật toán TypeScript tất định. Hệ thống đạt **0 lỗi TypeScript**, **0 cảnh báo ESLint**, **133/133 bài kiểm thử tự động Vitest (34/34 tệp)**, **25/25 AI Evals** và **8/8 Playwright E2E**.

---

## CHƯƠNG 1. TỔNG QUAN ĐỀ TÀI VÀ PHÂN TÍCH BÀI TOÁN

### 1.1. Đặt vấn đề từ thực tiễn sinh viên Đại học Lạc Hồng
Qua khảo sát thực tế thói quen học tập của sinh viên Khoa CNTT, Trường Đại học Lạc Hồng, nhóm nhận diện 4 điểm nghẽn lặp lại ở hầu hết các học kỳ:
1. **Xung đột lịch học và vỡ kế hoạch đột xuất**: Sinh viên có lịch học cố định theo TKB, lịch làm thêm và các sự kiện/hội thảo của Khoa/Đoàn trường. Khi một kế hoạch bị lỡ hoặc có hội thảo mới xuất hiện, việc tự sắp xếp lại hàng loạt phiên ôn thi mất nhiều thời gian và dễ dẫn đến trễ hạn chót.
2. **Thất lạc minh chứng điểm cộng và phân tán tài liệu môn học**: Ảnh chụp bài làm trên bảng lấy điểm cộng, đề bài tập và các tệp slide PDF thường nằm rải rác trong thư viện ảnh điện thoại và các nhóm Zalo. Đến cuối kỳ, khi giảng viên yêu cầu đối chiếu điểm cộng hoặc khi cần tổng hợp đề cương ôn thi, sinh viên rất khó tìm lại kịp thời.
3. **Nhầm lẫn cách tính Phiếu ĐRL 3 Mục & KN-PVCĐ chuẩn LHU**: Nhiều sinh viên năm nhất nhầm giữa điểm hoạt động KN-PVCĐ (tối đa 40đ ở Mục II, thưởng vượt trần tối đa +5đ = 45đ) với tổng Điểm Rèn Luyện 100đ, hoặc quên lưu ảnh check-in minh chứng sau khi tham gia hội thảo (`+10đ`), hiến máu/khám sức khỏe (`+20đ`).
4. **Bị động khi chuẩn bị CV thực tập năm 3–4**: Thành tích học tập (GPA 4.0, môn chuyên ngành điểm A, đồ án, chứng chỉ, ĐRL, KN-PVCĐ) không được tích lũy có hệ thống qua từng học kỳ, khiến sinh viên lúng túng khi nộp hồ sơ thực tập doanh nghiệp.

### 1.2. So sánh giải pháp với các công cụ phổ biến

| Tiêu chí so sánh | ChatGPT / Gemini Web | Google Calendar / Notion | Cổng ME LHU | StudyFlow AI (WorkAgent) |
| :--- | :---: | :---: | :---: | :---: |
| Hiểu giọng nói, chụp ảnh trực tiếp & đọc PDF slide | Có (tĩnh) | Không | Không | **Có (tự phân loại đúng môn)** |
| Đảm bảo **0% trùng lịch** & Tự dời lịch khi bận | Không (dễ bịa giờ) | Xếp tay thủ công | Chỉ xem TKB | **Thuật toán tất định + `btree_gist`** |
| Mô phỏng **What-If** trước khi đi hội thảo trường | Không | Không | Không | **Có (1 chạm chốt & tự dời)** |
| Tính đúng **Phiếu ĐRL 3 Mục & KN-PVCĐ LHU** | Dễ tính sai | Phải tự lập công thức | Chỉ xem kết quả duyệt | **Chuẩn hóa 3 Mục + tự cộng `+10/+20đ`** |
| Đồng bộ dữ liệu LHU an toàn không cần mật khẩu | — | — | Đăng nhập nội bộ | **Copy-Paste 0đ AI & OCR ME App** |
| Xuất **CV A4 đẹp (4 mẫu)** + **QR Verified Proof** | Chỉ xuất chữ thô | Không | Không | **Có (Live A4 Preview + Public CV)** |

### 1.3. Mục tiêu và phạm vi đề tài
- Xây dựng ứng dụng web Full-stack (hỗ trợ cài đặt PWA trên máy tính và điện thoại) tập trung giải quyết trọn vòng đời 4 năm của sinh viên LHU qua 4 phân hệ liên thông: **Lịch học**, **Kho Môn học & Tài liệu PDF**, **Hoạt động ĐRL / KN-PVCĐ**, và **Lộ trình 4 năm & CV Studio**.
- Tuyệt đối tuân thủ đạo đức bảo mật: **không yêu cầu mật khẩu cổng ME LHU** của sinh viên; tách bạch hoàn toàn dữ liệu riêng tư với trang Public CV công khai qua tường lửa PII.

---

## CHƯƠNG 2. CƠ SỞ LÝ THUYẾT VÀ CÔNG NGHỆ SỬ DỤNG

### 2.1. Kiến trúc Lai (Hybrid AI + Deterministic Core) chống ảo giác 100%
Mô hình Ngôn ngữ Lớn (LLM) rất mạnh trong việc hiểu ý định tự nhiên tiếng Việt, đọc ảnh chụp bảng và tóm tắt tài liệu PDF, nhưng yếu ở tính toán số học chính xác và ràng buộc không trùng lặp thời gian. Vì vậy, hệ thống áp dụng nguyên tắc phân tách trách nhiệm nghiêm ngặt:
- **Tầng Nhận thức AI (Cognitive Layer)**: Sử dụng Google Gemini 3.x qua Vercel AI SDK với lược đồ JSON chuẩn hóa bằng `Zod` (`generateObject` / `generateText` 2-Phase `maxSteps: 1` để bảo toàn `thought_signature`). AI chỉ trả về cấu trúc có kiểm chứng (tên mục tiêu, danh sách đầu việc, phân loại ảnh/PDF, đoạn tóm tắt CV) và **không được phép tự ghi lịch hay tự cộng nhẩm điểm vào CSDL**.
- **Tầng Lõi Tất định (Deterministic Core)**: Các mô-đun TypeScript thuần (`scheduler`, `grades`, `gpa`, `drl`, `readiness`, `me-parser`, `render-cv-html`) trực tiếp thực hiện xếp lịch theo Backward Planning (0% trùng TKB và giờ ngủ), tính GPA 4.0, tính Phiếu ĐRL 3 Mục LHU và dựng HTML/CSS CV A4.

### 2.2. Ngăn xếp công nghệ (Technology Stack)

| Tầng hệ thống | Công nghệ triển khai thực tế | Vai trò chính |
| :--- | :--- | :--- |
| **Giao diện (Frontend)** | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Framer Motion, Lucide Icons | Giao diện Bento 2.0 responsive, PWA, Camera WebRTC, Live A4 Preview |
| **Xác thực & CSDL** | Supabase Auth (`@supabase/ssr`), Supabase PostgreSQL, Drizzle ORM (`17 bảng`), RLS, `btree_gist` | Đa không gian làm việc Zero-IDOR, chống trùng phiên ở tầng CSDL |
| **Lưu trữ Media** | Cloudflare R2 (`@aws-sdk/client-s3`), `sharp`, Kiểm tra Magic Bytes | Nén ảnh WebP ≤ 400KB (xóa EXIF), lưu PDF ≤ 15MB, proxy xác thực |
| **Trí tuệ nhân tạo** | Vercel AI SDK (`ai` + `@ai-sdk/google`), Google Gemini 3.x, `zod`, BYOK AES-256-GCM | Vision OCR, đọc PDF trực tiếp, AI Cram Sheet, định mức Atomic Quota |
| **Thông báo & Tự động** | Web Push (VAPID), Service Worker (`/sw.js`), Cloud Cron (`/api/cron/*`), Resend Email | Nhắc trước giờ học/sự kiện 30p, bản tin sáng/tối, chống gửi trùng |
| **Kiểm thử chất lượng** | Vitest (Unit & Live Integration), Playwright E2E, ESLint 9, TypeScript strict | Đảm bảo độ tin cậy ở 4 tầng kiểm thử tự động |

---

## CHƯƠNG 3. PHÂN TÍCH VÀ THIẾT KẾ HỆ THỐNG

### 3.1. Kiến trúc tổng thể và cô lập đa người dùng (Zero-IDOR)
Mọi yêu cầu API nội bộ đều đi qua `requireWorkspaceContext()` (xác thực trực tiếp bằng `supabase.auth.getUser()`), khóa truy vấn trong lớp kho lưu trữ `src/server/repositories/` theo `workspaceId`, và được bảo vệ lớp thứ hai bởi **Row-Level Security (RLS)** trên toàn bộ **17/17 bảng PostgreSQL** (`users`, `workspaces`, `workspace_quotas`, `public_profiles`, `ai_usage_logs`, `user_ai_keys`, `user_preferences`, `fixed_blocks`, `goals`, `tasks`, `study_sessions`, `chat_messages`, `push_subscriptions`, `notification_logs`, `subjects`, `subject_items`, `graduation_milestones`).

### 3.2. Thiết kế thuật toán Deterministic Scheduler & Ràng buộc 0% trùng lịch
1. Thu thập toàn bộ khung giờ cố định (`fixed_blocks` lặp theo tuần từ TKB OCR + khối bận đột xuất `busy_once`), khung giờ ngủ (`sleepStart` – `sleepEnd`) và các phiên đã xếp.
2. Sắp xếp các đầu việc theo hạn chót tăng dần và độ ưu tiên (Backward Planning), ưu tiên điền vào khung giờ sinh viên thích học (`preferredSlots`) đồng thời giới hạn tổng phút học mỗi ngày (`maxDailyStudyMinutes`).
3. Kiểm tra bất biến `invariantCheck` trước khi ghi giao dịch; ở tầng PostgreSQL, chỉ mục loại trừ `btree_gist` đảm bảo tuyệt đối không thể xảy ra hai phiên `scheduled` chồng lấn nhau ngay cả khi có yêu cầu đồng thời.

### 3.3. Mô hình hóa Phiếu Đánh giá Kết quả Rèn luyện 3 Mục & KN-PVCĐ chuẩn LHU
Hệ thống số hóa nguyên vẹn **Phiếu Đánh giá Kết quả Rèn luyện (Thang 100 điểm)** của Trường Đại học Lạc Hồng trong `src/config/lhu-rules.ts` và `src/lib/subjects/drl.ts`:
- **Mục I — Chấp hành pháp luật & quy định nhà trường (`0–40 điểm`)**: Không vi phạm pháp luật (`+20đ`) + Không vi phạm quy định nhà trường (`+20đ`).
- **Mục II — Kết quả tham gia hoạt động KN-PVCĐ (`0–40 điểm`, tối đa `45 điểm`)**:
  - Tổng hợp tự động từ kho minh chứng hoạt động trong kỳ.
  - Định mức mặc định thực tế tại LHU: hoạt động **tham dự / ngồi nghe** (hội thảo, tọa đàm, talkshow, CLB...) cộng **`+10 điểm KN-PVCĐ`**; hoạt động **đóng góp trực tiếp / sức khỏe cộng đồng** (hiến máu nhân đạo, khám sức khỏe cộng đồng, tình nguyện thực địa...) cộng **`+20 điểm KN-PVCĐ`**.
  - **Quy tắc thưởng vượt trần**: Nếu tổng điểm KN-PVCĐ vượt `40đ`, sinh viên được khuyến khích cộng thêm tối đa **`+5 điểm`** (tối đa `45đ` ở Mục II, bảo đảm tổng học kỳ không vượt quá `100đ`).
- **Mục III — Ban cán sự lớp, Đoàn thể, CLB hoặc Thành tích đặc biệt (`0–20 điểm`, chọn 1 trong 4 nhóm)**: (III.1) Ban cán sự lớp / BCH Chi đoàn, Chi hội; (III.2) BCH Đoàn TN Khoa / Liên chi hội; (III.3) BCH Đoàn – Hội trường / Đội trưởng tình nguyện / Chủ nhiệm CLB; (III.4) Thành tích đặc biệt có giấy khen/quyết định tuyên dương.
- **Phân loại 6 bậc**: Xuất sắc (`90–100`), Tốt (`80–dưới 90`), Khá (`65–dưới 80`), Trung bình (`50–dưới 65`), Yếu (`35–dưới 50`), Kém (`dưới 35`).

### 3.4. Thiết kế Tường lửa PII cho Public CV (`/p/[slug]`) & Đồng bộ ME LHU an toàn
- **Tường lửa PII (Allowlist-Only)**: Trang `/p/[slug]` chỉ được phép xuất những trường công khai đã được chủ sở hữu bật chọn (`isPublic = true`) thông qua `PublicPortfolioDTO`; tuyệt đối chặn rò rỉ email, số điện thoại, lịch sử chat, mật khẩu hay ghi chú riêng tư. Hỗ trợ 3 chế độ hiển thị (`private`, `unlisted`, `public`), khóa mã **PIN** băm bằng `scrypt` và ngày hết hạn liên kết.
- **Đồng bộ ME LHU không cần mật khẩu**: Thay vì thu thập tài khoản đăng nhập ME LHU (tiềm ẩn rủi ro bảo mật), hệ thống cung cấp bộ **Copy-Paste Parser thuần TypeScript (0đ AI)** và **OCR Ảnh chụp màn hình ME App**, đi kèm thuật toán khử trùng lặp theo tên hoạt động và giao diện `LhuSyncAdapter` sẵn sàng kết nối OAuth nếu Trung tâm CNTT LHU (IRC) cấp API chính thức trong tương lai.

---

## CHƯƠNG 4. HIỆN THỰC HÓA CÁC PHÂN HỆ CỐT LÕI

### 4.1. Trợ lý AI Đa phương thức, Chụp trực tiếp WebRTC & Tài liệu Môn học PDF
- **Chụp ảnh trực tiếp (`CameraCaptureModal.tsx`)**: Mở live viewfinder qua WebRTC ngay trên máy tính/PWA và điện thoại, có nút lật camera trước/sau, lưới căn bảng 3×3, nén ảnh JPEG < 4MB và fallback `capture="environment"`.
- **Tải & phân tích tài liệu PDF (≤ 15MB)**: Nút máy ảnh trong `ChatPanel` mở menu 1 chạm gồm 3 chức năng (*Chụp ảnh trực tiếp*, *Chọn ảnh từ máy*, *Tải tài liệu môn học PDF*). Tệp tải lên được kiểm tra chữ ký nhị phân (Magic Bytes `%PDF-`, PNG, JPEG, WebP), lưu an toàn lên Cloudflare R2 (`workspaces/{wsId}/documents/{uuid}.pdf`) và gửi trực tiếp cho Gemini phân loại đúng môn học, tóm tắt trọng tâm và phát hiện hạn nộp bài tập.
- **Kho Môn học (`SubjectsWorkspace.tsx`) & AI Cram Sheet**: Hiển thị thẻ **Document Card** chuyên biệt cho PDF kèm **Modal Xem trước PDF nội tuyến** và nút tải xuống; mô-đun **AI Cram Sheet** khai thác đồng thời ảnh bảng, điểm cộng và tài liệu PDF để tổng hợp đề cương ôn thi trong 1 chạm.

### 4.2. Điều phối Lịch học, What-If Dry-Run & Auto-Reschedule
- Hỗ trợ quét ảnh TKB bằng AI Vision (kèm chụp trực tiếp TKB) để tự đồng bộ sang danh sách môn học.
- Khi sinh viên dán Poster hội thảo hoặc hỏi thử đi sự kiện, công cụ `simulateEventImpact` chạy mô phỏng **What-If Dry-Run** mà không sửa DB, hiển thị rõ danh sách phiên bị ảnh hưởng và cho phép bấm **1 nút Chốt tham gia & tự dời lịch**.

### 4.3. Phiếu ĐRL 3 Mục tương tác & Trung tâm Đồng bộ ME LHU
- Giao diện tab **ĐRL** (`ActivitiesWorkspace.tsx`) hiển thị trực quan thanh tiến độ 6 bậc LHU (`35 / 50 / 65 / 80 / 90 / 100`) cùng bảng tự đánh giá 3 Mục tương tác (lưu bền vững trong `workspaces.persona_config`).
- Khi thêm hoạt động mới có sẵn 2 nút chọn nhanh chuẩn LHU (**Tham dự / Ngồi nghe `+10đ`** và **Hiến máu / Khám sức khỏe `+20đ`**); mọi minh chứng mới tự động cộng đồng bộ sang cột mốc KN-PVCĐ ở tab **4N**.
- Modal **Đồng bộ ME LHU** (`LhuSmartImportModal.tsx`) gắn trực tiếp tại 3 tab `Môn`, `ĐRL`, `4N` giúp nhập hàng loạt bảng điểm hoặc danh sách KN-PVCĐ trong vài giây và tự đánh dấu các dòng trùng lặp.

### 4.4. Lộ trình 4 năm (`4N`), CV Studio A4 (4 Mẫu) & Public CV QR
- Tab **4N** (`RoadmapWorkspace.tsx`) tự động đồng bộ 3 trụ cột (Tín chỉ tích lũy, GPA 4.0, ĐRL LHU) cùng 7 mốc chuẩn đầu ra (KN-PVCĐ, Ngoại ngữ TOEIC/IELTS, Tin học MOS/IC3, GDQP, GDTC, Thực tập, Đồ án tốt nghiệp).
- **CV Studio A4 (`PortfolioModal.tsx` & `render-cv-html.ts`)**: Tổng hợp 100% dữ liệu thật vào **4 mẫu thiết kế A4 chuyên nghiệp**:
  1. **Mẫu 1 — Xanh Dương Pill (`sky-blue-pill`)**: 2 cột hiện đại, banner tên bo tròn, tiêu đề sidebar dạng pill trắng.
  2. **Mẫu 2 — Vàng Kem Thanh Lịch (`warm-beige-pill`)**: Sidebar vàng kem bo góc trên, khung tiêu đề viền nâu ấm.
  3. **Mẫu 3 — Đen Trắng Studio (`monochrome-capsule`)**: Cột trái viên nang gradient xám-đen kèm 4 badge công cụ vuông đen chữ trắng, tương phản mạnh.
  4. **Mẫu 4 — Xanh Navy Sóng (`navy-wave-split`)**: Nền xanh Navy kết hợp đường cong sóng SVG đảo cột và thẻ tiêu đề trắng sát mép phải.
- Hỗ trợ đổi màu nhấn, **Xem trước trang A4 sống (Live Preview)**, tùy chỉnh thông tin liên hệ chỉ dùng khi in PDF cục bộ, và tự động gắn mã **QR Verified Proof** trỏ về `/p/[slug]`.

---

## CHƯƠNG 5. KIỂM THỬ HỆ THỐNG VÀ KIỂM CHỨNG CHỐNG ẢO GIÁC AI

### 5.1. Kết quả kiểm thử tự động 4 tầng

| Tầng kiểm thử | Công cụ / Lệnh thực thi | Kết quả thực tế | Phạm vi bao phủ chính |
| :--- | :--- | :---: | :--- |
| **Tầng 1 — Tĩnh & Chuẩn code** | `npm run typecheck` (`tsc --noEmit`) & `npm run lint` | **PASS (0 lỗi, 0 cảnh báo)** | Toàn bộ TypeScript strict mode & quy chuẩn Next.js/ESLint |
| **Tầng 2 — Unit & Live Integration** | `npm test` (`vitest run`) | **PASS (34/34 tệp · 133/133 tests)** | Scheduler 0% trùng, PDF Magic Bytes 15MB, Phiếu ĐRL 3 Mục LHU & `+10/+20đ`, ME Parser chống trùng, 4 mẫu CV XSS-safe, Live Supabase RLS/IDOR/Quota/R2/Cron |
| **Tầng 3 — Đánh giá chất lượng AI** | `npm run eval:ai` (`tests/evals/`) | **PASS (25/25 cases · 100%)** | Kiểm chứng ý định gọi tool, bóc deadline, chống bịa số liệu |
| **Tầng 4 — Luồng người dùng E2E** | `npm run test:e2e` (Playwright) | **PASS (8/8 kịch bản)** | Đăng nhập, chuyển Workspace, Public CV `/p/[slug]`, kiểm soát quyền `/admin` |

### 5.2. Ứng dụng Prompt Engineering & Kiểm chứng Chống Ảo giác (Hallucination Fact-Check)
Toàn bộ prompt gửi tới Gemini trong `src/lib/ai/prompts.ts`, `subject-vault.ts`, `cram-sheet.ts` và `portfolio.ts` đều tuân thủ chuẩn cấu trúc **5 thành phần (Role – Context – Task – Constraint – Output)**:
- **Role**: Định danh rõ vai trò trợ lý học tập cho sinh viên Đại học Lạc Hồng (LHU) / chuyên gia tuyển dụng CNTT.
- **Context**: Cung cấp thời gian thực múi giờ Việt Nam (`Asia/Ho_Chi_Minh`), danh sách môn học thật, TKB thật và bảng điểm thật từ PostgreSQL.
- **Task**: Yêu cầu cụ thể (phân loại ảnh/PDF, trích xuất deadline, viết đúng 1 đoạn tóm tắt CV ≤ 85 từ).
- **Constraint (Chống ảo giác)**: Cấm tuyệt đối bịa môn học, giờ học, GPA, chứng chỉ hay kinh nghiệm không có trong dữ liệu; mọi số liệu và phép tính điểm/lịch được khóa chặt ở lớp TypeScript tất định.
- **Output**: Ép kiểu đầu ra bằng `Zod` Schema (kiểm định tự động trước khi lưu DB) và có cơ chế fallback tất định khi dịch vụ AI quá tải.

---

## CHƯƠNG 6. KẾT LUẬN VÀ HƯỚNG PHÁT TRIỂN

### 6.1. Kết quả đạt được
Đồ án đã hoàn thành toàn bộ mục tiêu đề ra và vận hành ổn định trên môi trường Cloud thực tế (`Next.js 15 + Supabase + Cloudflare R2 + Vercel`), giải quyết đồng bộ cả 4 nhu cầu lớn nhất của sinh viên Đại học Lạc Hồng: xếp lịch 0% trùng, quản lý minh chứng ảnh/PDF trực tiếp, tính đúng Phiếu ĐRL 3 Mục & KN-PVCĐ (`+10đ/+20đ`) và xuất CV A4 đẹp có mã QR xác thực.

### 6.2. Hạn chế và hướng phát triển
- **Kết nối chính thức với cổng ME LHU**: Do ME LHU là hệ thống nội bộ chưa mở API/OAuth công khai, sản phẩm hiện sử dụng phương án an toàn không mật khẩu (Copy-Paste 0đ AI & OCR ME App). Kiến trúc đã chuẩn bị sẵn `src/server/integrations/lhu-sync.adapter.ts` để tích hợp SSO/API chính thức nếu được Trung tâm CNTT LHU (IRC) cấp phép.
- **Mở rộng mẫu Public Portfolio & Định dạng Office**: Ở giai đoạn tiếp theo, nhóm sẽ bổ sung thêm các mẫu giao diện Public Portfolio (`/p/[slug]`) theo phản hồi người dùng và hỗ trợ phân tích trực tiếp tài liệu `.docx` / `.pptx`.

---

## TÀI LIỆU THAM KHẢO (CHUẨN IEEE)

[1] Trường Đại học Lạc Hồng, *Quyết định số 226/QĐ-ĐHLH về Quy định hoạt động Kết nối và Phục vụ Cộng đồng của người học và Thông báo số 1742/TB-ĐHLH về điểm quy đổi hoạt động KN-PVCĐ*, Đồng Nai, 2023.
[2] Trường Đại học Lạc Hồng, *Phiếu Đánh giá Kết quả Rèn luyện người học (Thang điểm 100 — 3 Mục)*, Phòng Công tác Sinh viên LHU, 2024.
[3] Bộ Giáo dục và Đào tạo, *Thông tư số 16/2015/TT-BGDĐT ban hành Quy chế đánh giá kết quả rèn luyện của người học được đào tạo trình độ đại học hệ chính quy*, Hà Nội, 2015.
[4] Vercel Inc., *Next.js 15 App Router & Vercel AI SDK Documentation*, 2025. [Trực tuyến]. Địa chỉ: https://nextjs.org/docs và https://sdk.vercel.ai/docs
[5] Supabase Inc., *PostgreSQL Row Level Security & Exclusion Constraints (`btree_gist`) Documentation*, 2025. [Trực tuyến]. Địa chỉ: https://supabase.com/docs
[6] Cloudflare Inc., *Cloudflare R2 S3-Compatible Object Storage Documentation*, 2025. [Trực tuyến]. Địa chỉ: https://developers.cloudflare.com/r2/

---

## PHỤ LỤC A. HỒ SƠ LÀM VIỆC NHÓM VÀ QUẢN LÝ DỰ ÁN (CLO 4)

*(Chi tiết đầy đủ bảng WBS/RACI, kế hoạch 6 tuần, 5 biên bản họp nhóm và bảng đánh giá chéo tỷ lệ đóng góp 25% × 4 thành viên: Nguyễn Thành Lộc `126000081`, Tống Phước Gia Phát `126000969`, Phạm Hoàng Gia Bảo `126001165`, Phan Minh Quân `126002534` được tích hợp đầy đủ trong bản in PDF [BAO_CAO_DO_AN_CUOI_KY.pdf](BAO_CAO_DO_AN_CUOI_KY.pdf) và lưu riêng tại `docs/team/`.)*
