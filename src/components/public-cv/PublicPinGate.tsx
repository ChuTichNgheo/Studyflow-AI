"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2, Lock, ShieldCheck } from "lucide-react";
import { BRAND_CONFIG } from "@/config/brand";
import { apiFetch, ApiClientError } from "@/lib/http/api-client";

interface PublicPinGateProps {
  slug: string;
}

export function PublicPinGate({ slug }: PublicPinGateProps) {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lockedOut, setLockedOut] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = pin.trim();
    if (!trimmed) {
      setError("Vui lòng nhập mã PIN để mở khóa hồ sơ.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await apiFetch<{ unlocked: boolean }>(
        `/api/public/cv/${encodeURIComponent(slug)}/unlock`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pin: trimmed }),
        }
      );
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "RATE_LIMITED") {
        setLockedOut(true);
      }
      setError(
        err instanceof Error
          ? err.message
          : "Không thể xác thực mã PIN. Vui lòng thử lại."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[var(--background)] px-4 py-12 text-[var(--foreground)]">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--card)] p-7 shadow-lg shadow-black/[0.03] dark:shadow-black/30">
        <div className="flex items-center justify-center gap-2 text-xs font-bold text-teal-700 dark:text-teal-300">
          <ShieldCheck className="h-4 w-4" />
          <span>{BRAND_CONFIG.appName} · Verified Proof</span>
        </div>

        <div className="mt-5 flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="mt-3 text-lg font-extrabold tracking-tight text-[var(--foreground)]">
            Hồ sơ được bảo vệ bằng mã PIN
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted-foreground)]">
            Chủ sở hữu liên kết{" "}
            <code className="rounded bg-[var(--muted)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--foreground)]">
              /p/{slug}
            </code>{" "}
            yêu cầu mã PIN để xem thông tin và minh chứng.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[var(--foreground)]/85">
              Nhập mã PIN (4–12 ký tự)
            </span>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
              <input
                type="password"
                autoComplete="one-time-code"
                inputMode="text"
                maxLength={12}
                disabled={submitting || lockedOut}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="••••••"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] py-2.5 pl-9 pr-3 font-mono text-sm tracking-widest text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)] disabled:opacity-60"
              />
            </div>
          </label>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || lockedOut}
            className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-[var(--primary-foreground)] transition hover:opacity-92 disabled:opacity-50"
            style={{ backgroundColor: "var(--primary)" }}
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Lock className="h-3.5 w-3.5" />
            )}
            Mở khóa Hồ sơ
          </button>
        </form>

        <p className="mt-5 text-center text-[11px] text-[var(--muted-foreground)]">
          Bảo vệ chống dò mã: tối đa 5 lần nhập sai trong 15 phút.
        </p>
      </div>
    </main>
  );
}
