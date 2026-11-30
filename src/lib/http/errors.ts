export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "QUOTA_EXCEEDED"
  | "RATE_LIMITED"
  | "AI_UPSTREAM_UNAVAILABLE"
  | "INTERNAL_ERROR";

export const ERROR_HTTP_STATUS: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  QUOTA_EXCEEDED: 402,
  RATE_LIMITED: 429,
  AI_UPSTREAM_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
};

export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details: unknown;
  readonly headers?: Record<string, string>;
  readonly quota?: Record<string, unknown> | null;

  constructor(
    code: ErrorCode,
    message: string,
    options?: {
      details?: unknown;
      headers?: Record<string, string>;
      quota?: Record<string, unknown> | null;
      cause?: unknown;
    }
  ) {
    super(message, options?.cause ? { cause: options.cause } : undefined);
    this.name = "ApiError";
    this.code = code;
    this.status = ERROR_HTTP_STATUS[code];
    this.details = options?.details ?? null;
    this.headers = options?.headers;
    this.quota = options?.quota ?? null;
  }
}

export function validationError(
  message = "Dữ liệu đầu vào không hợp lệ.",
  details?: unknown
): ApiError {
  return new ApiError("VALIDATION_ERROR", message, { details });
}

export function unauthorizedError(
  message = "Bạn cần đăng nhập để tiếp tục."
): ApiError {
  return new ApiError("UNAUTHORIZED", message);
}

export function forbiddenError(
  message = "Bạn không có quyền thực hiện thao tác này."
): ApiError {
  return new ApiError("FORBIDDEN", message);
}

export function notFoundError(
  message = "Không tìm thấy tài nguyên yêu cầu."
): ApiError {
  return new ApiError("NOT_FOUND", message);
}

export function conflictError(
  message = "Dữ liệu bị trùng lặp hoặc xung đột trạng thái.",
  details?: unknown
): ApiError {
  return new ApiError("CONFLICT", message, { details });
}

export function rateLimitedError(
  message = "Bạn đang gửi yêu cầu quá nhanh. Vui lòng thử lại sau.",
  retryAfterSeconds = 60
): ApiError {
  return new ApiError("RATE_LIMITED", message, {
    headers: { "Retry-After": String(retryAfterSeconds) },
  });
}

export function quotaExceededError(
  message = "Bạn đã dùng hết hạn mức AI trong kỳ hiện tại. Vui lòng nâng cấp gói hoặc gắn khóa BYOK Gemini trong Cài đặt.",
  quota?: Record<string, unknown> | null
): ApiError {
  return new ApiError("QUOTA_EXCEEDED", message, {
    details: quota ?? null,
    quota: quota ?? null,
  });
}

export function aiUpstreamError(
  message = "Hệ thống AI đang quá tải tạm thời. Các tính năng lịch học & dữ liệu vẫn hoạt động bình thường — vui lòng thử lại sau ít giây."
): ApiError {
  return new ApiError("AI_UPSTREAM_UNAVAILABLE", message);
}
