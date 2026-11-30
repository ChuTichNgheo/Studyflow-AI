import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/http/errors";
import { errorResponse, okResponse } from "@/lib/http/response";
import { sanitizeRedirectPath } from "../workspace-context";

vi.mock("@/lib/supabase/server", () => ({
  getAuthenticatedSupabaseUser: vi.fn().mockResolvedValue(null),
}));

describe("Auth & HTTP Boundary Unit Guards", () => {
  it("sanitizes redirect paths and blocks open-redirect payloads", () => {
    expect(sanitizeRedirectPath("/")).toBe("/");
    expect(sanitizeRedirectPath("/subjects?tab=gpa")).toBe("/subjects?tab=gpa");
    expect(sanitizeRedirectPath("//evil.com/phish")).toBe("/");
    expect(sanitizeRedirectPath("https://evil.com")).toBe("/");
    expect(sanitizeRedirectPath("/\\evil.com")).toBe("/");
    expect(sanitizeRedirectPath("/ok\r\nSet-Cookie: bad=1")).toBe("/");
    expect(sanitizeRedirectPath(null)).toBe("/");
    expect(sanitizeRedirectPath(undefined)).toBe("/");
  });

  it("throws 401 UNAUTHORIZED from requireWorkspaceContext when unauthenticated", async () => {
    const { requireWorkspaceContext } = await import("../workspace-context");
    const req = new Request("http://localhost:3000/api/auth/me");

    await expect(requireWorkspaceContext(req)).rejects.toMatchObject({
      name: "ApiError",
      code: "UNAUTHORIZED",
      status: 401,
    });
  });

  it("enforces standardized JSON envelope and strips raw SQL/stack traces on 500 errors", async () => {
    const okRes = okResponse({ ping: true }, { requestId: "req-test-1234" });
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("x-request-id")).toBe("req-test-1234");
    const okJson = await okRes.json();
    expect(okJson).toEqual({
      ok: true,
      data: { ping: true },
      meta: { requestId: "req-test-1234", pagination: null, quota: null },
    });

    const spyWarn = vi.spyOn(console, "error").mockImplementation(() => {});
    const leaked = new Error("relation \"secret_table\" does not exist at pg.ts:99");
    const errRes = errorResponse(leaked, {
      requestId: "req-err-5678",
      route: "GET /api/test",
    });
    spyWarn.mockRestore();

    expect(errRes.status).toBe(500);
    expect(errRes.headers.get("x-request-id")).toBe("req-err-5678");
    const errJson = await errRes.json();
    expect(errJson.ok).toBe(false);
    expect(errJson.error.code).toBe("INTERNAL_ERROR");
    expect(errJson.error.message).not.toContain("secret_table");
    expect(errJson.error.details).toBeNull();

    const notFoundRes = errorResponse(
      new ApiError("NOT_FOUND", "Không tìm thấy."),
      { requestId: "req-nf-9012" }
    );
    expect(notFoundRes.status).toBe(404);
  });

  it("statically forbids server-side getSession() calls in middleware and server auth files", () => {
    const filesToCheck = [
      "src/middleware.ts",
      "src/lib/supabase/server.ts",
      "src/server/auth/workspace-context.ts",
      "src/app/auth/callback/route.ts",
      "src/app/api/auth/verify-otp/route.ts",
    ];

    for (const relPath of filesToCheck) {
      const content = readFileSync(path.resolve(process.cwd(), relPath), "utf-8");
      expect(
        content,
        `${relPath} must NEVER call getSession() on the server (SECURITY_TENANCY.md §1)`
      ).not.toMatch(/\.auth\.getSession\s*\(/);
    }
  });
});
