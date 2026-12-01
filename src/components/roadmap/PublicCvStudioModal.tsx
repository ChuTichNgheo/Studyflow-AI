"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Plus,
  QrCode,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { usePersona } from "@/components/persona/PersonaProvider";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { buildPublicCvUrl, generateQrSvg } from "@/lib/cv/qr";
import { apiFetch } from "@/lib/http/api-client";
import { isDrlSubjectName } from "@/lib/subjects/drl";
import type {
  GraduationMilestoneDTO,
  PublicProfileLinkDTO,
  PublicProfileOwnerDTO,
  PublicProfileTheme,
  PublicProfileVisibility,
  PublicShowcaseConfigDTO,
  SubjectDTO,
} from "@/types/studyflow";

interface PublicCvStudioModalProps {
  open: boolean;
  onClose: () => void;
  subjects: SubjectDTO[];
  milestones: GraduationMilestoneDTO[];
  onRefreshSubjects: () => Promise<void>;
  onRefreshMilestones: () => Promise<void>;
  onNotifyToast: (msg: string) => void;
  onProfileChanged?: (profile: PublicProfileOwnerDTO) => void;
}

const VISIBILITY_OPTIONS: Array<{
  value: PublicProfileVisibility;
  label: string;
  desc: string;
  icon: typeof Lock;
}> = [
  {
    value: "private",
    label: "Riêng tư",
    desc: "Ẩn trang hồ sơ công khai",
    icon: Lock,
  },
  {
    value: "unlisted",
    label: "Không liệt kê",
    desc: "Chỉ người có liên kết mới xem được",
    icon: EyeOff,
  },
  {
    value: "public",
    label: "Công khai",
    desc: "Hiển thị rộng rãi & xem trước đẹp khi chia sẻ",
    icon: Globe,
  },
];

const THEME_OPTIONS: Array<{
  value: PublicProfileTheme;
  label: string;
  desc: string;
}> = [
  { value: "modern", label: "Hiện đại", desc: "Hero gradient nổi bật" },
  { value: "academic", label: "Học thuật", desc: "Trang trọng kiểu bảng điểm" },
  { value: "minimal", label: "Tối giản", desc: "Đơn sắc sạch sẽ cho in A4" },
];

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function PublicCvStudioModal({
  open,
  onClose,
  subjects,
  milestones,
  onRefreshSubjects,
  onRefreshMilestones,
  onNotifyToast,
  onProfileChanged,
}: PublicCvStudioModalProps) {
  const persona = usePersona();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<"config" | "curate">("config");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEscapeKey(open && !saving && !avatarBusy, onClose);

  const [profile, setProfile] = useState<PublicProfileOwnerDTO | null>(null);
  const [slug, setSlug] = useState("");
  const [visibility, setVisibility] =
    useState<PublicProfileVisibility>("private");
  const [displayName, setDisplayName] = useState("");
  const [headline, setHeadline] = useState("");
  const [bio, setBio] = useState("");
  const [theme, setTheme] = useState<PublicProfileTheme>("modern");
  const [publicLinks, setPublicLinks] = useState<PublicProfileLinkDTO[]>([]);
  const [showcase, setShowcase] = useState<PublicShowcaseConfigDTO>({
    showGpa: true,
    showSubjects: true,
    showMilestones: true,
    showStudyStats: true,
    showProofImages: true,
  });
  const [pinEnabled, setPinEnabled] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [expiresAtLocal, setExpiresAtLocal] = useState("");
  const [qrSvg, setQrSvg] = useState<string>("");

  const academicSubjects = useMemo(
    () => subjects.filter((s) => !isDrlSubjectName(s.name)),
    [subjects]
  );

  const proofItems = useMemo(() => {
    const list: Array<{
      id: string;
      title: string;
      subjectName: string;
      subjectIsPublic: boolean;
      isDrlVault: boolean;
      scoreValue: string | null;
      imagePath: string;
      isPublic: boolean;
    }> = [];
    for (const subj of subjects) {
      const isDrl = isDrlSubjectName(subj.name);
      for (const item of subj.items) {
        if (!item.imagePath) continue;
        list.push({
          id: item.id,
          title: item.title,
          subjectName: subj.name,
          subjectIsPublic: subj.isPublic,
          isDrlVault: isDrl,
          scoreValue: item.scoreValue,
          imagePath: item.imagePath,
          isPublic: item.isPublic,
        });
      }
    }
    return list;
  }, [subjects]);

  const origin =
    typeof window !== "undefined" ? window.location.origin : undefined;
  const previewUrl = useMemo(
    () => (slug.trim() ? buildPublicCvUrl(slug.trim(), origin) : ""),
    [slug, origin]
  );

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError(null);

    apiFetch<{ profile: PublicProfileOwnerDTO }>("/api/public-profile")
      .then((res) => {
        if (!active) return;
        const p = res.profile;
        setProfile(p);
        setSlug(p.slug);
        setVisibility(p.visibility);
        setDisplayName(p.displayName);
        setHeadline(p.headline ?? "");
        setBio(p.bio ?? "");
        setTheme(p.theme);
        setPublicLinks(p.publicLinks ?? []);
        setShowcase(p.showcaseConfig);
        setPinEnabled(p.pinEnabled);
        setPinInput("");
        setExpiresAtLocal(toDatetimeLocalValue(p.expiresAt));
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Không thể tải cấu hình Public CV."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !previewUrl) {
      setQrSvg("");
      return;
    }
    let active = true;
    generateQrSvg(previewUrl)
      .then((svg) => {
        if (active) setQrSvg(svg);
      })
      .catch(() => {
        if (active) setQrSvg("");
      });
    return () => {
      active = false;
    };
  }, [open, previewUrl]);

  if (!open) return null;

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const cleanedLinks = publicLinks
        .map((l) => ({ label: l.label.trim(), url: l.url.trim() }))
        .filter((l) => l.label && l.url);

      const expiresAtIso = expiresAtLocal.trim()
        ? new Date(expiresAtLocal).toISOString()
        : null;

      const res = await apiFetch<{ profile: PublicProfileOwnerDTO }>(
        "/api/public-profile",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            slug: slug.trim().toLowerCase(),
            visibility,
            displayName: displayName.trim(),
            headline: headline.trim() || null,
            bio: bio.trim() || null,
            publicLinks: cleanedLinks,
            theme,
            showcaseConfig: showcase,
            pinEnabled,
            pin: pinEnabled && pinInput.trim() ? pinInput.trim() : null,
            expiresAt: expiresAtIso,
          }),
        }
      );

      setProfile(res.profile);
      setSlug(res.profile.slug);
      setPinInput("");
      onProfileChanged?.(res.profile);
      onNotifyToast(
        res.profile.visibility === "private"
          ? "Đã lưu cấu hình Public CV (chế độ Riêng tư)."
          : `Đã xuất bản Public CV tại /p/${res.profile.slug}!`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể lưu cấu hình Public CV."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarUpload = async (file: File) => {
    setAvatarBusy(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await apiFetch<{ profile: PublicProfileOwnerDTO }>(
        "/api/public-profile/avatar",
        {
          method: "POST",
          body: formData,
        }
      );
      setProfile(res.profile);
      setSlug(res.profile.slug);
      onProfileChanged?.(res.profile);
      onNotifyToast("Đã cập nhật ảnh đại diện Public CV (nén WebP trên R2)!");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể tải lên ảnh đại diện."
      );
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ profile: PublicProfileOwnerDTO | null }>(
        "/api/public-profile/avatar",
        { method: "DELETE" }
      );
      if (res.profile) {
        setProfile(res.profile);
        onProfileChanged?.(res.profile);
      }
      onNotifyToast("Đã gỡ ảnh đại diện khỏi Public CV.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể gỡ ảnh đại diện."
      );
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleCopyUrl = async () => {
    if (!previewUrl) return;
    await navigator.clipboard.writeText(previewUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    onNotifyToast("Đã sao chép đường dẫn Public CV!");
  };

  const handleDownloadQrSvg = () => {
    if (!qrSvg) return;
    const blob = new Blob([qrSvg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `QR_Public_CV_${slug || "profile"}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleSubjectPublic = async (subj: SubjectDTO) => {
    const key = `subj:${subj.id}`;
    setTogglingKey(key);
    try {
      await apiFetch(`/api/subjects/${subj.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublic: !subj.isPublic }),
      });
      await onRefreshSubjects();
    } catch (err) {
      onNotifyToast(
        err instanceof Error ? err.message : "Không thể cập nhật trạng thái môn."
      );
    } finally {
      setTogglingKey(null);
    }
  };

  const toggleMilestonePublic = async (m: GraduationMilestoneDTO) => {
    const key = `ms:${m.id}`;
    setTogglingKey(key);
    try {
      await apiFetch(`/api/graduation/${m.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublic: !m.isPublic }),
      });
      await onRefreshMilestones();
    } catch (err) {
      onNotifyToast(
        err instanceof Error
          ? err.message
          : "Không thể cập nhật trạng thái cột mốc."
      );
    } finally {
      setTogglingKey(null);
    }
  };

  const toggleProofPublic = async (proofId: string, current: boolean) => {
    const key = `item:${proofId}`;
    setTogglingKey(key);
    try {
      await apiFetch(`/api/subjects/items/${proofId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublic: !current }),
      });
      await onRefreshSubjects();
    } catch (err) {
      onNotifyToast(
        err instanceof Error
          ? err.message
          : "Không thể cập nhật trạng thái minh chứng."
      );
    } finally {
      setTogglingKey(null);
    }
  };

  const publicSubjectsCount = academicSubjects.filter((s) => s.isPublic).length;
  const publicMilestonesCount = milestones.filter((m) => m.isPublic).length;
  const publicProofsCount = proofItems.filter((p) => p.isPublic).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300">
              <QrCode className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Hồ sơ CV trực tuyến &amp; Mã QR in PDF
              </h3>
              <p className="text-[11px] text-slate-500">
                Chia sẻ minh chứng xác thực an toàn thông tin cá nhân · Tự động gắn mã QR lên bản in PDF A4
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng thiết lập hồ sơ trực tuyến"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex items-center gap-1 border-b border-slate-200 bg-slate-50/70 px-5 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/40">
          <button
            type="button"
            onClick={() => setTab("config")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-bold transition ${
              tab === "config"
                ? "bg-white text-blue-600 shadow-2xs dark:bg-slate-900 dark:text-blue-400"
                : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Thiết lập &amp; Xuất bản
          </button>
          <button
            type="button"
            onClick={() => setTab("curate")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-bold transition ${
              tab === "curate"
                ? "bg-white text-emerald-600 shadow-2xs dark:bg-slate-900 dark:text-emerald-400"
                : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Chọn nội dung công khai ({publicSubjectsCount + publicMilestonesCount + publicProofsCount})
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-xs text-slate-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Đang tải cấu hình Public CV...
            </div>
          ) : tab === "config" ? (
            <form id="public-cv-config-form" onSubmit={handleSave} className="space-y-5 text-xs">
              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
                  {error}
                </div>
              )}

              {/* Row 1: Visibility & QR Live Preview */}
              <div className="grid gap-4 lg:grid-cols-3">
                <div className="space-y-3 lg:col-span-2">
                  <div>
                    <span className="font-bold text-slate-700 dark:text-slate-200">
                      Chế độ hiển thị (3 mức bảo mật)
                    </span>
                    <div className="mt-2 grid gap-2 sm:grid-cols-3">
                      {VISIBILITY_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        const active = visibility === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setVisibility(opt.value)}
                            className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                              active
                                ? "border-blue-500 bg-blue-50/70 ring-1 ring-blue-500 dark:bg-blue-950/40"
                                : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950"
                            }`}
                          >
                            <Icon
                              className={`h-4 w-4 ${
                                active ? "text-blue-600 dark:text-blue-400" : "text-slate-400"
                              }`}
                            />
                            <span className="mt-1.5 font-bold text-slate-900 dark:text-white">
                              {opt.label}
                            </span>
                            <span className="mt-0.5 text-[10px] text-slate-500">
                              {opt.desc}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Slug & Link */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-700 dark:text-slate-200">
                        Đường dẫn hồ sơ trực tuyến
                      </span>
                      {profile?.exists && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                          <Eye className="h-3 w-3" />
                          {profile.viewCount} lượt xem
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex min-w-0 flex-1 items-center rounded-xl border border-slate-200 bg-white px-3 py-2 focus-within:border-blue-500 dark:border-slate-700 dark:bg-slate-950">
                        <span className="shrink-0 font-mono text-slate-400">/p/</span>
                        <input
                          type="text"
                          required
                          minLength={4}
                          maxLength={50}
                          value={slug}
                          onChange={(e) =>
                            setSlug(
                              e.target.value
                                .toLowerCase()
                                .replace(/[^a-z0-9-]/g, "")
                            )
                          }
                          placeholder="ten-cua-ban"
                          className="min-w-0 flex-1 bg-transparent pl-1 font-mono text-xs font-semibold text-slate-900 focus:outline-none dark:text-white"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={!previewUrl}
                        onClick={() => void handleCopyUrl()}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        {copied ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copied ? "Đã chép" : "Chép"}
                      </button>

                      {profile?.exists && profile.visibility !== "private" ? (
                        <a
                          href={`/p/${encodeURIComponent(profile.slug)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 font-bold text-white hover:bg-emerald-700"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Xem trước
                        </a>
                      ) : (
                        <button
                          type="button"
                          disabled
                          title="Chuyển chế độ hiển thị sang Không liệt kê hoặc Công khai rồi Lưu để xem trước"
                          className="inline-flex cursor-not-allowed items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 font-semibold text-slate-400 dark:border-slate-800 dark:bg-slate-800/70"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Xem trước
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Live QR Preview Box */}
                <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-center dark:border-slate-800 dark:bg-slate-950/60">
                  {visibility === "private" ? (
                    <>
                      <div className="flex h-28 w-28 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-white/70 text-slate-400 dark:border-slate-700 dark:bg-slate-900/50">
                        <Lock className="h-6 w-6" />
                        <span className="text-[10px] font-semibold">Đang ẩn</span>
                      </div>
                      <p className="mt-2 font-bold text-slate-800 dark:text-slate-100">
                        Mã QR đang tạm khóa
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-500">
                        Chọn Không liệt kê hoặc Công khai rồi bấm Lưu để kích hoạt mã QR
                      </p>
                    </>
                  ) : (
                    <>
                      {qrSvg ? (
                        <div
                          className="h-28 w-28 rounded-xl border border-slate-200 bg-white p-2 shadow-2xs [&>svg]:h-full [&>svg]:w-full"
                          dangerouslySetInnerHTML={{ __html: qrSvg }}
                        />
                      ) : (
                        <div className="flex h-28 w-28 items-center justify-center rounded-xl border border-dashed border-slate-300 text-slate-400">
                          <QrCode className="h-8 w-8" />
                        </div>
                      )}
                      <p className="mt-2 font-bold text-slate-800 dark:text-slate-100">
                        Mã QR hồ sơ xác thực
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-500">
                        Tự động gắn lên bản in CV PDF A4
                      </p>
                    </>
                  )}
                  {visibility !== "private" && qrSvg && (
                    <button
                      type="button"
                      onClick={handleDownloadQrSvg}
                      className="mt-2 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Download className="h-3 w-3" />
                      Tải QR (.svg)
                    </button>
                  )}
                </div>
              </div>

              {/* Row 2: Identity & Avatar */}
              <div className="grid gap-4 rounded-2xl border border-slate-200 p-4 sm:grid-cols-4 dark:border-slate-800">
                <div className="flex flex-col items-center justify-center gap-2">
                  {profile?.avatarUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={profile.avatarUrl}
                      alt="Avatar"
                      className="h-20 w-20 rounded-2xl border border-slate-200 object-cover shadow-xs dark:border-slate-700"
                    />
                  ) : (
                    <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-slate-400 dark:border-slate-700 dark:bg-slate-950">
                      <Camera className="h-6 w-6" />
                    </div>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleAvatarUpload(f);
                      e.target.value = "";
                    }}
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={avatarBusy}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      {avatarBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                      Tải ảnh
                    </button>
                    {profile?.avatarUrl && (
                      <button
                        type="button"
                        disabled={avatarBusy}
                        onClick={() => void handleRemoveAvatar()}
                        className="rounded-lg p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                        title="Xóa ảnh đại diện"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-3 sm:col-span-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block space-y-1">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        Tên hiển thị công khai *
                      </span>
                      <input
                        type="text"
                        required
                        maxLength={100}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        Tiêu đề ngắn (Headline)
                      </span>
                      <input
                        type="text"
                        maxLength={140}
                        value={headline}
                        onChange={(e) => setHeadline(e.target.value)}
                        placeholder="VD: Sinh viên CNTT · Full-stack & AI Engineer"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                      />
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      Giới thiệu ngắn (Bio công khai)
                    </span>
                    <textarea
                      rows={2}
                      maxLength={600}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Tóm tắt định hướng nghề nghiệp hoặc thành tích nổi bật (không nhập số điện thoại/email cá nhân nếu không muốn công khai)..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                </div>
              </div>

              {/* Row 3: Theme + Showcase Switches */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    Giao diện trang CV (Theme)
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {THEME_OPTIONS.map((t) => (
                      <button
                        key={t.value}
                        type="button"
                        onClick={() => setTheme(t.value)}
                        className={`rounded-xl border p-2.5 text-left transition ${
                          theme === t.value
                            ? "border-blue-500 bg-blue-50/70 dark:bg-blue-950/40"
                            : "border-slate-200 hover:border-slate-300 dark:border-slate-800"
                        }`}
                      >
                        <p className="font-bold text-slate-900 dark:text-white">
                          {t.label}
                        </p>
                        <p className="mt-0.5 text-[10px] text-slate-500">{t.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    Các mục hiển thị trên hồ sơ
                  </span>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {persona.modules.showGpaTracker && (
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={showcase.showGpa}
                          onChange={(e) =>
                            setShowcase((prev) => ({
                              ...prev,
                              showGpa: e.target.checked,
                            }))
                          }
                          className="rounded border-slate-300 text-blue-600"
                        />
                        <span>GPA 4.0, ĐRL &amp; PVCĐ</span>
                      </label>
                    )}
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={showcase.showStudyStats}
                        onChange={(e) =>
                          setShowcase((prev) => ({
                            ...prev,
                            showStudyStats: e.target.checked,
                          }))
                        }
                        className="rounded border-slate-300 text-blue-600"
                      />
                      <span>Thống kê giờ tập trung</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={showcase.showSubjects}
                        onChange={(e) =>
                          setShowcase((prev) => ({
                            ...prev,
                            showSubjects: e.target.checked,
                          }))
                        }
                        className="rounded border-slate-300 text-blue-600"
                      />
                      <span>{persona.subjects.entitySingular} đã chọn</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={showcase.showMilestones}
                        onChange={(e) =>
                          setShowcase((prev) => ({
                            ...prev,
                            showMilestones: e.target.checked,
                          }))
                        }
                        className="rounded border-slate-300 text-blue-600"
                      />
                      <span>Cột mốc / Chứng chỉ</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={showcase.showProofImages}
                        onChange={(e) =>
                          setShowcase((prev) => ({
                            ...prev,
                            showProofImages: e.target.checked,
                          }))
                        }
                        className="rounded border-slate-300 text-blue-600"
                      />
                      <span>Ảnh minh chứng Verified</span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Row 4: Security (PIN + Expiry) */}
              <div className="grid gap-4 rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-4 sm:grid-cols-2 dark:border-indigo-900/50 dark:bg-indigo-950/20">
                <div className="space-y-2">
                  <label className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                    <input
                      type="checkbox"
                      checked={pinEnabled}
                      onChange={(e) => setPinEnabled(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <KeyRound className="h-3.5 w-3.5 text-indigo-600" />
                    Bảo vệ hồ sơ bằng mã PIN (tự khóa tạm nếu nhập sai nhiều lần)
                  </label>
                  {pinEnabled && (
                    <input
                      type="password"
                      maxLength={12}
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value)}
                      placeholder={
                        profile?.hasPin
                          ? "Đã cài mã PIN (để trống để giữ nguyên hoặc nhập mới)"
                          : "Nhập mã PIN 4–12 ký tự (VD: 202688)"
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                    />
                  )}
                </div>

                <label className="block space-y-1.5">
                  <span className="font-bold text-slate-900 dark:text-white">
                    Ngày hết hạn chia sẻ (tùy chọn)
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="datetime-local"
                      value={expiresAtLocal}
                      onChange={(e) => setExpiresAtLocal(e.target.value)}
                      className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                    />
                    {expiresAtLocal && (
                      <button
                        type="button"
                        onClick={() => setExpiresAtLocal("")}
                        className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      >
                        Xóa hạn
                      </button>
                    )}
                  </div>
                </label>
              </div>

              {/* Row 5: Public Links */}
              <div className="space-y-2 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200">
                    <Link2 className="h-3.5 w-3.5 text-blue-600" />
                    Liên kết công khai (GitHub, LinkedIn, Portfolio — tối đa 6)
                  </span>
                  {publicLinks.length < 6 && (
                    <button
                      type="button"
                      onClick={() =>
                        setPublicLinks((prev) => [
                          ...prev,
                          { label: "", url: "https://" },
                        ])
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Plus className="h-3 w-3" />
                      Thêm link
                    </button>
                  )}
                </div>
                {publicLinks.length === 0 ? (
                  <p className="text-[11px] text-slate-400">
                    Chưa có liên kết ngoài nào. Bấm “Thêm link” để gắn GitHub/LinkedIn vào đầu trang CV.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {publicLinks.map((link, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          maxLength={40}
                          placeholder="Nhãn (VD: GitHub)"
                          value={link.label}
                          onChange={(e) =>
                            setPublicLinks((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, label: e.target.value }
                                  : item
                              )
                            )
                          }
                          className="w-36 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <input
                          type="url"
                          placeholder="https://github.com/..."
                          value={link.url}
                          onChange={(e) =>
                            setPublicLinks((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, url: e.target.value }
                                  : item
                              )
                            )
                          }
                          className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setPublicLinks((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </form>
          ) : (
            /* Tab 2: Verified Proof Curation (Opt-in isPublic) */
            <div className="space-y-5 text-xs">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                <strong>Bảo vệ quyền riêng tư:</strong> Chỉ những mục bạn bật{" "}
                <strong>Công khai</strong> bên dưới mới xuất hiện trên trang hồ sơ (tự lưu ngay khi bật/tắt). Email,
                ghi chú cá nhân và lịch sử trò chuyện AI luôn được giữ kín.
              </div>

              {/* Subjects / Projects */}
              <section className="space-y-2">
                <h4 className="font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                  1. {persona.subjects.sectionTitle} ({publicSubjectsCount}/{academicSubjects.length} công khai)
                </h4>
                {academicSubjects.length === 0 ? (
                  <p className="text-slate-400">Chưa có {persona.subjects.entitySingular.toLowerCase()} nào.</p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {academicSubjects.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-800"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-bold text-slate-900 dark:text-white">
                            {s.name}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {s.semester}
                            {s.finalScore10 !== null ? ` · ${s.finalScore10}/10` : ""}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={togglingKey === `subj:${s.id}`}
                          onClick={() => void toggleSubjectPublic(s)}
                          className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                            s.isPublic
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                              : "bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400"
                          }`}
                        >
                          {s.isPublic ? "Đang công khai" : "Đang ẩn"}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Milestones */}
              <section className="space-y-2">
                <h4 className="font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                  2. {persona.roadmap.milestonesHeading} ({publicMilestonesCount}/{milestones.length} công khai)
                </h4>
                <div className="grid gap-2 sm:grid-cols-2">
                  {milestones.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-800"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-bold text-slate-900 dark:text-white">
                          {m.title}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {m.currentValue}/{m.targetValue} {m.unit}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={togglingKey === `ms:${m.id}`}
                        onClick={() => void toggleMilestonePublic(m)}
                        className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                          m.isPublic
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                            : "bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400"
                        }`}
                      >
                        {m.isPublic ? "Đang công khai" : "Đang ẩn"}
                      </button>
                    </div>
                  ))}
                </div>
              </section>

              {/* Verified Proof Media */}
              <section className="space-y-2">
                <h4 className="font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                  3. Ảnh Minh chứng Verified Proof ({publicProofsCount}/{proofItems.length} công khai)
                </h4>
                {proofItems.length === 0 ? (
                  <p className="text-slate-400">
                    Chưa có ảnh minh chứng nào trong Kho Môn học hoặc Hoạt động.
                  </p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {proofItems.map((p) => {
                      const blockedByHiddenParent =
                        p.isPublic && !p.isDrlVault && !p.subjectIsPublic;
                      return (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-200 p-2.5 dark:border-slate-800"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={p.imagePath}
                              alt={p.title}
                              className="h-10 w-10 shrink-0 rounded-lg object-cover"
                            />
                            <div className="min-w-0">
                              <p className="truncate font-bold text-slate-900 dark:text-white">
                                {p.title}
                              </p>
                              <p className="truncate text-[10px] text-slate-500">
                                {p.subjectName}
                                {p.scoreValue ? ` · ${p.scoreValue}` : ""}
                              </p>
                              {blockedByHiddenParent && (
                                <p className="text-[10px] font-semibold text-amber-600">
                                  Cần bật công khai môn “{p.subjectName}” ở mục 1
                                </p>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={togglingKey === `item:${p.id}`}
                            onClick={() => void toggleProofPublic(p.id, p.isPublic)}
                            className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                              p.isPublic
                                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                                : "bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400"
                            }`}
                          >
                            {p.isPublic ? "Công khai" : "Đang ẩn"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 dark:border-slate-800">
          <span className="text-[11px] text-slate-500">
            {tab === "config"
              ? "Bấm Lưu để áp dụng thay đổi hiển thị, mã PIN và đường dẫn."
              : "Các thay đổi công khai từng mục được lưu tức thì."}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Đóng
            </button>
            {tab === "config" && (
              <button
                type="submit"
                form="public-cv-config-form"
                disabled={saving || loading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Lưu &amp; Cập nhật
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
