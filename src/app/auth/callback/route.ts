import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { getPgDb } from "@/db/pg";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  ensureUserAndDefaultWorkspace,
  extractAuthUserProfile,
} from "@/server/auth/bootstrap";
import {
  ACTIVE_WORKSPACE_COOKIE,
  buildWorkspaceCookieOptions,
  sanitizeRedirectPath,
} from "@/server/auth/workspace-context";
import { getOrCreateRequestId } from "@/lib/http/response";
import { logEvent } from "@/server/logger";

const ALLOWED_OTP_TYPES = new Set<EmailOtpType>([
  "email",
  "magiclink",
  "signup",
  "recovery",
]);

export async function GET(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const otpType = url.searchParams.get("type") as EmailOtpType | null;
  const nextPath = sanitizeRedirectPath(url.searchParams.get("next"));

  const failRedirect = (reason: string) => {
    const loginUrl = new URL("/login", url.origin);
    loginUrl.searchParams.set("error", reason);
    const res = NextResponse.redirect(loginUrl);
    res.headers.set("x-request-id", requestId);
    return res;
  };

  try {
    const supabase = await createSupabaseServerClient();

    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        logEvent({
          level: "warn",
          requestId,
          route: "/auth/callback",
          status: 401,
          errorCode: "OAUTH_EXCHANGE_FAILED",
          latencyMs: Date.now() - startedAtMs,
        });
        return failRedirect("oauth_failed");
      }
    } else if (tokenHash && otpType && ALLOWED_OTP_TYPES.has(otpType)) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: otpType,
      });
      if (error) {
        logEvent({
          level: "warn",
          requestId,
          route: "/auth/callback",
          status: 401,
          errorCode: "OTP_LINK_INVALID",
          latencyMs: Date.now() - startedAtMs,
        });
        return failRedirect("otp_invalid");
      }
    } else {
      return failRedirect("missing_code");
    }

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return failRedirect("session_invalid");
    }

    const { defaultWorkspace } = await ensureUserAndDefaultWorkspace(
      getPgDb(),
      extractAuthUserProfile(user)
    );

    logEvent({
      level: "info",
      requestId,
      route: "/auth/callback",
      userId: user.id,
      workspaceId: defaultWorkspace.id,
      status: 302,
      latencyMs: Date.now() - startedAtMs,
    });

    const response = NextResponse.redirect(new URL(nextPath, url.origin));
    response.headers.set("x-request-id", requestId);
    response.cookies.set(
      ACTIVE_WORKSPACE_COOKIE,
      defaultWorkspace.id,
      buildWorkspaceCookieOptions()
    );
    return response;
  } catch {
    logEvent({
      level: "error",
      requestId,
      route: "/auth/callback",
      status: 500,
      errorCode: "INTERNAL_ERROR",
      latencyMs: Date.now() - startedAtMs,
    });
    return failRedirect("callback_error");
  }
}
