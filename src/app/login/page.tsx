import {
  CalendarCheck2,
  Camera,
  CheckCircle2,
  Clock,
  Focus,
  QrCode,
  ShieldCheck,
  Sparkles,
  Users,
  Zap,
} from "lucide-react";
import { LoginCard } from "@/components/auth/LoginCard";
import { ThemeToggleButton } from "@/components/theme/ThemeToggleButton";
import { ProgressiveBlur } from "@/components/ui/ProgressiveBlur";
import { BRAND_CONFIG } from "@/config/brand";
import { sanitizeRedirectPath } from "@/server/auth/workspace-context";

const BENTO_PILLARS = [
  {
    icon: Zap,
    title: "Xếp lịch 0% trùng",
    desc: "Thuật toán xác định tự khớp từng khung giờ trống theo ưu tiên.",
  },
  {
    icon: Camera,
    title: "Quét ảnh TKB & OCR",
    desc: "Chụp ảnh thời khóa biểu hoặc tài liệu — AI phân loại tức thì.",
  },
  {
    icon: Focus,
    title: "Tập trung & Cứu hộ",
    desc: "Focus 25p, cảnh báo quá tải và dời lịch thông minh 1 chạm.",
  },
] as const;

const PREVIEW_BLOCKS = [
  {
    time: "08:30 – 10:00",
    title: "Cấu trúc Dữ liệu & Giải thuật",
    tag: "Cố định",
    tone: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
    bar: "bg-zinc-400 dark:bg-zinc-500",
  },
  {
    time: "14:00 – 15:30",
    title: "Ôn tập Đồ án: Module Scheduler",
    tag: "AI tự xếp",
    tone: "bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300",
    bar: "bg-teal-600 dark:bg-teal-400",
  },
  {
    time: "19:30 – 21:00",
    title: "Deep Work: Báo cáo & Minh chứng",
    tag: "Focus 25p",
    tone: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
    bar: "bg-emerald-600 dark:bg-emerald-400",
  },
] as const;

const PERSONA_PILLS = [
  { label: "Sinh viên", dot: "bg-teal-500" },
  { label: "Giảng viên", dot: "bg-emerald-500" },
  { label: "Người đi làm", dot: "bg-zinc-600 dark:bg-zinc-300" },
  { label: "Nhóm / Team", dot: "bg-sky-500" },
] as const;

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const params = await searchParams;
  const safeNext = sanitizeRedirectPath(params.next);

  return (
    <main className="grid min-h-screen grid-cols-1 bg-[var(--background)] text-[var(--foreground)] lg:grid-cols-2">
      {/* Left Column: Minimalist Calm Auth Column */}
      <section className="flex flex-col justify-between px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--primary-foreground)] shadow-xs"
              style={{ backgroundColor: "var(--primary)" }}
            >
              <Sparkles className="h-4 w-4" />
            </div>
            <span className="text-sm font-extrabold tracking-tight text-[var(--foreground)]">
              {BRAND_CONFIG.appName}
            </span>
          </div>
          <ThemeToggleButton showLabel />
        </div>

        <div className="mx-auto my-10 flex w-full max-w-md flex-col items-center">
          <LoginCard initialError={params.error} nextPath={safeNext} />
        </div>

        <p className="text-center text-[11px] text-[var(--muted-foreground)] lg:text-left">
          {BRAND_CONFIG.appName} · Trợ lý AI điều phối lịch trình thông minh 0% trùng
        </p>
      </section>

      {/* Right Column (Desktop only): Tactile Bento Grid 2.0 Showcase */}
      <aside className="bg-editorial-dots bento-showcase-mesh relative hidden flex-col justify-between overflow-hidden border-l border-[var(--border)] bg-[var(--muted)]/45 p-10 lg:flex xl:p-14">
        <div className="max-w-xl">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--card)]/90 px-3 py-1 text-[11px] font-semibold text-[var(--muted-foreground)] backdrop-blur-xs">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            Hybrid AI + Deterministic Core · 0% trùng lịch
          </span>

          <h2 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight text-[var(--foreground)] xl:text-[2.15rem]">
            Nói điều bạn cần làm.
            <br />
            <span className="text-[var(--accent-text)]">
              Lịch tự khớp, không bao giờ trùng.
            </span>
          </h2>
        </div>

        {/* Modular Bento Grid Showcase */}
        <div className="my-6 grid w-full max-w-xl grid-cols-12 gap-3">
          {/* Top Row: 3 Hairline Bento Capability Tiles */}
          {BENTO_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.title}
                className="bento-tile col-span-4 rounded-2xl p-3.5"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--accent-text)]">
                  <Icon className="h-4 w-4" />
                </div>
                <p className="mt-2.5 text-xs font-bold text-[var(--foreground)]">
                  {pillar.title}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted-foreground)]">
                  {pillar.desc}
                </p>
              </div>
            );
          })}

          {/* Main Left Bento Tile: Live Time-Block Preview with Progressive Blur */}
          <div className="bento-tile relative col-span-7 overflow-hidden rounded-2xl p-4">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
              <div className="flex items-center gap-1.5">
                <CalendarCheck2 className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                <span className="text-xs font-bold text-[var(--foreground)]">
                  Lịch trình hôm nay
                </span>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/60 dark:text-emerald-300">
                <CheckCircle2 className="h-2.5 w-2.5" />
                0% trùng
              </span>
            </div>

            <div className="relative mt-3 space-y-2 pb-4">
              {PREVIEW_BLOCKS.map((item) => (
                <div
                  key={item.time}
                  className="flex items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2"
                >
                  <span
                    className={`h-7 w-1 shrink-0 rounded-full ${item.bar}`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold tabular-nums text-[var(--muted-foreground)]">
                        <Clock className="h-2.5 w-2.5" />
                        {item.time}
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[9px] font-semibold ${item.tone}`}
                      >
                        {item.tag}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] font-bold text-[var(--foreground)]">
                      {item.title}
                    </p>
                  </div>
                </div>
              ))}
              <ProgressiveBlur
                direction="bottom"
                maxBlurPx={6}
                tintColor="var(--card)"
                className="absolute inset-x-0 bottom-0 h-8"
              />
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-[11px] leading-snug text-[var(--accent-text)]">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span>
                “Tối T5 bận họp → tự dời 2 phiên sang sáng T6.”
              </span>
            </div>
          </div>

          {/* Right Stacked Bento Tiles: 4 Personas + Verified CV QR */}
          <div className="col-span-5 flex flex-col gap-3">
            <div className="bento-tile flex-1 rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--foreground)]">
                  <Users className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  4 Vai trò Thích ứng
                </span>
                <span className="font-mono text-[10px] text-[var(--muted-foreground)]">
                  Multi-WS
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-1.5">
                {PERSONA_PILLS.map((p) => (
                  <div
                    key={p.label}
                    className="flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-[10px] font-semibold text-[var(--foreground)]"
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${p.dot}`} />
                    <span className="truncate">{p.label}</span>
                  </div>
                ))}
              </div>
              <p className="mt-2.5 text-[10px] leading-relaxed text-[var(--muted-foreground)]">
                Tự đổi màu nhấn, thuật ngữ và KPI theo không gian làm việc.
              </p>
            </div>

            <div className="bento-tile rounded-2xl p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--foreground)]">
                    <QrCode className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                    Public CV Verified
                  </p>
                  <p className="mt-1 font-mono text-[10px] text-[var(--muted-foreground)]">
                    /p/ten-cua-ban · PDF A4
                  </p>
                </div>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]">
                  <ShieldCheck className="h-5 w-5" />
                </div>
              </div>
              <div className="mt-2.5 flex items-center gap-1.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Minh chứng thực tế · Bảo vệ mã PIN
              </div>
            </div>
          </div>
        </div>

        {/* Quiet Trust Footer */}
        <div className="flex max-w-xl items-center justify-between border-t border-[var(--border)] pt-4 text-[11px] text-[var(--muted-foreground)]">
          <span>Supabase Cloud · Cloudflare R2 · Gemini 3.x</span>
          <span className="font-mono tabular-nums">PWA · 24h</span>
        </div>
      </aside>
    </main>
  );
}
