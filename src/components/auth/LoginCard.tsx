"use client";

import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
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

type AuthMode = "password" | "otp";
type PasswordAction = "signin" | "signup" | "forgot";

export function LoginCard({ initialError, nextPath = "/" }: LoginCardProps) {
  const [authMode, setAuthMode] = useState<AuthMode>("password");
  const [passwordAction, setPasswordAction] = useState<PasswordAction>("signin");
  const [otpStep, setOtpStep] = useState<"email" | "otp">("email");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState("");

  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [loadingSubmit, setLoadingSubmit] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    initialError ? ERROR_MESSAGES[initialError] ?? "Đăng nhập thất bại." : null
  );
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const busy = loadingGoogle || loadingSubmit;

  function resetAlerts() {
    setErrorMessage(null);
    setInfoMessage(null);
  }

  async function handleGoogleLogin() {
    resetAlerts();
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
              "Đăng nhập bằng Google hiện đang tạm tắt. Bạn có thể đăng nhập ngay bằng Email & Mật khẩu bên dưới."
            );
            setLoadingGoogle(false);
            return;
          }
        }
      } catch {
        // Continue with standard OAuth flow on transient preflight error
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

  async function handlePasswordSubmit(e: FormEvent) {
    e.preventDefault();
    resetAlerts();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setErrorMessage("Vui lòng nhập địa chỉ email hợp lệ.");
      return;
    }

    if (passwordAction === "forgot") {
      setLoadingSubmit(true);
      try {
        await apiFetch("/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: trimmedEmail }),
        });
        setInfoMessage(
          "Nếu email này đã đăng ký, chúng tôi đã gửi hướng dẫn khôi phục mật khẩu vào hộp thư của bạn. Bạn cũng có thể dùng tab Email OTP để đăng nhập ngay."
        );
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Không thể gửi yêu cầu khôi phục mật khẩu lúc này."
        );
      } finally {
        setLoadingSubmit(false);
      }
      return;
    }

    if (password.length < 6) {
      setErrorMessage("Mật khẩu cần có ít nhất 6 ký tự.");
      return;
    }

    setLoadingSubmit(true);

    try {
      if (passwordAction === "signin") {
        await apiFetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: trimmedEmail,
            password,
          }),
        });
        window.location.assign(nextPath);
        return;
      }

      const data = await apiFetch<{
        signedIn: boolean;
        requiresEmailConfirmation: boolean;
      }>("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: trimmedEmail,
          password,
          fullName: fullName.trim() || undefined,
          next: nextPath,
        }),
      });

      if (data.signedIn) {
        window.location.assign(nextPath);
        return;
      }

      setInfoMessage(
        "Đã tạo tài khoản thành công. Vui lòng kiểm tra hộp thư để xác nhận email trước khi đăng nhập."
      );
      setPasswordAction("signin");
      setLoadingSubmit(false);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : passwordAction === "signin"
          ? "Đăng nhập thất bại. Vui lòng kiểm tra lại email và mật khẩu."
          : "Không thể tạo tài khoản. Vui lòng thử lại."
      );
      setLoadingSubmit(false);
    }
  }

  async function handleSendOtp(e: FormEvent) {
    e.preventDefault();
    resetAlerts();
    setLoadingSubmit(true);

    try {
      await apiFetch("/api/auth/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), next: nextPath }),
      });

      setOtpStep("otp");
      setInfoMessage(
        "Đã gửi email xác thực. Hãy mở hộp thư bấm trực tiếp liên kết “Sign in” (mở bằng Chrome/Safari), hoặc nhập mã 6 chữ số bên dưới nếu email có kèm mã."
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Không thể gửi mã OTP. Vui lòng thử lại."
      );
    } finally {
      setLoadingSubmit(false);
    }
  }

  async function handleVerifyOtp(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setLoadingSubmit(true);

    try {
      await apiFetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), token: otp.trim() }),
      });

      window.location.assign(nextPath);
      return;
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Mã OTP không hợp lệ hoặc đã hết hạn."
      );
      setLoadingSubmit(false);
    }
  }

  return (
    <div className="w-full rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-lg shadow-black/[0.03] sm:p-7 dark:shadow-black/30">
      <div className="mb-5">
        <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-text)]">
          <Sparkles className="h-3 w-3" />
          Workspace đồng bộ đám mây
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[var(--foreground)]">
          {authMode === "password" && passwordAction === "signup"
            ? `Tạo tài khoản ${BRAND_CONFIG.appName}`
            : authMode === "password" && passwordAction === "forgot"
            ? "Khôi phục mật khẩu"
            : `Đăng nhập ${BRAND_CONFIG.appName}`}
        </h1>
        <p className="mt-1 text-xs leading-relaxed text-[var(--muted-foreground)]">
          Đồng bộ lịch trình, minh chứng &amp; tiến độ an toàn đa thiết bị
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs leading-relaxed text-rose-700 sm:text-sm dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300"
        >
          {errorMessage}
        </div>
      )}

      {infoMessage && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-800 sm:text-sm dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{infoMessage}</span>
        </div>
      )}

      {/* Mode Switcher: Password (Default, Instant) vs Email OTP */}
      <div className="mb-4 grid grid-cols-2 rounded-xl border border-[var(--border)] bg-[var(--muted)] p-1 text-xs font-semibold">
        <button
          type="button"
          onClick={() => {
            setAuthMode("password");
            resetAlerts();
          }}
          className={`rounded-lg py-1.5 transition ${
            authMode === "password"
              ? "border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-2xs"
              : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          }`}
        >
          Tài khoản &amp; Mật khẩu
        </button>
        <button
          type="button"
          onClick={() => {
            setAuthMode("otp");
            resetAlerts();
          }}
          className={`rounded-lg py-1.5 transition ${
            authMode === "otp"
              ? "border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-2xs"
              : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          }`}
        >
          Email OTP
        </button>
      </div>

      {authMode === "password" ? (
        <form onSubmit={handlePasswordSubmit} noValidate className="space-y-3.5">
          {passwordAction === "signup" && (
            <div>
              <label
                htmlFor="login-fullname"
                className="mb-1.5 block text-xs font-semibold text-[var(--foreground)]/85"
              >
                Họ và tên (tùy chọn)
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
                <input
                  id="login-fullname"
                  type="text"
                  autoComplete="name"
                  placeholder="Nguyễn Văn A"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] py-2.5 pl-9 pr-3 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)]/70 outline-none transition focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--ring)]"
                />
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="login-email-password"
              className="mb-1.5 block text-xs font-semibold text-[var(--foreground)]/85"
            >
              Địa chỉ Email
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
              <input
                id="login-email-password"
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

          {passwordAction !== "forgot" && (
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-[var(--foreground)]/85"
                >
                  Mật khẩu
                </label>
                {passwordAction === "signin" && (
                  <button
                    type="button"
                    onClick={() => {
                      setPasswordAction("forgot");
                      resetAlerts();
                    }}
                    className="text-xs font-medium text-[var(--accent-text)] hover:underline"
                  >
                    Quên mật khẩu?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete={
                    passwordAction === "signin"
                      ? "current-password"
                      : "new-password"
                  }
                  placeholder="Ít nhất 6 ký tự"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] py-2.5 pl-9 pr-10 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)]/70 outline-none transition focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--ring)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Ẩn ký tự mật khẩu" : "Hiện ký tự mật khẩu"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] shadow-xs transition hover:opacity-92 disabled:cursor-not-allowed disabled:opacity-60"
            style={{ backgroundColor: "var(--primary)" }}
          >
            {loadingSubmit ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <span>
                  {passwordAction === "signin"
                    ? "Đăng nhập"
                    : passwordAction === "forgot"
                    ? "Gửi liên kết đặt lại mật khẩu"
                    : "Tạo tài khoản mới"}
                </span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>

          <div className="text-center text-xs text-[var(--muted-foreground)]">
            {passwordAction === "signin" ? (
              <>
                Chưa có tài khoản?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setPasswordAction("signup");
                    resetAlerts();
                  }}
                  className="font-semibold text-[var(--accent-text)] hover:underline"
                >
                  Đăng ký ngay
                </button>
              </>
            ) : (
              <>
                {passwordAction === "forgot" ? "Nhớ mật khẩu rồi? " : "Đã có tài khoản? "}
                <button
                  type="button"
                  onClick={() => {
                    setPasswordAction("signin");
                    resetAlerts();
                  }}
                  className="font-semibold text-[var(--accent-text)] hover:underline"
                >
                  Quay lại đăng nhập
                </button>
              </>
            )}
          </div>
        </form>
      ) : otpStep === "email" ? (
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
            disabled={busy || !email.trim()}
            className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] shadow-xs transition hover:opacity-92 disabled:cursor-not-allowed disabled:opacity-60"
            style={{ backgroundColor: "var(--primary)" }}
          >
            {loadingSubmit ? (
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
                  setOtpStep("email");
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
                placeholder="Nhập mã 6 chữ số (nếu có)"
                value={otp}
                onChange={(e) =>
                  setOtp(e.target.value.replace(/\D/g, "").slice(0, 8))
                }
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] py-2.5 pl-9 pr-3 font-mono text-sm tracking-[0.2em] tabular-nums text-[var(--foreground)] outline-none transition focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--ring)]"
              />
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--muted-foreground)]">
              Nếu email chỉ có liên kết <strong>Sign in</strong>, hãy bấm trực tiếp vào đó bằng Chrome/Safari.
            </p>
          </div>

          <button
            type="submit"
            disabled={busy || otp.length < 6}
            className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] shadow-xs transition hover:opacity-92 disabled:cursor-not-allowed disabled:opacity-60"
            style={{ backgroundColor: "var(--primary)" }}
          >
            {loadingSubmit ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <span>Xác nhận &amp; Vào Workspace</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>
      )}

      <div className="my-5 flex items-center gap-3">
        <div className="h-px flex-1 bg-[var(--border)]" />
        <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
          hoặc
        </span>
        <div className="h-px flex-1 bg-[var(--border)]" />
      </div>

      <button
        type="button"
        onClick={handleGoogleLogin}
        disabled={busy}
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

      <div className="mt-5 flex items-center justify-center gap-1.5 text-xs text-[var(--muted-foreground)]">
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
        <span>Đăng nhập bảo mật · Dữ liệu cá nhân được tách biệt hoàn toàn</span>
      </div>
    </div>
  );
}
