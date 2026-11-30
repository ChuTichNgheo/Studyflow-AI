import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { ApiError, type ErrorCode } from "./errors";
import { logEvent } from "@/server/logger";

const SAFE_REQUEST_ID_RE = /^[a-zA-Z0-9._-]{8,64}$/;

export function getOrCreateRequestId(req?: Request): string {
  const incoming = req?.headers.get("x-request-id")?.trim();
  if (incoming && SAFE_REQUEST_ID_RE.test(incoming)) {
    return incoming;
  }
  return crypto.randomUUID();
}

export interface OkResponseMeta {
  pagination?: Record<string, unknown> | null;
  quota?: Record<string, unknown> | null;
}

export function okResponse<T>(
  data: T,
  options?: {
    status?: number;
    requestId?: string;
    meta?: OkResponseMeta;
    headers?: Record<string, string>;
  }
): NextResponse {
  const requestId = options?.requestId ?? crypto.randomUUID();
  const res = NextResponse.json(
    {
      ok: true,
      data,
      meta: {
        requestId,
        pagination: options?.meta?.pagination ?? null,
        quota: options?.meta?.quota ?? null,
      },
    },
    { status: options?.status ?? 200 }
  );

  res.headers.set("x-request-id", requestId);
  if (options?.headers) {
    for (const [k, v] of Object.entries(options.headers)) {
      res.headers.set(k, v);
    }
  }
  return res;
}

export function errorResponse(
  err: unknown,
  options?: {
    requestId?: string;
    route?: string;
    userId?: string;
    workspaceId?: string;
    startedAtMs?: number;
  }
): NextResponse {
  const requestId = options?.requestId ?? crypto.randomUUID();
  const latencyMs = options?.startedAtMs
    ? Math.max(0, Date.now() - options.startedAtMs)
    : undefined;

  let code: ErrorCode = "INTERNAL_ERROR";
  let status = 500;
  let message = "Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.";
  let details: unknown = null;
  let quota: Record<string, unknown> | null = null;
  let extraHeaders: Record<string, string> | undefined;

  if (err instanceof ApiError) {
    code = err.code;
    status = err.status;
    message = err.message;
    details = err.details;
    quota = err.quota ?? null;
    extraHeaders = err.headers;
  } else if (err instanceof ZodError) {
    code = "VALIDATION_ERROR";
    status = 400;
    message = "Dữ liệu đầu vào không hợp lệ.";
    details = err.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
  }

  logEvent({
    level: status >= 500 ? "error" : "warn",
    requestId,
    route: options?.route ?? "unknown",
    userId: options?.userId,
    workspaceId: options?.workspaceId,
    latencyMs,
    status,
    errorCode: code,
  });

  const res = NextResponse.json(
    {
      ok: false,
      error: {
        code,
        message,
        details,
        requestId,
      },
      ...(quota ? { meta: { requestId, quota } } : {}),
    },
    { status }
  );

  res.headers.set("x-request-id", requestId);
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.headers.set(k, v);
    }
  }
  return res;
}
