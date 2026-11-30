import { BRAND_CONFIG } from "@/config/brand";

const RESEND_API_URL = "https://api.resend.com/emails";
const DEFAULT_TIMEOUT_MS = 10_000;

export interface SendResendEmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey?: string;
}

export interface SendResendEmailResult {
  configured: boolean;
  sent: boolean;
  providerMessageId: string | null;
  statusCode: number | null;
  errorReason: string | null;
}

export interface SendResendEmailOptions {
  apiKey?: string;
  fromEmail?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export function isResendConfigured(apiKey?: string): boolean {
  const key = (apiKey ?? process.env.RESEND_API_KEY)?.trim();
  return Boolean(key && key.length >= 8);
}

export function getResendFromEmail(fromEmail?: string): string {
  const configured = (fromEmail ?? process.env.RESEND_FROM_EMAIL)?.trim();
  if (configured) return configured;
  return `${BRAND_CONFIG.appName} <${BRAND_CONFIG.supportEmail}>`;
}

function sanitizeIdempotencyKey(raw?: string): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  // Resend allows up to 256 chars for Idempotency-Key
  return trimmed.slice(0, 256);
}

/**
 * Thin, zero-dependency Resend REST client with AbortSignal timeout and
 * native `Idempotency-Key` header for defense-in-depth duplicate protection.
 * Never exposes API keys or recipient PII in returned error strings.
 */
export async function sendResendEmail(
  input: SendResendEmailInput,
  options?: SendResendEmailOptions
): Promise<SendResendEmailResult> {
  const apiKey = (options?.apiKey ?? process.env.RESEND_API_KEY)?.trim();
  if (!apiKey || apiKey.length < 8) {
    return {
      configured: false,
      sent: false,
      providerMessageId: null,
      statusCode: null,
      errorReason: "RESEND_NOT_CONFIGURED",
    };
  }

  const recipient = input.to.trim();
  if (!recipient || !recipient.includes("@")) {
    return {
      configured: true,
      sent: false,
      providerMessageId: null,
      statusCode: null,
      errorReason: "INVALID_RECIPIENT",
    };
  }

  const fetchImpl = options?.fetchImpl ?? fetch;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };

  const idempotencyKey = sanitizeIdempotencyKey(input.idempotencyKey);
  if (idempotencyKey) {
    headers["Idempotency-Key"] = idempotencyKey;
  }

  try {
    const response = await fetchImpl(RESEND_API_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({
        from: getResendFromEmail(options?.fromEmail),
        to: [recipient],
        subject: input.subject,
        html: input.html,
        text: input.text,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      return {
        configured: true,
        sent: false,
        providerMessageId: null,
        statusCode: response.status,
        errorReason: `RESEND_HTTP_${response.status}`,
      };
    }

    const data = (await response.json().catch(() => null)) as
      | { id?: string }
      | null;

    return {
      configured: true,
      sent: true,
      providerMessageId: typeof data?.id === "string" ? data.id : null,
      statusCode: response.status,
      errorReason: null,
    };
  } catch (err: unknown) {
    const isAbort =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    return {
      configured: true,
      sent: false,
      providerMessageId: null,
      statusCode: null,
      errorReason: isAbort ? "RESEND_TIMEOUT" : "RESEND_NETWORK_ERROR",
    };
  }
}
