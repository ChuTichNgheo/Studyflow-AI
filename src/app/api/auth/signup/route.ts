import { z } from "zod";
import { getPgDb } from "@/db/pg";
import { ApiError } from "@/lib/http/errors";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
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

const signupSchema = z
  .object({
    email: z.string().trim().toLowerCase().email("Email không hợp lệ.").max(254),
    password: z
      .string()
      .min(6, "Mật khẩu cần ít nhất 6 ký tự.")
      .max(128, "Mật khẩu tối đa 128 ký tự."),
    fullName: z.string().trim().max(120).optional(),
    next: z.string().max(200).optional(),
  })
  .strict();

export async function POST(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);

  try {
    const body = await request.json();
    const parsed = signupSchema.parse(body);

    const origin = (
      process.env.NEXT_PUBLIC_APP_URL?.trim() || new URL(request.url).origin
    ).replace(/\/+$/, "");
    const nextPath = sanitizeRedirectPath(parsed.next);
    const emailRedirectTo = `${origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;

    const supabase = await createSupabaseServerClient();
    const { data, error: signUpError } = await supabase.auth.signUp({
      email: parsed.email,
      password: parsed.password,
      options: {
        emailRedirectTo,
        data: parsed.fullName ? { full_name: parsed.fullName } : undefined,
      },
    });

    if (signUpError) {
      const lower = signUpError.message.toLowerCase();
      if (lower.includes("already registered") || lower.includes("already exists")) {
        throw new ApiError(
          "CONFLICT",
          "Email này đã tồn tại trong hệ thống. Vui lòng chuyển sang Đăng nhập."
        );
      }
      if (signUpError.status === 429 || signUpError.code === "over_email_send_rate_limit") {
        throw new ApiError(
          "RATE_LIMITED",
          "Supabase đang giới hạn tần suất gửi email xác nhận. Bạn có thể tắt Confirm Email trong Supabase Auth hoặc đợi ít phút."
        );
      }
      throw new ApiError(
        "VALIDATION_ERROR",
        "Không thể đăng ký tài khoản với thông tin này. Vui lòng kiểm tra lại."
      );
    }

    // If Supabase returned an authenticated session immediately (Confirm email disabled),
    // verify via getUser() and bootstrap the workspace right away.
    if (data.session) {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const { user: appUser, defaultWorkspace, bootstrapped } =
          await ensureUserAndDefaultWorkspace(
            getPgDb(),
            extractAuthUserProfile(user)
          );

        const res = okResponse(
          {
            signedIn: true,
            requiresEmailConfirmation: false,
            userId: appUser.id,
            workspaceId: defaultWorkspace.id,
            persona: defaultWorkspace.persona,
            plan: appUser.plan,
            bootstrapped,
          },
          { requestId }
        );

        res.cookies.set(
          ACTIVE_WORKSPACE_COOKIE,
          defaultWorkspace.id,
          buildWorkspaceCookieOptions()
        );
        return res;
      }
    }

    return okResponse(
      {
        signedIn: false,
        requiresEmailConfirmation: true,
      },
      { requestId }
    );
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "POST /api/auth/signup",
      startedAtMs,
    });
  }
}
