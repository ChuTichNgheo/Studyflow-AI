"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  Check,
  Copy,
  Download,
  FileText,
  Loader2,
  Printer,
  QrCode,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { buildPublicCvUrl, generateQrSvg } from "@/lib/cv/qr";
import { apiFetch } from "@/lib/http/api-client";
import type { PublicProfileOwnerDTO } from "@/types/studyflow";

interface PortfolioModalProps {
  open: boolean;
  onClose: () => void;
  onNotifyToast: (msg: string) => void;
  onOpenPublicCvStudio?: () => void;
}

interface PrintQrPayload {
  svg: string;
  url: string;
  slug: string;
  pinEnabled: boolean;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function markdownToSimplePrintHtml(
  md: string,
  qrPayload?: PrintQrPayload | null
): string {
  const lines = md.split(/\r?\n/);
  const htmlParts: string[] = [];
  let inList = false;

  const formatInline = (s: string) =>
    escapeHtml(s)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>");

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (inList) {
        htmlParts.push("</ul>");
        inList = false;
      }
      continue;
    }
    if (trimmed.startsWith("# ")) {
      if (inList) {
        htmlParts.push("</ul>");
        inList = false;
      }
      htmlParts.push(`<h1>${formatInline(trimmed.slice(2))}</h1>`);
    } else if (trimmed.startsWith("## ")) {
      if (inList) {
        htmlParts.push("</ul>");
        inList = false;
      }
      htmlParts.push(`<h2>${formatInline(trimmed.slice(3))}</h2>`);
    } else if (trimmed.startsWith("### ")) {
      if (inList) {
        htmlParts.push("</ul>");
        inList = false;
      }
      htmlParts.push(`<h3>${formatInline(trimmed.slice(4))}</h3>`);
    } else if (trimmed.startsWith("- ")) {
      if (!inList) {
        htmlParts.push("<ul>");
        inList = true;
      }
      htmlParts.push(`<li>${formatInline(trimmed.slice(2))}</li>`);
    } else {
      if (inList) {
        htmlParts.push("</ul>");
        inList = false;
      }
      htmlParts.push(`<p>${formatInline(trimmed)}</p>`);
    }
  }
  if (inList) htmlParts.push("</ul>");

  const qrBlockHtml = qrPayload
    ? `<aside class="qr-card">
        <div class="qr-svg">${qrPayload.svg}</div>
        <div class="qr-meta">
          <div class="qr-title">VERIFIED PROOF · QUÉT MÃ QR</div>
          <div class="qr-sub">Xem bảng điểm, minh chứng ảnh gốc &amp; cập nhật trực tuyến:</div>
          <div class="qr-url">${escapeHtml(qrPayload.url)}</div>
          ${
            qrPayload.pinEnabled
              ? `<div class="qr-pin">Lưu ý: Hồ sơ được bảo vệ bằng mã PIN</div>`
              : ""
          }
        </div>
      </aside>`
    : "";

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>CV & Portfolio Verified Proof — WorkAgent</title>
  <style>
    @page { size: A4; margin: 12mm; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; max-width: 780px; margin: 24px auto; padding: 0 20px; line-height: 1.55; font-size: 13px; }
    h1 { font-size: 23px; margin: 0 0 6px; color: #1e3a8a; letter-spacing: 0.4px; }
    h2 { font-size: 13.5px; text-transform: uppercase; letter-spacing: 0.6px; color: #1d4ed8; border-bottom: 1.5px solid #cbd5e1; padding-bottom: 4px; margin-top: 18px; }
    h3 { font-size: 13px; color: #334155; margin: 10px 0 4px; }
    p { margin: 4px 0 8px; }
    ul { margin: 4px 0 10px 18px; padding: 0; }
    li { margin-bottom: 4px; }
    .qr-card { margin-top: 22px; padding: 12px 14px; border: 1.5px solid #cbd5e1; border-radius: 12px; background: #f8fafc; display: flex; align-items: center; gap: 14px; page-break-inside: avoid; }
    .qr-svg { width: 84px; height: 84px; flex-shrink: 0; background: #fff; padding: 4px; border-radius: 8px; border: 1px solid #e2e8f0; }
    .qr-svg svg { width: 100%; height: 100%; display: block; }
    .qr-title { font-size: 11px; font-weight: 800; color: #047857; letter-spacing: 0.5px; }
    .qr-sub { font-size: 11.5px; color: #475569; margin-top: 2px; }
    .qr-url { font-family: Consolas, monospace; font-size: 11px; color: #1d4ed8; margin-top: 4px; word-break: break-all; }
    .qr-pin { font-size: 10.5px; color: #6366f1; font-weight: 600; margin-top: 3px; }
    @media print { body { margin: 0; padding: 0; max-width: none; } }
  </style>
</head>
<body>${htmlParts.join("\n")}${qrBlockHtml}</body>
</html>`;
}

export function PortfolioModal({
  open,
  onClose,
  onNotifyToast,
  onOpenPublicCvStudio,
}: PortfolioModalProps) {
  const [studentName, setStudentName] = useState("");
  const [majorName, setMajorName] = useState("Công nghệ Thông tin");
  const [targetRole, setTargetRole] = useState(
    "Thực tập sinh Full-stack / AI Software Engineer"
  );
  const [loading, setLoading] = useState(false);
  const [markdown, setMarkdown] = useState<string | null>(null);
  const [usedModelId, setUsedModelId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publicProfile, setPublicProfile] =
    useState<PublicProfileOwnerDTO | null>(null);
  const [qrPayload, setQrPayload] = useState<PrintQrPayload | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    apiFetch<{ profile: PublicProfileOwnerDTO }>("/api/public-profile")
      .then(async (res) => {
        if (!active) return;
        const p = res.profile;
        setPublicProfile(p);
        if (p.exists && p.visibility !== "private") {
          const url = buildPublicCvUrl(
            p.slug,
            typeof window !== "undefined" ? window.location.origin : undefined
          );
          const svg = await generateQrSvg(url);
          if (active) {
            setQrPayload({
              svg,
              url,
              slug: p.slug,
              pinEnabled: p.pinEnabled,
            });
          }
        } else {
          setQrPayload(null);
        }
      })
      .catch(() => {
        if (active) {
          setPublicProfile(null);
          setQrPayload(null);
        }
      });
    return () => {
      active = false;
    };
  }, [open]);

  useEscapeKey(open, onClose);

  if (!open) return null;

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const json = await apiFetch<{
        markdown: string;
        usedModelId?: string | null;
      }>("/api/graduation/portfolio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentName: studentName.trim() || undefined,
          majorName: majorName.trim() || "Công nghệ Thông tin",
          targetRole:
            targetRole.trim() || "Thực tập sinh Full-stack / AI Software Engineer",
          useAiPolish: true,
        }),
      });
      setMarkdown(json.markdown);
      setUsedModelId(json.usedModelId ?? null);
      onNotifyToast("Đã tổng hợp CV / Portfolio 4 năm từ 100% dữ liệu thật!");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi tổng hợp CV.");
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!markdown) return;
    await navigator.clipboard.writeText(markdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    onNotifyToast("Đã sao chép nội dung CV Markdown!");
  };

  const handleDownloadMd = () => {
    if (!markdown) return;
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "CV_Portfolio_WorkAgent.md";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintPdf = () => {
    if (!markdown) return;
    const printWin = window.open("", "_blank", "width=900,height=750");
    if (!printWin) {
      onNotifyToast("Vui lòng cho phép popup trình duyệt để mở trang In / Lưu PDF.");
      return;
    }
    printWin.document.open();
    printWin.document.write(markdownToSimplePrintHtml(markdown, qrPayload));
    printWin.document.close();
    printWin.focus();
    setTimeout(() => printWin.print(), 250);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300">
              <FileText className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold">
                AI Portfolio & Xuất CV Thực tập 4 năm
              </h3>
              <p className="text-[11px] text-slate-500">
                Tổng hợp tự động từ GPA, Tín chỉ, Đồ án, ĐRL, Điểm PVCĐ và Chứng chỉ xác thực thực tế
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Controls */}
        <form
          onSubmit={handleGenerate}
          className="grid gap-2.5 border-b border-slate-200 bg-slate-50/70 px-5 py-3 text-xs sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-950/50"
        >
          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              Họ và tên (tùy chọn)
            </span>
            <input
              type="text"
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              placeholder="Mặc định lấy từ hồ sơ"
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              Ngành học
            </span>
            <input
              type="text"
              value={majorName}
              onChange={(e) => setMajorName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              Vị trí ứng tuyển
            </span>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
              />
              <button
                type="submit"
                disabled={loading}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {loading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                Tạo CV
              </button>
            </div>
          </label>
        </form>

        {/* Preview Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {error && (
            <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          {/* QR Code Verified Proof Status Banner */}
          {qrPayload ? (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                Bản in PDF A4 sẽ tự động gắn mã QR Verified Proof trỏ về{" "}
                <code className="font-mono font-bold">/p/{qrPayload.slug}</code>
              </span>
              {onOpenPublicCvStudio && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPublicCvStudio();
                  }}
                  className="text-[11px] font-bold underline hover:opacity-80"
                >
                  Chỉnh Public CV
                </button>
              )}
            </div>
          ) : (
            onOpenPublicCvStudio && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <QrCode className="h-4 w-4 text-indigo-500" />
                  {publicProfile?.exists
                    ? "Public CV đang ở chế độ Riêng tư — bật công khai để tự động gắn mã QR lên PDF A4."
                    : "Bật Public CV để tự động gắn mã QR Verified Proof lên bản in PDF A4."}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPublicCvStudio();
                  }}
                  className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-700"
                >
                  Bật Public CV &amp; QR
                </button>
              </div>
            )
          )}

          {!markdown ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/50 px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-950/40">
              <FileText className="mb-2 h-9 w-9 text-indigo-300" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                Sẵn sàng tổng hợp Hồ sơ năng lực 4 năm của bạn
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-500">
                Bấm nút <strong>“Tạo CV”</strong> phía trên — WorkAgent sẽ tổng hợp toàn bộ GPA, tín chỉ, môn tiêu biểu, đồ án, chứng chỉ, ĐRL và Điểm Phục vụ Cộng đồng thành bản CV hoàn chỉnh để xuất PDF hoặc Markdown.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500">
                  {usedModelId
                    ? `Đã chuốt tóm tắt bằng ${usedModelId} · Toàn bộ số liệu 100% từ dữ liệu thật`
                    : "Bản tổng hợp tất định 100% từ dữ liệu học tập thực tế"}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copied ? "Đã chép" : "Chép MD"}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadMd}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Tải .md
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintPdf}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    In / Lưu PDF
                  </button>
                </div>
              </div>

              <pre className="whitespace-pre-wrap rounded-2xl border border-slate-200 bg-slate-50 p-4 font-sans text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                {markdown}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
