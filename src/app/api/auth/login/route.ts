import { z } from "zod";
import { getPgDb } from "@/db/pg";
import { ApiError, unauthorizedError } from "@/lib/http/errors";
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
} from "@/server/auth/workspace-context";

const passwordLoginSchema = z
  .object({
    email: z.string().trim().toLowerCase().email("Email không hợp lệ.").max(254),
    password: z
      .string()
      .min(6, "Mật khẩu cần ít nhất 6 ký tự.")
      .max(128, "Mật khẩu tối đa 128 ký tự."),
  })
  .strict();

export async function POST(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);

  try {
    const body = await request.json();
    const parsed = passwordLoginSchema.parse(body);

    const supabase = await createSupabaseServerClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: parsed.email,
      password: parsed.password,
    });

    if (signInError) {
      const lower = signInError.message.toLowerCase();
      if (lower.includes("email not confirmed")) {
        throw new ApiError(
          "UNAUTHORIZED",
          "Tài khoản chưa được xác nhận email. Vui lòng kiểm tra hộp thư hoặc bật Auto Confirm trong Supabase Auth."
        );
      }
      if (signInError.status === 429) {
        throw new ApiError(
          "RATE_LIMITED",
          "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng đợi ít phút rồi thử lại."
        );
      }
      throw new ApiError(
        "UNAUTHORIZED",
        "Email hoặc mật khẩu không chính xác."
      );
    }

    // Always verify session authenticity with getUser() on server boundary
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      throw unauthorizedError();
    }

    const { user: appUser, defaultWorkspace, bootstrapped } =
      await ensureUserAndDefaultWorkspace(
        getPgDb(),
        extractAuthUserProfile(user)
      );

    const res = okResponse(
      {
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
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "POST /api/auth/login",
      startedAtMs,
    });
  }
}
