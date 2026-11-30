import { z } from "zod";
import { getPgDb } from "@/db/pg";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ApiError, unauthorizedError } from "@/lib/http/errors";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import {
  ensureUserAndDefaultWorkspace,
  extractAuthUserProfile,
} from "@/server/auth/bootstrap";
import {
  ACTIVE_WORKSPACE_COOKIE,
  buildWorkspaceCookieOptions,
} from "@/server/auth/workspace-context";

const verifyOtpSchema = z
  .object({
    email: z.string().trim().toLowerCase().email("Email không hợp lệ.").max(254),
    token: z
      .string()
      .trim()
      .regex(/^\d{6,8}$/, "Mã OTP gồm 6–8 chữ số."),
  })
  .strict();

export async function POST(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);

  try {
    const body = await request.json();
    const parsed = verifyOtpSchema.parse(body);

    const supabase = await createSupabaseServerClient();
    const { error: verifyError } = await supabase.auth.verifyOtp({
      email: parsed.email,
      token: parsed.token,
      type: "email",
    });

    if (verifyError) {
      throw new ApiError(
        "UNAUTHORIZED",
        "Mã OTP không đúng hoặc đã hết hạn."
      );
    }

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
      route: "POST /api/auth/verify-otp",
      startedAtMs,
    });
  }
}
