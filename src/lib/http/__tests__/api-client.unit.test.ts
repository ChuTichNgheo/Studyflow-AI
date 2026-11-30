import { describe, expect, it } from "vitest";
import { ApiClientError, parseApiEnvelope } from "../api-client";
import { ApiError } from "../errors";
import { assertUuidParam } from "../request";

describe("api-client & request helpers", () => {
  it("unwraps a standard v2 success envelope", async () => {
    const res = new Response(
      JSON.stringify({
        ok: true,
        data: { items: [1, 2, 3] },
        meta: { requestId: "req-12345678", pagination: null, quota: null },
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "x-request-id": "req-12345678",
        },
      }
    );

    const data = await parseApiEnvelope<{ items: number[] }>(res);
    expect(data).toEqual({ items: [1, 2, 3] });
  });

  it("throws ApiClientError with code, status, details, and requestId on v2 error envelope", async () => {
    const res = new Response(
      JSON.stringify({
        ok: false,
        error: {
          code: "CONFLICT",
          message: "Khung giờ bị trùng lịch.",
          details: { field: "startAt" },
          requestId: "req-conflict-1",
        },
      }),
      {
        status: 409,
        headers: {
          "Content-Type": "application/json",
          "x-request-id": "req-conflict-1",
        },
      }
    );

    await expect(parseApiEnvelope(res)).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(ApiClientError);
      const apiErr = err as ApiClientError;
      expect(apiErr.code).toBe("CONFLICT");
      expect(apiErr.status).toBe(409);
      expect(apiErr.message).toBe("Khung giờ bị trùng lịch.");
      expect(apiErr.requestId).toBe("req-conflict-1");
      expect(apiErr.details).toEqual({ field: "startAt" });
      return true;
    });
  });

  it("handles non-JSON error responses safely with fallback message", async () => {
    const res = new Response("Bad Gateway", {
      status: 502,
      headers: { "x-request-id": "req-502-fallback" },
    });

    await expect(
      parseApiEnvelope(res, "Dịch vụ tạm thời gián đoạn.")
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(ApiClientError);
      const apiErr = err as ApiClientError;
      expect(apiErr.status).toBe(502);
      expect(apiErr.message).toBe("Dịch vụ tạm thời gián đoạn.");
      expect(apiErr.requestId).toBe("req-502-fallback");
      return true;
    });
  });

  it("rejects non-UUID path params with 404 NOT_FOUND to prevent enumeration", () => {
    const valid = crypto.randomUUID();
    expect(assertUuidParam(valid)).toBe(valid);

    expect(() => assertUuidParam("not-a-uuid", "Không tìm thấy.")).toThrowError(
      ApiError
    );
    try {
      assertUuidParam("12345");
    } catch (err) {
      expect((err as ApiError).code).toBe("NOT_FOUND");
      expect((err as ApiError).status).toBe(404);
    }
  });
});
