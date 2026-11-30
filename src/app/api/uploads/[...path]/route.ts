import { NextResponse } from "next/server";
import { getPgDb } from "@/db/pg";
import { notFoundError } from "@/lib/http/errors";
import { errorResponse, getOrCreateRequestId } from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import { readWorkspaceAssetForUser } from "@/server/services/media.service";

const ROUTE = "/api/uploads/[...path]";

export async function GET(
  request: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  let userId: string | undefined;
  let workspaceId: string | undefined;

  try {
    const ctx = await requireWorkspaceContext(request);
    userId = ctx.userId;
    workspaceId = ctx.workspaceId;

    const { path: segments } = await context.params;
    const asset = await readWorkspaceAssetForUser(getPgDb(), ctx, segments);

    if (!asset) {
      throw notFoundError("Không tìm thấy tệp phương tiện yêu cầu.");
    }

    logEvent({
      level: "info",
      requestId,
      route: `GET ${ROUTE}`,
      userId,
      workspaceId,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    const bodyBytes = new Uint8Array(asset.bytes);

    const headers: Record<string, string> = {
      "Content-Type": asset.contentType,
      "Content-Length": String(bodyBytes.byteLength),
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Disposition": "inline",
      "x-request-id": requestId,
    };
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
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}
