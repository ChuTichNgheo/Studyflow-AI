import {
  CalendarCheck2,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { LoginCard } from "@/components/auth/LoginCard";
import { ThemeToggleButton } from "@/components/theme/ThemeToggleButton";
import { BRAND_CONFIG } from "@/config/brand";
import { sanitizeRedirectPath } from "@/server/auth/workspace-context";

const PREVIEW_BLOCKS = [
  {
    time: "08:30 – 10:00",
    title: "Cấu trúc Dữ liệu & Giải thuật",
    tag: "Lịch cố định",
    tone: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
    bar: "bg-zinc-400 dark:bg-zinc-500",
  },
  {
    time: "14:00 – 15:30",
    title: "Ôn tập Đồ án: Module Scheduler",
    tag: "AI tự xếp · 0% trùng",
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

      {/* Right Column (Desktop only): Clean Editorial Schedule Preview (No Bento Clutter) */}
      <aside className="bg-editorial-dots relative hidden flex-col justify-between border-l border-[var(--border)] bg-[var(--muted)]/45 p-12 lg:flex xl:p-16">
        <div className="max-w-lg">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1 text-[11px] font-semibold text-[var(--muted-foreground)]">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            Xếp lịch 0% trùng · Thích ứng theo vai trò
          </span>

          <h2 className="mt-5 text-3xl font-extrabold leading-tight tracking-tight text-[var(--foreground)] xl:text-4xl">
            Nói điều bạn cần làm.
            <br />
            <span className="text-[var(--accent-text)]">
              Lịch tự khớp, không bao giờ trùng.
            </span>
          </h2>

          <p className="mt-3 text-sm leading-relaxed text-[var(--muted-foreground)]">
            AI hiểu ngôn ngữ tự nhiên, quét ảnh thời khóa biểu và rã mục tiêu lớn — còn thuật toán xác định tính từng khung giờ trống, GPA và hồ sơ minh chứng xác thực.
          </p>
        </div>

        {/* Single Focused Product Preview Card */}
        <div className="my-8 w-full max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-lg shadow-black/[0.03] dark:shadow-black/30">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <div className="flex items-center gap-2">
              <CalendarCheck2 className="h-4 w-4 text-[var(--accent-text)]" />
              <span className="text-xs font-bold text-[var(--foreground)]">
                Lịch trình hôm nay
              </span>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/60 dark:text-emerald-300">
              <CheckCircle2 className="h-3 w-3" />
              0% trùng lịch
            </span>
          </div>

          <div className="mt-3.5 space-y-2.5">
            {PREVIEW_BLOCKS.map((item) => (
              <div
                key={item.time}
                className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5"
              >
                <span className={`h-8 w-1 shrink-0 rounded-full ${item.bar}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums text-[var(--muted-foreground)]">
                      <Clock className="h-3 w-3" />
                      {item.time}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${item.tone}`}
                    >
                      {item.tag}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs font-bold text-[var(--foreground)]">
                    {item.title}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 flex items-center gap-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs text-[var(--accent-text)]">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>
              “Tối thứ 5 bận họp CLB → đã tự dời 2 phiên tự học sang sáng thứ 6.”
            </span>
          </div>
        </div>

        {/* Quiet Trust Row */}
        <div className="grid max-w-lg grid-cols-3 gap-4 border-t border-[var(--border)] pt-5 text-xs">
          <div>
            <p className="font-mono text-sm font-bold tabular-nums text-[var(--foreground)]">
              0%
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
              Trùng khung giờ
            </p>
          </div>
          <div>
            <p className="font-mono text-sm font-bold tabular-nums text-[var(--foreground)]">
              4 Vai trò
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
              Sinh viên · Pro · Team
            </p>
          </div>
          <div>
            <p className="font-mono text-sm font-bold tabular-nums text-[var(--foreground)]">
              CV &amp; Mã QR
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
              Hồ sơ minh chứng trực tuyến
            </p>
          </div>
        </div>
      </aside>
    </main>
  );
}
