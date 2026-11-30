import { z } from "zod";
import { getPgDb } from "@/db/pg";
import {
  getPublicCvUnlockCookieName,
  PUBLIC_CV_PIN_UNLOCK_TTL_SECONDS,
  signPublicCvUnlockToken,
  verifyPinScrypt,
} from "@/lib/crypto/pin";
import {
  ApiError,
  notFoundError,
  rateLimitedError,
  validationError,
} from "@/lib/http/errors";
import { parseJsonBody } from "@/lib/http/request";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { logEvent } from "@/server/logger";
import { findPublicProfileWithWorkspaceBySlug } from "@/server/repositories/public-profiles.repository";
import { PUBLIC_SLUG_REGEX } from "@/server/services/public-portfolio.service";
import {
  assertPublicPinAttemptAllowed,
  clearPublicPinAttempts,
  extractClientIp,
  recordFailedPublicPinAttempt,
} from "@/server/services/rate-limit.service";

const ROUTE = "/api/public/cv/[slug]/unlock";

const unlockBodySchema = z
  .object({
    pin: z.string().trim().min(1, "Vui lòng nhập mã PIN.").max(24),
  })
  .strict();

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();

  try {
    const { slug: rawSlug } = await context.params;
    const slug = rawSlug.trim().toLowerCase();
    if (!PUBLIC_SLUG_REGEX.test(slug)) {
      throw notFoundError("Không tìm thấy hồ sơ công khai.");
    }

    const clientIp = extractClientIp(request);
    assertPublicPinAttemptAllowed(slug, clientIp);

    const body = await parseJsonBody(request);
    const parsed = unlockBodySchema.safeParse(body);
    if (!parsed.success) {
      throw validationError("Mã PIN không hợp lệ.", parsed.error.flatten());
    }

    const found = await findPublicProfileWithWorkspaceBySlug(getPgDb(), slug);
    if (
      !found ||
      found.profile.visibility === "private" ||
      (found.profile.expiresAt &&
        found.profile.expiresAt.getTime() <= Date.now())
    ) {
      throw notFoundError("Không tìm thấy hồ sơ công khai hoặc liên kết đã hết hạn.");
    }

    const { profile } = found;
    if (!profile.pinEnabled || !profile.pinHash) {
      return okResponse(
        { unlocked: true },
        {
          requestId,
          headers: { "X-Robots-Tag": "noindex, nofollow" },
        }
      );
    }

    const isValid = await verifyPinScrypt(parsed.data.pin, profile.pinHash);
    if (!isValid) {
      const attempt = recordFailedPublicPinAttempt(slug, clientIp);
      if (attempt.locked) {
        throw rateLimitedError(
          `Bạn đã nhập sai mã PIN 5 lần. Vui lòng thử lại sau ${Math.ceil(
            attempt.retryAfterSeconds / 60
          )} phút.`,
          attempt.retryAfterSeconds
        );
      }

      throw new ApiError(
        "UNAUTHORIZED",
        `Mã PIN không chính xác. Bạn còn ${attempt.remainingAttempts} lần thử.`,
        {
          details: { remainingAttempts: attempt.remainingAttempts },
        }
      );
    }

    clearPublicPinAttempts(slug, clientIp);

    const token = signPublicCvUnlockToken({
      slug: profile.slug,
      pinHash: profile.pinHash,
      ttlSeconds: PUBLIC_CV_PIN_UNLOCK_TTL_SECONDS,
    });
    const cookieName = getPublicCvUnlockCookieName(profile.slug);

    const response = okResponse(
      { unlocked: true },
      {
        requestId,
        headers: { "X-Robots-Tag": "noindex, nofollow" },
      }
    );

    response.cookies.set(cookieName, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: PUBLIC_CV_PIN_UNLOCK_TTL_SECONDS,
    });

    logEvent({
      level: "info",
      requestId,
      route: `POST ${ROUTE}`,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    return response;
  } catch (error) {
    const res = errorResponse(error, {
      requestId,
      route: `POST ${ROUTE}`,
      startedAtMs,
    });
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }
}
