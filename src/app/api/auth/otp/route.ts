import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ApiError } from "@/lib/http/errors";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { sanitizeRedirectPath } from "@/server/auth/workspace-context";

const sendOtpSchema = z
  .object({
    email: z.string().trim().toLowerCase().email("Email không hợp lệ.").max(254),
    next: z.string().max(200).optional(),
  })
  .strict();

export async function POST(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);

  try {
    const body = await request.json();
    const parsed = sendOtpSchema.parse(body);

    const origin = (
      process.env.NEXT_PUBLIC_APP_URL?.trim() || new URL(request.url).origin
    ).replace(/\/+$/, "");
    const nextPath = sanitizeRedirectPath(parsed.next);
    const emailRedirectTo = `${origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signInWithOtp({
      email: parsed.email,
      options: {
        emailRedirectTo,
        shouldCreateUser: true,
      },
    });

    if (error) {
      if (error.status === 429 || error.code === "over_email_send_rate_limit") {
        throw new ApiError(
          "RATE_LIMITED",
          "Supabase đang giới hạn tần suất gửi email OTP (mặc định 2 email/giờ ở bản Free). Vui lòng đợi ít phút hoặc dùng Google OAuth / cấu hình Custom SMTP."
        );
      }
      throw new ApiError(
        "INTERNAL_ERROR",
        "Không thể gửi mã xác thực lúc này. Vui lòng thử lại sau."
      );
    }

    return okResponse({ sent: true }, { requestId });
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "POST /api/auth/otp",
      startedAtMs,
    });
  }
}
