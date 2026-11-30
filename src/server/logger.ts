export type LogLevel = "info" | "warn" | "error";

export interface StructuredLogEvent {
  level: LogLevel;
  requestId: string;
  route: string;
  userId?: string;
  workspaceId?: string;
  latencyMs?: number;
  status?: number;
  modelId?: string;
  fallbackUsed?: boolean;
  errorCode?: string;
  message?: string;
}

/**
 * Structured single-line JSON logger compliant with API_CONTRACTS.md §5.
 * Never accepts or prints secrets, tokens, emails, cookies, or raw SQL errors.
 */
export function logEvent(event: StructuredLogEvent): void {
  const payload = {
    ts: new Date().toISOString(),
    level: event.level,
    requestId: event.requestId,
    route: event.route,
    ...(event.userId ? { userId: event.userId } : {}),
    ...(event.workspaceId ? { workspaceId: event.workspaceId } : {}),
    ...(typeof event.latencyMs === "number" ? { latencyMs: event.latencyMs } : {}),
    ...(typeof event.status === "number" ? { status: event.status } : {}),
    ...(event.modelId ? { modelId: event.modelId } : {}),
    ...(typeof event.fallbackUsed === "boolean"
      ? { fallbackUsed: event.fallbackUsed }
      : {}),
    ...(event.errorCode ? { errorCode: event.errorCode } : {}),
    ...(event.message ? { message: event.message } : {}),
  };

  const line = JSON.stringify(payload);
  if (event.level === "error") {
    console.error(line);
  } else if (event.level === "warn") {
    console.warn(line);
  } else {
    console.info(line);
  }
}
