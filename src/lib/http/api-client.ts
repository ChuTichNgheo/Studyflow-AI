import type { ErrorCode } from "./errors";

export interface ApiSuccessEnvelope<T> {
  ok: true;
  data: T;
  meta: {
    requestId: string;
    pagination: Record<string, unknown> | null;
    quota: Record<string, unknown> | null;
  };
}

export interface ApiErrorEnvelope {
  ok: false;
  error: {
    code: ErrorCode | string;
    message: string;
    details: unknown;
    requestId: string;
  };
  meta?: {
    requestId?: string;
    quota?: Record<string, unknown> | null;
  };
}

export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: unknown;
  readonly quota: Record<string, unknown> | null;
  readonly requestId: string | null;

  constructor(
    message: string,
    options: {
      code?: string;
      status: number;
      details?: unknown;
      quota?: Record<string, unknown> | null;
      requestId?: string | null;
    }
  ) {
    super(message);
    this.name = "ApiClientError";
    this.code = options.code ?? "INTERNAL_ERROR";
    this.status = options.status;
    this.details = options.details ?? null;
    this.quota = options.quota ?? null;
    this.requestId = options.requestId ?? null;
  }
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSuccessEnvelope<T>(value: unknown): value is ApiSuccessEnvelope<T> {
  return (
    isObjectRecord(value) &&
    value.ok === true &&
    "data" in value &&
    isObjectRecord(value.meta)
  );
}

function isErrorEnvelope(value: unknown): value is ApiErrorEnvelope {
  return (
    isObjectRecord(value) &&
    value.ok === false &&
    isObjectRecord(value.error) &&
    typeof value.error.message === "string"
  );
}

/**
 * Parses a standard v2 API response envelope (`{ ok: true, data, meta }` or `{ ok: false, error }`)
 * per API_CONTRACTS.md §1, with safe fallback for non-JSON error bodies.
 */
export async function parseApiEnvelope<T>(
  res: Response,
  fallbackErrorMessage = "Yêu cầu không thành công. Vui lòng thử lại."
): Promise<T> {
  const headerRequestId = res.headers.get("x-request-id");
  let body: unknown = null;

  try {
    body = await res.json();
  } catch {
    body = null;
  }

  if (isErrorEnvelope(body)) {
    const metaQuota =
      isObjectRecord(body.meta) && isObjectRecord(body.meta.quota)
        ? body.meta.quota
        : null;
    throw new ApiClientError(body.error.message || fallbackErrorMessage, {
      code: body.error.code,
      status: res.status,
      details: body.error.details,
      quota: metaQuota,
      requestId: body.error.requestId || headerRequestId,
    });
  }

  if (!res.ok) {
    const legacyMsg =
      isObjectRecord(body) && typeof body.error === "string"
        ? body.error
        : fallbackErrorMessage;
    throw new ApiClientError(legacyMsg, {
      code: res.status === 401 ? "UNAUTHORIZED" : "INTERNAL_ERROR",
      status: res.status,
      details: isObjectRecord(body) ? (body.details ?? null) : null,
      requestId: headerRequestId,
    });
  }

  if (isSuccessEnvelope<T>(body)) {
    return body.data;
  }

  // Fallback for legacy un-migrated endpoints during v1 -> v2 transition
  return body as T;
}

/**
 * Standard client fetch helper enforcing `res.ok` + `body.ok` verification.
 */
export async function apiFetch<T>(
  input: string | URL,
  init?: RequestInit & { fallbackErrorMessage?: string }
): Promise<T> {
  const { fallbackErrorMessage, ...fetchInit } = init ?? {};
  const res = await fetch(input, fetchInit);
  return parseApiEnvelope<T>(res, fallbackErrorMessage);
}
