/**
 * Extracts PostgreSQL SQLSTATE error code from either a direct `postgres.js` error
 * or a Drizzle-wrapped error (`err.cause.code`).
 */
export function getPgErrorCode(err: unknown): string | undefined {
  if (typeof err !== "object" || err === null) return undefined;

  if ("code" in err && typeof (err as { code?: unknown }).code === "string") {
    return (err as { code: string }).code;
  }

  if ("cause" in err) {
    const cause = (err as { cause?: unknown }).cause;
    if (
      typeof cause === "object" &&
      cause !== null &&
      "code" in cause &&
      typeof (cause as { code?: unknown }).code === "string"
    ) {
      return (cause as { code: string }).code;
    }
  }

  return undefined;
}

export const PG_ERROR_CODES = {
  UNIQUE_VIOLATION: "23505",
  FOREIGN_KEY_VIOLATION: "23503",
  CHECK_VIOLATION: "23514",
  EXCLUSION_VIOLATION: "23P01",
  INVALID_TEXT_REPRESENTATION: "22P02",
} as const;
