"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  Eye,
  FileText,
  Loader2,
  Palette,
  Printer,
  QrCode,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { buildPublicCvUrl, generateQrSvg } from "@/lib/cv/qr";
import { renderCvTemplateHtml } from "@/lib/cv/render-cv-html";
import {
  CV_TEMPLATES,
  getCvTemplateDefinition,
  type CvQrPayload,
  type CvStructuredPayload,
  type CvTemplateId,
} from "@/lib/cv/templates";
import { apiFetch } from "@/lib/http/api-client";
import type { PublicProfileOwnerDTO } from "@/types/studyflow";

interface PortfolioModalProps {
  open: boolean;
  onClose: () => void;
  onNotifyToast: (msg: string) => void;
  onOpenPublicCvStudio?: () => void;
}

function CvTemplateThumbnail({
  id,
  primary,
  secondary,
}: {
  id: CvTemplateId;
  primary: string;
  secondary: string;
}) {
  if (id === "sky-blue-pill") {
    return (
      <div className="grid h-16 w-12 shrink-0 grid-cols-12 overflow-hidden rounded-md border border-slate-200 bg-[#FBFBF8] shadow-2xs">
        <div
          className="col-span-5 flex flex-col items-center gap-1 p-1"
          style={{ backgroundColor: primary }}
        >
          <div className="h-4 w-4 rounded-full border border-white/80 bg-white/30" />
          <div className="h-1.5 w-full rounded-full bg-white" />
          <div className="h-1 w-4/5 rounded bg-white/50" />
          <div className="h-1.5 w-full rounded-full bg-white" />
        </div>
        <div className="col-span-7 flex flex-col gap-1 p-1">
          <div
            className="-ml-2 mt-1 h-4 rounded-r-full"
            style={{ backgroundColor: secondary }}
          />
          <div className="h-1 w-3/4 rounded bg-slate-300" />
          <div className="h-1 w-full rounded bg-slate-200" />
          <div className="h-1 w-5/6 rounded bg-slate-200" />
        </div>
      </div>
    );
  }
  if (id === "warm-beige-pill") {
    return (
      <div className="grid h-16 w-12 shrink-0 grid-cols-12 overflow-hidden rounded-md border border-slate-200 bg-white p-0.5 shadow-2xs">
        <div
          className="col-span-5 flex flex-col items-center gap-1 rounded-t-full p-1"
          style={{ backgroundColor: primary }}
        >
          <div className="h-4 w-4 rounded-full border border-white bg-white/70" />
          <div className="h-1.5 w-full rounded-full bg-white" />
          <div className="h-1.5 w-full rounded-full bg-white" />
        </div>
        <div className="col-span-7 flex flex-col gap-1 pl-1 pt-0.5">
          <div
            className="-ml-2 h-3.5 rounded-r-full"
            style={{ backgroundColor: primary }}
          />
          <div
            className="h-2 w-4/5 rounded-full border border-amber-900/50"
            style={{ backgroundColor: secondary }}
          />
          <div className="h-1 w-full rounded bg-slate-200" />
          <div
            className="h-2 w-4/5 rounded-full border border-amber-900/50"
            style={{ backgroundColor: secondary }}
          />
        </div>
      </div>
    );
  }
  if (id === "monochrome-capsule") {
    return (
      <div className="grid h-16 w-12 shrink-0 grid-cols-12 overflow-hidden rounded-md border border-slate-300 bg-white shadow-2xs">
        <div
          className="col-span-5 flex flex-col items-center p-1"
          style={{ backgroundColor: primary }}
        >
          <div
            className="flex w-full flex-1 flex-col items-center gap-1 rounded-full p-1"
            style={{
              background: `linear-gradient(180deg, ${secondary}, ${primary})`,
            }}
          >
            <div className="h-4 w-4 rounded-full bg-zinc-200" />
            <div className="h-1 w-3/4 rounded bg-white/60" />
            <div className="grid w-full grid-cols-2 gap-0.5 pt-0.5">
              <div className="h-2 rounded-[2px] border border-white/70 bg-black" />
              <div className="h-2 rounded-[2px] border border-white/70 bg-black" />
            </div>
          </div>
        </div>
        <div className="col-span-7 flex flex-col gap-1">
          <div
            className="mt-1.5 h-4 w-full"
            style={{ backgroundColor: primary }}
          />
          <div className="space-y-1 px-1">
            <div className="h-1 w-3/4 rounded bg-zinc-800" />
            <div className="h-1 w-full rounded bg-zinc-300" />
            <div className="h-1 w-5/6 rounded bg-zinc-300" />
          </div>
        </div>
      </div>
    );
  }
  // navy-wave-split
  return (
    <div
      className="relative flex h-16 w-12 shrink-0 flex-col overflow-hidden rounded-md border border-slate-300 shadow-2xs"
      style={{ backgroundColor: primary }}
    >
      <div className="flex items-center gap-1 p-1.5">
        <div className="h-4 w-4 shrink-0 rounded-full bg-slate-200" />
        <div className="flex-1 space-y-0.5">
          <div className="h-1.5 w-full rounded bg-white" />
          <div className="h-1 w-2/3 rounded bg-white/60" />
        </div>
      </div>
      <div className="grid flex-1 grid-cols-2">
        <div className="rounded-tr-2xl bg-white p-1">
          <div className="h-1 w-3/4 rounded bg-slate-400" />
          <div className="mt-1 h-1 w-full rounded bg-slate-200" />
        </div>
        <div className="flex flex-col items-end gap-1.5 py-1 pl-1">
          <div className="h-2 w-5/6 rounded-l-full bg-white" />
          <div className="h-2 w-5/6 rounded-l-full bg-white" />
          <div className="h-2 w-5/6 rounded-l-full bg-white" />
        </div>
      </div>
    </div>
  );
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

  // Tùy chọn 4 mẫu CV TikTok + màu nhấn + thông tin in cục bộ (không rò PII ra Public CV)
  const [templateId, setTemplateId] = useState<CvTemplateId>("sky-blue-pill");
  const [accentPresetId, setAccentPresetId] = useState<string>("default");
  const [viewMode, setViewMode] = useState<"preview" | "markdown">("preview");
  const [customizeOpen, setCustomizeOpen] = useState(false);

  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactLocation, setContactLocation] = useState("Biên Hòa, Đồng Nai");
  const [contactBirthDate, setContactBirthDate] = useState("");
  const [customSkillsText, setCustomSkillsText] = useState("");
  const [skillBadgesText, setSkillBadgesText] = useState("TS, React, SQL, AI");
  const [showQr, setShowQr] = useState(true);
  const [showGpaDrl, setShowGpaDrl] = useState(true);

  const [loading, setLoading] = useState(false);
  const [markdown, setMarkdown] = useState<string | null>(null);
  const [structuredData, setStructuredData] =
    useState<CvStructuredPayload | null>(null);
  const [usedModelId, setUsedModelId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publicProfile, setPublicProfile] =
    useState<PublicProfileOwnerDTO | null>(null);
  const [qrPayload, setQrPayload] = useState<CvQrPayload | null>(null);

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

  const activeTemplate = useMemo(
    () => getCvTemplateDefinition(templateId),
    [templateId]
  );

  const renderedHtml = useMemo(() => {
    if (!structuredData) return "";
    const customSkills = customSkillsText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const skillBadges = skillBadgesText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    return renderCvTemplateHtml(structuredData, {
      templateId,
      accentPresetId,
      contact: {
        phone: contactPhone,
        email: contactEmail,
        location: contactLocation,
        birthDate: contactBirthDate,
      },
      customSkills,
      skillBadges,
      showQr,
      showGpaDrl,
      qrPayload,
    });
  }, [
    structuredData,
    templateId,
    accentPresetId,
    contactPhone,
    contactEmail,
    contactLocation,
    contactBirthDate,
    customSkillsText,
    skillBadgesText,
    showQr,
    showGpaDrl,
    qrPayload,
  ]);

  if (!open) return null;

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const json = await apiFetch<{
        markdown: string;
        structuredData?: CvStructuredPayload;
        usedModelId?: string | null;
      }>("/api/graduation/portfolio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentName: studentName.trim() || undefined,
          majorName: majorName.trim() || "Công nghệ Thông tin",
          targetRole:
            targetRole.trim() ||
            "Thực tập sinh Full-stack / AI Software Engineer",
          useAiPolish: true,
        }),
      });
      setMarkdown(json.markdown);
      if (json.structuredData) {
        setStructuredData(json.structuredData);
      }
      setUsedModelId(json.usedModelId ?? null);
      setViewMode("preview");
      onNotifyToast("Đã tổng hợp CV 4 năm từ 100% dữ liệu thật!");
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
    a.download = `CV_${templateId}_WorkAgent.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintPdf = () => {
    if (!renderedHtml) return;
    const printWin = window.open("", "_blank", "width=960,height=820");
    if (!printWin) {
      onNotifyToast(
        "Vui lòng cho phép popup trình duyệt để mở trang In / Lưu PDF."
      );
      return;
    }
    printWin.document.open();
    printWin.document.write(renderedHtml);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => printWin.print(), 300);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-xs sm:p-4">
      <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                CV Studio A4 — 4 Mẫu Thiết Kế Đẹp &amp; Dữ Liệu Thật 4 Năm
              </h3>
              <p className="text-[11px] text-slate-500">
                Tổng hợp tự động GPA, Tín chỉ, Đồ án, ĐRL 3 Mục &amp; KN-PVCĐ LHU · Xuất PDF A4 vector kèm mã QR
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
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {loading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {structuredData ? "Cập nhật CV" : "Tạo CV"}
              </button>
            </div>
          </label>
        </form>

        {/* Scrollable Studio Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* 4 TikTok CV Template Visual Picker */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                Chọn Mẫu CV A4 (4 mẫu thiết kế chuẩn)
              </span>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <Palette className="h-3.5 w-3.5 text-slate-400" />
                {activeTemplate.accentPresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setAccentPresetId(preset.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-semibold transition ${
                      accentPresetId === preset.id
                        ? "border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full border border-black/15"
                      style={{ backgroundColor: preset.primary }}
                    />
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {CV_TEMPLATES.map((tpl) => {
                const active = tpl.id === templateId;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      setTemplateId(tpl.id);
                      setAccentPresetId("default");
                    }}
                    className={`flex items-center gap-2.5 rounded-2xl border p-2.5 text-left transition ${
                      active
                        ? "border-indigo-500 bg-indigo-50/60 ring-1 ring-indigo-500 dark:bg-indigo-950/35"
                        : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950"
                    }`}
                  >
                    <CvTemplateThumbnail
                      id={tpl.id}
                      primary={tpl.defaultPalette.primary}
                      secondary={tpl.defaultPalette.secondary}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-extrabold text-slate-900 dark:text-white">
                        {tpl.shortName}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-slate-500">
                        {tpl.tagline}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Collapsible Local Print Info & Skills Customizer */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/50">
            <button
              type="button"
              onClick={() => setCustomizeOpen((prev) => !prev)}
              className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              <span className="inline-flex items-center gap-1.5">
                <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-500" />
                Tùy chỉnh thông tin liên hệ in PDF, Kỹ năng &amp; Hiển thị
              </span>
              {customizeOpen ? (
                <ChevronUp className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {customizeOpen && (
              <div className="space-y-3 border-t border-slate-200 p-4 text-xs dark:border-slate-800">
                <div className="grid gap-2.5 sm:grid-cols-4">
                  <label className="space-y-1">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      Số điện thoại (chỉ in PDF)
                    </span>
                    <input
                      type="text"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      placeholder="09xx xxx xxx"
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      Email ứng tuyển
                    </span>
                    <input
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="ten@lhu.edu.vn"
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      Địa chỉ
                    </span>
                    <input
                      type="text"
                      value={contactLocation}
                      onChange={(e) => setContactLocation(e.target.value)}
                      placeholder="Biên Hòa, Đồng Nai"
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      Ngày sinh
                    </span>
                    <input
                      type="text"
                      value={contactBirthDate}
                      onChange={(e) => setContactBirthDate(e.target.value)}
                      placeholder="DD/MM/YYYY"
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </label>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      Kỹ năng nổi bật (cách nhau bằng dấu phẩy · bỏ trống tự lấy từ môn học)
                    </span>
                    <input
                      type="text"
                      value={customSkillsText}
                      onChange={(e) => setCustomSkillsText(e.target.value)}
                      placeholder="VD: TypeScript, React/Next.js, PostgreSQL, Giao tiếp thuyết trình"
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      4 Badge công cụ (hiện ở Mẫu 3 Đen Trắng)
                    </span>
                    <input
                      type="text"
                      value={skillBadgesText}
                      onChange={(e) => setSkillBadgesText(e.target.value)}
                      placeholder="TS, React, SQL, AI"
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <label className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={showGpaDrl}
                      onChange={(e) => setShowGpaDrl(e.target.checked)}
                      className="rounded accent-indigo-600"
                    />
                    Hiện GPA 4.0, ĐRL &amp; KN-PVCĐ trong mục Học vấn
                  </label>
                  <label className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={showQr}
                      onChange={(e) => setShowQr(e.target.checked)}
                      className="rounded accent-indigo-600"
                    />
                    Tự động gắn mã QR Verified Proof (nếu đã bật Public CV)
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* QR Status Banner */}
          {qrPayload ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                Mã QR Verified Proof đang sẵn sàng trỏ về{" "}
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
                  Đổi ảnh đại diện / Public CV
                </button>
              )}
            </div>
          ) : (
            onOpenPublicCvStudio && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <QrCode className="h-4 w-4 text-indigo-500" />
                  {publicProfile?.exists
                    ? "Bật Public CV (hoặc tải Avatar) để tự gắn ảnh đại diện & mã QR lên bản in CV A4."
                    : "Bật Public CV & tải ảnh đại diện để tự gắn ảnh + mã QR Verified Proof lên CV A4."}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPublicCvStudio();
                  }}
                  className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-700"
                >
                  Cài đặt Avatar &amp; QR
                </button>
              </div>
            )
          )}

          {/* Live A4 Preview or Empty State */}
          {!structuredData || !markdown ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/50 px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-950/40">
              <FileText className="mb-2 h-9 w-9 text-indigo-300" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                Sẵn sàng dựng CV A4 chuẩn theo mẫu “{activeTemplate.name}”
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-500">
                Bấm nút <strong>“Tạo CV”</strong> phía trên — WorkAgent sẽ tổng hợp toàn bộ GPA, tín chỉ, môn tiêu biểu, đồ án, chứng chỉ, ĐRL 3 Mục và điểm KN-PVCĐ thật của bạn vào đúng bố cục CV A4 để xem trước &amp; xuất PDF.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-xs dark:border-slate-700 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => setViewMode("preview")}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-bold transition ${
                        viewMode === "preview"
                          ? "bg-white text-indigo-700 shadow-2xs dark:bg-slate-900 dark:text-indigo-300"
                          : "text-slate-500"
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Xem trước A4
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("markdown")}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-bold transition ${
                        viewMode === "markdown"
                          ? "bg-white text-indigo-700 shadow-2xs dark:bg-slate-900 dark:text-indigo-300"
                          : "text-slate-500"
                      }`}
                    >
                      <Code2 className="h-3.5 w-3.5" />
                      Markdown
                    </button>
                  </div>
                  <span className="hidden text-[11px] text-slate-500 md:inline">
                    {usedModelId
                      ? `Đã chuốt tóm tắt bằng ${usedModelId}`
                      : "100% số liệu thực tế"}
                  </span>
                </div>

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
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    In / Lưu PDF A4
                  </button>
                </div>
              </div>

              {viewMode === "preview" ? (
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-200/80 dark:border-slate-800 dark:bg-slate-950">
                  <iframe
                    srcDoc={renderedHtml}
                    title={`Xem trước CV ${activeTemplate.name}`}
                    className="h-[620px] w-full border-0 bg-slate-200"
                  />
                </div>
              ) : (
                <pre className="whitespace-pre-wrap rounded-2xl border border-slate-200 bg-slate-50 p-4 font-sans text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                  {markdown}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
