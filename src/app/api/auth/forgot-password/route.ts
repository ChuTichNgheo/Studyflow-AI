import { z } from "zod";
import { ApiError } from "@/lib/http/errors";
import { parseJsonBody } from "@/lib/http/request";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const forgotPasswordSchema = z
  .object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Vui lòng nhập địa chỉ email hợp lệ.")
      .max(254),
  })
  .strict();

export async function POST(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);

  try {
    const body = await parseJsonBody(request);
    const parsed = forgotPasswordSchema.parse(body);

    const origin = (
      process.env.NEXT_PUBLIC_APP_URL?.trim() || new URL(request.url).origin
    ).replace(/\/+$/, "");

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.email, {
      redirectTo: `${origin}/auth/callback?next=/`,
    });

    if (error) {
      if (error.status === 429 || error.code === "over_email_send_rate_limit") {
        throw new ApiError(
          "RATE_LIMITED",
          "Bạn vừa gửi yêu cầu quá nhanh. Vui lòng thử lại sau ít phút hoặc đăng nhập bằng Email OTP."
        );
      }
      // Do not reveal whether the email exists (anti-enumeration)
      return okResponse({ sent: true }, { requestId });
    }

    return okResponse({ sent: true }, { requestId });
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "POST /api/auth/forgot-password",
      startedAtMs,
    });
  }
}
