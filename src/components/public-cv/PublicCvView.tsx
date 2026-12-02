"use client";

import { useState } from "react";
import {
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Flame,
  Lock,
  Maximize2,
  Printer,
  QrCode,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { ThemeToggleButton } from "@/components/theme/ThemeToggleButton";
import { ProgressiveBlur } from "@/components/ui/ProgressiveBlur";
import { SegmentedArcGauge } from "@/components/ui/SegmentedArcGauge";
import { BRAND_CONFIG } from "@/config/brand";
import { getPersonaConfig } from "@/config/personas";
import type {
  PublicPortfolioDTO,
  PublicProfileTheme,
} from "@/types/studyflow";

interface PublicCvViewProps {
  portfolio: PublicPortfolioDTO;
  qrSvg: string;
  publicUrl: string;
  visibility: "unlisted" | "public";
  pinProtected: boolean;
}

const THEME_STYLES: Record<
  PublicProfileTheme,
  {
    pageBg: string;
    sheetBg: string;
    heroClass: string;
    heroText: string;
    heroSubtext: string;
    verifiedBadge: string;
    sectionHeading: string;
    cardSurface: string;
    accentNum: string;
    progressBar: string;
    scoreBadge: string;
  }
> = {
  modern: {
    pageBg: "bg-[#f9f9f8] dark:bg-[#09090b]",
    sheetBg:
      "bg-white border-[#e5e5e0] shadow-lg shadow-black/[0.03] dark:bg-[#111114] dark:border-white/[0.08] dark:shadow-black/40",
    heroClass:
      "atmospheric-hero border-b border-white/[0.1] print:bg-zinc-950",
    heroText: "text-white",
    heroSubtext: "text-zinc-300",
    verifiedBadge:
      "border-emerald-500/35 bg-emerald-500/12 text-emerald-200",
    sectionHeading:
      "text-zinc-900 dark:text-zinc-100 border-[#e5e5e0] dark:border-white/[0.08]",
    cardSurface:
      "border-[#e5e5e0] bg-[#f9f9f8]/80 dark:border-white/[0.08] dark:bg-[#18181c]/70",
    accentNum: "text-teal-700 dark:text-teal-300",
    progressBar: "bg-teal-600 dark:bg-teal-400",
    scoreBadge:
      "border-teal-200/80 bg-teal-50 text-teal-800 dark:border-teal-800/60 dark:bg-teal-950/60 dark:text-teal-300",
  },
  academic: {
    pageBg: "bg-[#f6f5f1] dark:bg-[#09090b]",
    sheetBg:
      "bg-white border-stone-300/90 shadow-md dark:bg-[#111114] dark:border-white/[0.08]",
    heroClass:
      "bg-[#faf9f5] border-b-2 border-teal-800 text-zinc-900 dark:bg-[#141418] dark:border-teal-500 dark:text-white",
    heroText: "text-zinc-900 dark:text-white",
    heroSubtext: "text-zinc-600 dark:text-zinc-300",
    verifiedBadge:
      "border-emerald-700/25 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-950/50 dark:text-emerald-300",
    sectionHeading:
      "text-teal-900 dark:text-teal-300 border-stone-200 dark:border-white/[0.08]",
    cardSurface:
      "border-stone-200/90 bg-[#faf9f5]/80 dark:border-white/[0.08] dark:bg-[#18181c]/70",
    accentNum: "text-teal-800 dark:text-teal-300",
    progressBar: "bg-teal-700 dark:bg-teal-400",
    scoreBadge:
      "border-stone-300 bg-stone-100 text-zinc-900 dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-100",
  },
  minimal: {
    pageBg: "bg-[#f9f9f8] dark:bg-[#09090b]",
    sheetBg:
      "bg-white border-[#e5e5e0] shadow-xs dark:bg-[#111114] dark:border-white/[0.08]",
    heroClass:
      "bg-white border-b border-[#e5e5e0] text-zinc-900 dark:bg-[#111114] dark:border-white/[0.08] dark:text-white",
    heroText: "text-zinc-900 dark:text-white",
    heroSubtext: "text-zinc-500 dark:text-zinc-400",
    verifiedBadge:
      "border-zinc-300 bg-zinc-100 text-zinc-800 dark:border-white/15 dark:bg-zinc-800 dark:text-zinc-200",
    sectionHeading:
      "text-zinc-900 dark:text-zinc-100 border-[#e5e5e0] dark:border-white/[0.08]",
    cardSurface:
      "border-[#e5e5e0] bg-[#f9f9f8]/70 dark:border-white/[0.08] dark:bg-[#18181c]/60",
    accentNum: "text-zinc-900 dark:text-zinc-50",
    progressBar: "bg-zinc-900 dark:bg-zinc-200",
    scoreBadge:
      "border-zinc-200 bg-zinc-100 text-zinc-800 dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-200",
  },
};

const PROOF_CATEGORY_LABELS: Record<string, string> = {
  bonus_point: "Điểm cộng / Ghi nhận",
  board_note: "Ghi chú / Bảng giảng",
  homework: "Sản phẩm / Bài tập",
  exam_score: "Kết quả đánh giá",
  resource: "Tài liệu / Minh chứng",
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function PublicCvView({
  portfolio,
  qrSvg,
  publicUrl,
  visibility,
  pinProtected,
}: PublicCvViewProps) {
  const persona = getPersonaConfig(portfolio.persona);
  const style = THEME_STYLES[portfolio.theme] ?? THEME_STYLES.modern;
  const [copied, setCopied] = useState(false);
  const [lightboxProof, setLightboxProof] = useState<
    PublicPortfolioDTO["proofs"][number] | null
  >(null);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in some non-HTTPS contexts
    }
  };

  const handlePrintA4 = () => {
    window.print();
  };

  const updatedDateLabel = new Date(portfolio.updatedAt).toLocaleDateString(
    "vi-VN"
  );

  const gpaRatio =
    portfolio.academicSummary?.cumulativeGpa4 !== null &&
    portfolio.academicSummary?.cumulativeGpa4 !== undefined
      ? Math.min(100, Math.round((portfolio.academicSummary.cumulativeGpa4 / 4) * 100))
      : 0;

  const creditRatio =
    portfolio.academicSummary &&
    portfolio.academicSummary.targetGraduationCredits > 0
      ? Math.min(
          100,
          Math.round(
            (portfolio.academicSummary.earnedCredits /
              portfolio.academicSummary.targetGraduationCredits) *
              100
          )
        )
      : 0;

  return (
    <div
      className={`relative min-h-screen ${style.pageBg} px-3 py-6 text-[var(--foreground)] sm:px-6 print:bg-white print:p-0`}
    >
      {/* Top Viewport Progressive Blur Curtain behind Floating Bar */}
      <ProgressiveBlur
        direction="top"
        maxBlurPx={10}
        tintColor="var(--background)"
        className="fixed inset-x-0 top-0 z-20 h-20"
      />

      {/* Sticky Floating Editorial Action Bar (Hidden in PDF Print) */}
      <div className="sticky top-3 z-30 mx-auto mb-5 flex max-w-5xl flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--card)]/82 px-4 py-2.5 shadow-sm backdrop-blur-md print:hidden">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Verified Proof · {BRAND_CONFIG.appName}
          </span>
          {visibility === "unlisted" && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200/80 bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300">
              <EyeOff className="h-3 w-3" />
              Không liệt kê (noindex)
            </span>
          )}
          {pinProtected && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--muted)] px-2.5 py-0.5 font-semibold text-[var(--foreground)]/80">
              <Lock className="h-3 w-3" />
              Đã mở khóa PIN
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggleButton />
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--muted)]"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copied ? "Đã sao chép" : "Sao chép link"}
          </button>
          <button
            type="button"
            onClick={handlePrintA4}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-teal-800 dark:bg-teal-500 dark:text-zinc-950 dark:hover:bg-teal-400"
          >
            <Printer className="h-3.5 w-3.5" />
            In / Lưu PDF A4
          </button>
        </div>
      </div>

      {/* Main A4-Friendly Editorial + Bento 2.0 Portfolio Sheet */}
      <article
        className={`mx-auto max-w-5xl overflow-hidden rounded-3xl border ${style.sheetBg} print:max-w-none print:rounded-none print:border-0 print:shadow-none`}
      >
        {/* Editorial Hero Header */}
        <header
          className={`px-6 py-8 sm:px-10 sm:py-9 ${style.heroClass} print:px-6 print:py-5`}
        >
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-4 sm:gap-5">
              {portfolio.avatarUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={portfolio.avatarUrl}
                  alt={portfolio.displayName}
                  className="h-18 w-18 shrink-0 rounded-2xl border border-current/20 object-cover shadow-sm"
                />
              ) : (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-current/15 bg-teal-700 text-xl font-extrabold tracking-tight text-white shadow-xs">
                  {getInitials(portfolio.displayName)}
                </div>
              )}

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {/* Refined Hairline Verified Proof Badge (Zero Neon) */}
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${style.verifiedBadge}`}
                  >
                    <ShieldCheck className="h-3 w-3" />
                    Verified Proof · {persona.shortName}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 font-mono text-[11px] tabular-nums ${style.heroSubtext} print:hidden`}
                  >
                    <Eye className="h-3 w-3" />
                    {portfolio.viewCount} lượt xem
                  </span>
                </div>

                <h1
                  className={`mt-2.5 text-2xl font-extrabold tracking-tight sm:text-3xl ${style.heroText}`}
                >
                  {portfolio.displayName}
                </h1>

                {portfolio.headline && (
                  <p
                    className={`mt-1 text-sm font-medium sm:text-base ${style.heroSubtext}`}
                  >
                    {portfolio.headline}
                  </p>
                )}

                {portfolio.bio && (
                  <p
                    className={`mt-3 max-w-2xl text-xs leading-relaxed sm:text-sm ${style.heroSubtext}`}
                  >
                    {portfolio.bio}
                  </p>
                )}

                {portfolio.publicLinks.length > 0 && (
                  <div className="mt-3.5 flex flex-wrap gap-2">
                    {portfolio.publicLinks.map((link) => (
                      <a
                        key={`${link.label}-${link.url}`}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="inline-flex items-center gap-1 rounded-lg border border-current/20 bg-current/[0.06] px-2.5 py-1 text-xs font-semibold transition hover:bg-current/[0.12]"
                      >
                        <ExternalLink className="h-3 w-3" />
                        {link.label}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Embedded Vector QR Verification Bento Card */}
            <div className="flex shrink-0 items-center gap-3 self-start rounded-2xl border border-zinc-200/90 bg-white p-3 text-zinc-900 shadow-xs sm:flex-col sm:text-center">
              <div
                className="h-20 w-20 shrink-0 [&>svg]:h-full [&>svg]:w-full"
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
              <div className="max-w-[132px] text-[10px] leading-tight">
                <p className="flex items-center gap-1 font-bold text-zinc-900 sm:justify-center">
                  <QrCode className="h-3 w-3 text-teal-700" />
                  Xác thực trực tuyến
                </p>
                <p className="mt-0.5 break-all font-mono text-[9px] text-zinc-500">
                  /p/{portfolio.slug}
                </p>
              </div>
            </div>
          </div>
        </header>

        {/* Body Sections */}
        <div className="space-y-8 p-6 sm:p-10 print:space-y-5 print:p-6">
          {/* 1. Bento Grid 2.0 KPI Showcase (Asymmetric Editorial Hierarchy) */}
          {(portfolio.academicSummary || portfolio.studyStats) && (
            <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-6 lg:grid-cols-12">
              {portfolio.academicSummary && (
                <>
                  {/* Hero Bento Tile: GPA 4.0 with Segmented Arc Gauge */}
                  <div
                    className={`bento-tile flex flex-col justify-between rounded-2xl p-5 sm:col-span-6 lg:col-span-5 ${style.cardSurface}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                        GPA Tích lũy (Hệ 4.0)
                      </p>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${style.scoreBadge}`}
                      >
                        {portfolio.academicSummary.standing}
                      </span>
                    </div>

                    <div className="my-2">
                      <SegmentedArcGauge
                        percent={gpaRatio}
                        valueLabel={
                          portfolio.academicSummary.cumulativeGpa4 !== null
                            ? portfolio.academicSummary.cumulativeGpa4.toFixed(2)
                            : "—"
                        }
                        sublabel="/ 4.00 GPA tích lũy"
                        tone={portfolio.theme === "minimal" ? "zinc" : "teal"}
                        className="w-full max-w-[200px]"
                      />
                    </div>

                    <p className="text-center text-[11px] text-zinc-500 dark:text-zinc-400">
                      Tính toán tự động từ bảng điểm đã xác thực
                    </p>
                  </div>

                  {/* Secondary Bento Tile: Credits */}
                  <div
                    className={`bento-tile flex flex-col justify-between rounded-2xl p-5 sm:col-span-3 lg:col-span-3 ${style.cardSurface}`}
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Tín chỉ Tích lũy
                    </p>
                    <div className="mt-3">
                      <p className="font-mono text-3xl font-extrabold tracking-tight tabular-nums text-zinc-900 dark:text-white">
                        {portfolio.academicSummary.earnedCredits}
                        <span className="text-xs font-semibold text-zinc-400">
                          /{portfolio.academicSummary.targetGraduationCredits} TC
                        </span>
                      </p>
                      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200/80 dark:bg-white/10">
                        <div
                          className="h-full rounded-full bg-zinc-800 dark:bg-zinc-200"
                          style={{ width: `${creditRatio}%` }}
                        />
                      </div>
                      <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                        {portfolio.academicSummary.inProgressCredits > 0
                          ? `+${portfolio.academicSummary.inProgressCredits} TC đang học`
                          : "Dữ liệu đồng bộ trực tiếp"}
                      </p>
                    </div>
                  </div>

                  {/* Secondary Bento Tile: ĐRL & PVCĐ */}
                  <div
                    className={`bento-tile flex flex-col justify-between rounded-2xl p-5 sm:col-span-3 lg:col-span-4 ${style.cardSurface}`}
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      ĐRL & PVCĐ
                    </p>
                    <div className="mt-3">
                      <p className="font-mono text-3xl font-extrabold tracking-tight tabular-nums text-emerald-700 dark:text-emerald-400">
                        {portfolio.academicSummary.drlScore}
                        <span className="text-xs font-semibold text-zinc-400">
                          /100
                        </span>
                      </p>
                      <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-300">
                        Xếp loại{" "}
                        <strong>{portfolio.academicSummary.drlRank}</strong> ·
                        PVCĐ{" "}
                        <strong className="font-mono tabular-nums">
                          {portfolio.academicSummary.pvcdCurrent}/
                          {portfolio.academicSummary.pvcdTarget}
                        </strong>
                      </p>
                    </div>
                  </div>
                </>
              )}

              {/* Proof-of-Work Focus Bento Banner */}
              {portfolio.studyStats && (
                <div
                  className={`bento-tile flex flex-col justify-between gap-4 rounded-2xl p-5 sm:col-span-6 lg:col-span-12 ${style.cardSurface}`}
                >
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div>
                      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                        <Flame className="h-3.5 w-3.5 text-orange-500" />
                        Nhịp Tập trung Thực tế (Proof of Work)
                      </p>
                      <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                        Ghi nhận từ các phiên hoàn thành thực tế trên hệ thống lịch 0% trùng
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-6">
                      <div>
                        <p className="font-mono text-2xl font-extrabold tabular-nums text-zinc-900 dark:text-white">
                          {portfolio.studyStats.totalFocusHours}
                          <span className="ml-1 text-xs font-semibold text-zinc-400">
                            giờ
                          </span>
                        </p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Tổng giờ tập trung
                        </p>
                      </div>
                      <div className="h-8 w-px bg-zinc-200 dark:bg-white/10" />
                      <div>
                        <p className="font-mono text-2xl font-extrabold tabular-nums text-zinc-900 dark:text-white">
                          {portfolio.studyStats.completedSessions}
                        </p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Phiên hoàn tất
                        </p>
                      </div>
                      <div className="h-8 w-px bg-zinc-200 dark:bg-white/10" />
                      <div>
                        <p className="font-mono text-2xl font-extrabold tabular-nums text-zinc-900 dark:text-white">
                          {portfolio.studyStats.activeDaysLast30d}
                          <span className="text-xs font-semibold text-zinc-400">
                            /30
                          </span>
                        </p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Ngày duy trì nhịp
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* 30-Day Cadence Micro-Visualization Strip */}
                  <div className="space-y-1.5 border-t border-[var(--border)]/70 pt-3">
                    <div className="flex items-center justify-between text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                      <span>Mật độ duy trì 30 ngày gần nhất</span>
                      <span className="font-mono tabular-nums">
                        {Math.min(
                          100,
                          Math.round(
                            (portfolio.studyStats.activeDaysLast30d / 30) * 100
                          )
                        )}
                        % nhịp đều
                      </span>
                    </div>
                    <div
                      className="grid gap-1"
                      style={{ gridTemplateColumns: "repeat(30, minmax(0, 1fr))" }}
                      aria-hidden="true"
                    >
                      {Array.from({ length: 30 }).map((_, slotIdx) => {
                        const active =
                          slotIdx < portfolio.studyStats!.activeDaysLast30d;
                        return (
                          <span
                            key={slotIdx}
                            className={`h-2 rounded-[3px] transition-colors ${
                              active
                                ? style.progressBar
                                : "bg-zinc-200/80 dark:bg-white/10"
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* 2. Opt-in Public Subjects / Courses / Projects */}
          {portfolio.showcaseConfig.showSubjects &&
            portfolio.subjects.length > 0 && (
              <section className="space-y-3.5">
                <h2
                  className={`flex items-center gap-2 border-b pb-2.5 text-xs font-extrabold uppercase tracking-wider ${style.sectionHeading}`}
                >
                  <BookOpen className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span>{persona.subjects.sectionTitle}</span>
                  <span className="font-mono text-[11px] font-semibold text-zinc-400">
                    ({portfolio.subjects.length})
                  </span>
                </h2>

                <div className="grid gap-3 sm:grid-cols-2">
                  {portfolio.subjects.map((subj, idx) => (
                    <div
                      key={`${subj.name}-${subj.semester}-${idx}`}
                      className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 ${style.cardSurface}`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-zinc-900 dark:text-white">
                          {subj.name}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                          {subj.code ? `${subj.code} · ` : ""}
                          {subj.semester}
                          {subj.credits ? ` · ${subj.credits} TC` : ""}
                          {subj.bonusCount > 0
                            ? ` · +${subj.bonusCount} điểm cộng`
                            : ""}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        {subj.finalScore10 !== null ? (
                          <span
                            className={`inline-block rounded-lg border px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums ${style.scoreBadge}`}
                          >
                            {subj.finalScore10.toFixed(1)}
                            {subj.letterGrade ? ` (${subj.letterGrade})` : ""}
                          </span>
                        ) : (
                          <span className="inline-block rounded-lg border border-zinc-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-zinc-600 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-300">
                            {subj.status === "completed"
                              ? "Hoàn thành"
                              : "Đang thực hiện"}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

          {/* 3. Opt-in Public Milestones / Certifications / OKRs */}
          {portfolio.showcaseConfig.showMilestones &&
            portfolio.milestones.length > 0 && (
              <section className="space-y-3.5">
                <h2
                  className={`flex items-center gap-2 border-b pb-2.5 text-xs font-extrabold uppercase tracking-wider ${style.sectionHeading}`}
                >
                  <Award className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span>{persona.roadmap.milestonesHeading}</span>
                  <span className="font-mono text-[11px] font-semibold text-zinc-400">
                    ({portfolio.milestones.length})
                  </span>
                </h2>

                <div className="grid gap-3 sm:grid-cols-2">
                  {portfolio.milestones.map((m) => (
                    <div
                      key={m.key}
                      className={`rounded-2xl border p-4 ${style.cardSurface}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-bold text-zinc-900 dark:text-white">
                          {m.title}
                        </p>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                            m.status === "completed"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/60 dark:text-emerald-300"
                              : style.scoreBadge
                          }`}
                        >
                          {m.status === "completed" ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <Clock className="h-3 w-3" />
                          )}
                          {m.status === "completed"
                            ? "Hoàn thành"
                            : `${m.progressPercent}%`}
                        </span>
                      </div>
                      <div className="mt-2.5 flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                        <span className="font-mono font-semibold tabular-nums text-zinc-700 dark:text-zinc-300">
                          {m.currentValue}/{m.targetValue} {m.unit}
                        </span>
                        <span>Mục tiêu Năm {m.targetYear}</span>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200/80 dark:bg-white/10">
                        <div
                          className={`h-full rounded-full ${
                            m.status === "completed"
                              ? "bg-emerald-600 dark:bg-emerald-400"
                              : style.progressBar
                          }`}
                          style={{ width: `${m.progressPercent}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

          {/* 4. Opt-in Verified Proof Media Gallery (Bento Masonry Cards) */}
          {portfolio.showcaseConfig.showProofImages &&
            portfolio.proofs.length > 0 && (
              <section className="space-y-3.5">
                <h2
                  className={`flex items-center gap-2 border-b pb-2.5 text-xs font-extrabold uppercase tracking-wider ${style.sectionHeading}`}
                >
                  <Sparkles className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span>Kho Minh chứng Xác thực — Verified Proof</span>
                  <span className="font-mono text-[11px] font-semibold text-zinc-400">
                    ({portfolio.proofs.length})
                  </span>
                </h2>

                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {portfolio.proofs.map((proof, idx) => {
                    const isFeatured = idx === 0 && portfolio.proofs.length >= 4;
                    const isImageProof = proof.contentType === "image/webp";

                    return (
                      <div
                        key={proof.proofToken}
                        className={`bento-tile group overflow-hidden rounded-2xl transition hover:border-teal-500/50 ${style.cardSurface} ${
                          isFeatured ? "sm:col-span-2 lg:col-span-2" : ""
                        }`}
                      >
                        {isImageProof ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setLightboxProof(proof)}
                              className={`relative block w-full overflow-hidden bg-zinc-900 text-left ${
                                isFeatured ? "h-64 sm:h-72" : "h-64"
                              } print:h-44`}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={proof.imageUrl}
                                alt={proof.title}
                                loading="lazy"
                                className="h-full w-full object-cover transition duration-500 ease-out group-hover:scale-[1.04]"
                              />

                              {/* Top badges */}
                              <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2 print:hidden">
                                <span className="inline-flex items-center rounded-full border border-white/20 bg-zinc-950/60 px-2.5 py-0.5 text-[10px] font-semibold text-zinc-100 backdrop-blur-md">
                                  {PROOF_CATEGORY_LABELS[proof.category] ??
                                    proof.category}
                                </span>
                                <div className="flex items-center gap-1.5">
                                  {proof.scoreValue && (
                                    <span className="rounded-full border border-emerald-400/35 bg-zinc-950/75 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300 backdrop-blur-md">
                                      {proof.scoreValue}
                                    </span>
                                  )}
                                  <span className="flex h-6 w-6 items-center justify-center rounded-full border border-white/20 bg-zinc-950/60 text-white opacity-0 backdrop-blur-md transition group-hover:opacity-100">
                                    <Maximize2 className="h-3 w-3" />
                                  </span>
                                </div>
                              </div>

                              {/* Signature Progressive Blur Bottom Caption Band */}
                              <ProgressiveBlur
                                direction="bottom"
                                maxBlurPx={14}
                                tintColor="rgba(9, 9, 11, 0.82)"
                                className="absolute inset-x-0 bottom-0 h-36"
                              />
                              <div className="absolute inset-x-0 bottom-0 z-10 p-3.5 text-white print:hidden">
                                <p className="line-clamp-2 text-xs font-bold leading-snug text-white drop-shadow-xs">
                                  {proof.title}
                                </p>
                                <p className="mt-1 font-mono text-[10px] text-zinc-200/90">
                                  {proof.subjectName} · {proof.capturedDate}
                                </p>
                                {proof.tags.length > 0 && (
                                  <div className="mt-2 flex flex-wrap items-center gap-1">
                                    {proof.tags.slice(0, 2).map((tag) => (
                                      <span
                                        key={tag}
                                        className="rounded-md border border-white/20 bg-white/12 px-1.5 py-0.5 text-[10px] font-medium text-white/95 backdrop-blur-xs"
                                      >
                                        #{tag}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </button>

                            {/* Print-only crisp caption for A4 PDF export */}
                            <div className="hidden p-3.5 print:block">
                              <p className="line-clamp-2 text-xs font-bold text-zinc-900">
                                {proof.title}
                              </p>
                              <p className="mt-1 font-mono text-[11px] text-zinc-600">
                                {proof.subjectName} · {proof.capturedDate}
                                {proof.scoreValue ? ` · ${proof.scoreValue}` : ""}
                              </p>
                            </div>
                          </>
                        ) : (
                          <>
                            <a
                              href={proof.imageUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex h-40 w-full flex-col items-center justify-center gap-2 bg-zinc-100/70 text-zinc-600 transition hover:bg-zinc-100 dark:bg-zinc-900 dark:text-zinc-300"
                            >
                              <FileText className="h-8 w-8 text-teal-700 dark:text-teal-400" />
                              <span className="text-xs font-semibold">
                                Xem tài liệu PDF minh chứng
                              </span>
                            </a>

                            <div className="p-3.5">
                              <p className="line-clamp-2 text-xs font-bold text-zinc-900 dark:text-white">
                                {proof.title}
                              </p>
                              <p className="mt-1 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                                {proof.subjectName} · {proof.capturedDate}
                              </p>
                              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                <span className="rounded-md border border-zinc-200/80 bg-white px-2 py-0.5 text-[10px] font-semibold text-zinc-700 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-300">
                                  {PROOF_CATEGORY_LABELS[proof.category] ??
                                    proof.category}
                                </span>
                                {proof.tags.slice(0, 2).map((tag) => (
                                  <span
                                    key={tag}
                                    className={`rounded-md border px-2 py-0.5 text-[10px] font-medium ${style.scoreBadge}`}
                                  >
                                    #{tag}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

          {/* Empty state when owner published profile before toggling any public items */}
          {!portfolio.academicSummary &&
            !portfolio.studyStats &&
            portfolio.subjects.length === 0 &&
            portfolio.milestones.length === 0 &&
            portfolio.proofs.length === 0 && (
              <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--background)] p-8 text-center text-xs text-[var(--muted-foreground)]">
                Hồ sơ đã được xuất bản nhưng chủ sở hữu chưa bật công khai chi tiết môn học hoặc minh chứng nào.
              </div>
            )}

          {/* Verified Footer */}
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-5 text-[11px] text-zinc-500 dark:text-zinc-400">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>
                Hồ sơ Verified Proof tổng hợp trực tiếp từ dữ liệu thực tế trên{" "}
                <strong className="text-zinc-800 dark:text-zinc-200">
                  {BRAND_CONFIG.appName}
                </strong>{" "}
                · Cập nhật {updatedDateLabel}
              </span>
            </div>
            <span className="font-mono text-[10px] text-zinc-400">
              {publicUrl}
            </span>
          </footer>
        </div>
      </article>

      {/* Proof Image Lightbox */}
      {lightboxProof && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/85 p-4 backdrop-blur-sm print:hidden"
          onClick={() => setLightboxProof(null)}
        >
          <div
            className="relative max-h-[90vh] w-full max-w-3xl overflow-hidden rounded-2xl border border-white/15 bg-zinc-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 text-white">
              <div className="min-w-0 pr-2">
                <p className="truncate text-sm font-bold">
                  {lightboxProof.title}
                </p>
                <p className="font-mono text-[11px] text-zinc-400">
                  {lightboxProof.subjectName} · {lightboxProof.capturedDate}
                  {lightboxProof.scoreValue
                    ? ` · ${lightboxProof.scoreValue}`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxProof(null)}
                aria-label="Đóng ảnh minh chứng"
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex max-h-[75vh] items-center justify-center bg-black p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lightboxProof.imageUrl}
                alt={lightboxProof.title}
                className="max-h-[70vh] w-auto rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
