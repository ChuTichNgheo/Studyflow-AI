"use client";

import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { BRAND_CONFIG } from "@/config/brand";
import { apiFetch } from "@/lib/http/api-client";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { getSupabasePublicEnv } from "@/lib/supabase/env";

interface LoginCardProps {
  initialError?: string;
  nextPath?: string;
}

const ERROR_MESSAGES: Record<string, string> = {
  oauth_failed: "Đăng nhập Google không thành công. Vui lòng thử lại.",
  otp_invalid: "Liên kết hoặc mã xác thực đã hết hạn. Vui lòng yêu cầu mã mới.",
  missing_code: "Thiếu mã xác thực từ nhà cung cấp đăng nhập.",
  session_invalid: "Không thể xác minh phiên đăng nhập. Vui lòng đăng nhập lại.",
  callback_error: "Có lỗi xảy ra khi hoàn tất đăng nhập. Vui lòng thử lại.",
};

export function LoginCard({ initialError, nextPath = "/" }: LoginCardProps) {
  const [step, setStep] = useState<"email" | "otp">("email");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [loadingOtp, setLoadingOtp] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    initialError ? ERROR_MESSAGES[initialError] ?? "Đăng nhập thất bại." : null
  );
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  async function handleGoogleLogin() {
    setErrorMessage(null);
    setInfoMessage(null);
    setLoadingGoogle(true);
    try {
      const { url, anonKey } = getSupabasePublicEnv();
      try {
        const settingsRes = await fetch(`${url}/auth/v1/settings`, {
          headers: { apikey: anonKey },
        });
        if (settingsRes.ok) {
          const settings = (await settingsRes.json()) as {
            external?: { google?: boolean };
          };
          if (settings.external?.google === false) {
            setErrorMessage(
              "Đăng nhập Google chưa được bật trên Supabase (Authentication → Providers → Google). Bạn hãy dùng Email OTP bên dưới hoặc bật Google Provider."
            );
            setLoadingGoogle(false);
            return;
          }
        }
      } catch {
        // If preflight check fails transiently, continue with standard OAuth flow
      }

      const supabase = createSupabaseBrowserClient();
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
          queryParams: {
            access_type: "offline",
            prompt: "select_account",
          },
        },
      });
      if (error) {
        setErrorMessage("Không thể khởi tạo đăng nhập Google. Vui lòng thử lại.");
        setLoadingGoogle(false);
      }
    } catch {
      setErrorMessage("Chưa cấu hình đầy đủ Supabase Auth trên môi trường này.");
      setLoadingGoogle(false);
    }
  }

  async function handleSendOtp(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);
    setLoadingOtp(true);

    try {
      await apiFetch("/api/auth/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), next: nextPath }),
      });

      setStep("otp");
      setInfoMessage(
        "Đã gửi mã xác thực 6 chữ số (hoặc liên kết đăng nhập) tới email của bạn."
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Không thể gửi mã OTP. Vui lòng thử lại."
      );
    } finally {
      setLoadingOtp(false);
    }
  }

  async function handleVerifyOtp(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setLoadingOtp(true);

    try {
      await apiFetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), token: otp.trim() }),
      });

      // Full navigation ensures fresh HttpOnly auth + workspace cookies are sent cleanly to SSR
      window.location.assign(nextPath);
      return;
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Mã OTP không hợp lệ hoặc đã hết hạn."
      );
      setLoadingOtp(false);
    }
  }

  return (
    <div className="w-full rounded-2xl border border-[var(--border)] bg-[var(--card)] p-7 shadow-lg shadow-black/[0.03] dark:shadow-black/30">
      <div className="mb-6">
        <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-text)]">
          <Sparkles className="h-3 w-3" />
          Workspace đồng bộ đám mây
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[var(--foreground)]">
          Đăng nhập {BRAND_CONFIG.appName}
        </h1>
        <p className="mt-1 text-xs leading-relaxed text-[var(--muted-foreground)]">
          Đồng bộ lịch học, minh chứng & tiến độ an toàn đa thiết bị
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300"
        >
          {errorMessage}
        </div>
      )}

      {infoMessage && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{infoMessage}</span>
        </div>
      )}

      <button
        type="button"
        onClick={handleGoogleLogin}
        disabled={loadingGoogle || loadingOtp}
        className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-2.5 text-sm font-semibold text-[var(--foreground)] transition hover:bg-[var(--muted)] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loadingGoogle ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
        )}
        <span>Tiếp tục với Google</span>
      </button>

      <div className="my-5 flex items-center gap-3">
        <div className="h-px flex-1 bg-[var(--border)]" />
        <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
          hoặc Email OTP
        </span>
        <div className="h-px flex-1 bg-[var(--border)]" />
      </div>

      {step === "email" ? (
        <form onSubmit={handleSendOtp} className="space-y-3.5">
          <div>
            <label
              htmlFor="login-email"
              className="mb-1.5 block text-xs font-semibold text-[var(--foreground)]/85"
            >
              Địa chỉ Email
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                placeholder="ban@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] py-2.5 pl-9 pr-3 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)]/70 outline-none transition focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--ring)]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loadingOtp || loadingGoogle || !email.trim()}
            className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] shadow-xs transition hover:opacity-92 disabled:cursor-not-allowed disabled:opacity-60"
            style={{ backgroundColor: "var(--primary)" }}
          >
            {loadingOtp ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <span>Gửi mã OTP qua Email</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="space-y-3.5">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="login-otp"
                className="text-xs font-semibold text-[var(--foreground)]/85"
              >
                Mã OTP gửi tới {email}
              </label>
              <button
                type="button"
                onClick={() => {
                  setStep("email");
                  setOtp("");
                  setErrorMessage(null);
                }}
                className="text-xs font-medium text-[var(--accent-text)] hover:underline"
              >
                Đổi email
              </button>
            </div>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
              <input
                id="login-otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                placeholder="Nhập mã 6 chữ số"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 8))}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] py-2.5 pl-9 pr-3 font-mono text-sm tracking-[0.2em] tabular-nums text-[var(--foreground)] outline-none transition focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--ring)]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loadingOtp || otp.length < 6}
            className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] shadow-xs transition hover:opacity-92 disabled:cursor-not-allowed disabled:opacity-60"
            style={{ backgroundColor: "var(--primary)" }}
          >
            {loadingOtp ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <span>Xác nhận & Vào Workspace</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>
      )}

      <div className="mt-6 flex items-center justify-center gap-1.5 text-xs text-[var(--muted-foreground)]">
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
        <span>Bảo vệ bởi Supabase Auth + Cô lập dữ liệu Multi-Tenant</span>
      </div>
    </div>
  );
}
