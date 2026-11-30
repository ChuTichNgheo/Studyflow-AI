import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getPgDb } from "@/db/pg";
import { getPublicCvUnlockCookieName } from "@/lib/crypto/pin";
import { notFoundError } from "@/lib/http/errors";
import { errorResponse, getOrCreateRequestId } from "@/lib/http/response";
import { logEvent } from "@/server/logger";
import {
  PUBLIC_SLUG_REGEX,
  readPublicPortfolioAsset,
} from "@/server/services/public-portfolio.service";

const ROUTE = "/api/public/cv/[slug]/assets/[token]";

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string; token: string }> }
) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();

  try {
    const { slug: rawSlug, token } = await context.params;
    const slug = rawSlug.trim().toLowerCase();
    if (!PUBLIC_SLUG_REGEX.test(slug)) {
      throw notFoundError("Không tìm thấy tệp minh chứng.");
    }

    const cookieStore = await cookies();
    const unlockToken =
      cookieStore.get(getPublicCvUnlockCookieName(slug))?.value ?? null;

    const asset = await readPublicPortfolioAsset(
      getPgDb(),
      slug,
      token,
      unlockToken
    );

    if (!asset) {
      throw notFoundError("Không tìm thấy tệp minh chứng.");
    }

    logEvent({
      level: "info",
      requestId,
      route: `GET ${ROUTE}`,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    const bodyBytes = new Uint8Array(asset.bytes);
    const headers: Record<string, string> = {
      "Content-Type": asset.contentType,
      "Content-Length": String(bodyBytes.byteLength),
      "Cache-Control": asset.pinProtected
        ? "private, no-store"
        : "public, max-age=300, stale-while-revalidate=600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Disposition": "inline",
      "x-request-id": requestId,
    };

    if (asset.visibility === "unlisted" || asset.pinProtected) {
      headers["X-Robots-Tag"] = "noindex, nofollow";
    }
    if (asset.etag) {
      headers.ETag = asset.etag;
    }

    return new NextResponse(bodyBytes, {
      status: 200,
      headers,
    });
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `GET ${ROUTE}`,
      startedAtMs,
    });
  }
}
