import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/http/errors";
import { errorResponse, okResponse } from "@/lib/http/response";
import {
  resolveWorkspaceContextForUser,
  sanitizeRedirectPath,
} from "../workspace-context";
import type { PgDatabase } from "@/db/pg";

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
      "src/app/api/auth/login/route.ts",
      "src/app/api/auth/signup/route.ts",
      "src/app/api/auth/forgot-password/route.ts",
    ];

    for (const relPath of filesToCheck) {
      const content = readFileSync(path.resolve(process.cwd(), relPath), "utf-8");
      expect(
        content,
        `${relPath} must NEVER call getSession() on the server (SECURITY_TENANCY.md §1)`
      ).not.toMatch(/\.auth\.getSession\s*\(/);
    }
  });

  it("rejects invalid Email+Password payloads on /api/auth/login and /api/auth/signup with 400 VALIDATION_ERROR", async () => {
    const { POST: loginPost } = await import("@/app/api/auth/login/route");
    const { POST: signupPost } = await import("@/app/api/auth/signup/route");

    const badLoginReq = new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "not-an-email", password: "123" }),
    });
    const loginRes = await loginPost(badLoginReq);
    expect(loginRes.status).toBe(400);
    const loginBody = await loginRes.json();
    expect(loginBody.ok).toBe(false);
    expect(loginBody.error.code).toBe("VALIDATION_ERROR");

    const badSignupReq = new Request("http://localhost:3000/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "user@example.com",
        password: "123",
        role: "admin", // strict schema must reject unknown privilege fields
      }),
    });
    const signupRes = await signupPost(badSignupReq);
    expect(signupRes.status).toBe(400);
    const signupBody = await signupRes.json();
    expect(signupBody.ok).toBe(false);
    expect(signupBody.error.code).toBe("VALIDATION_ERROR");

    const { POST: forgotPost } = await import(
      "@/app/api/auth/forgot-password/route"
    );
    const badForgotReq = new Request(
      "http://localhost:3000/api/auth/forgot-password",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "not-an-email" }),
      }
    );
    const forgotRes = await forgotPost(badForgotReq);
    expect(forgotRes.status).toBe(400);
    const forgotBody = await forgotRes.json();
    expect(forgotBody.ok).toBe(false);
    expect(forgotBody.error.code).toBe("VALIDATION_ERROR");
  });

  it("resolves active bootstrapped user via 1-query read-only fast-path without write transaction and preserves 404 IDOR + 403 status guards", async () => {
    const userId = "11111111-1111-4111-8111-111111111111";
    const ownedWsId = "22222222-2222-4222-8222-222222222222";
    const foreignWsId = "33333333-3333-4333-8333-333333333333";

    const activeUser = {
      id: userId,
      email: "fastpath@example.com",
      fullName: "Fast Path User",
      avatarUrl: null,
      role: "user" as const,
      plan: "free" as const,
      status: "active" as const,
      onboardingCompletedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const ownedWorkspace = {
      id: ownedWsId,
      userId,
      name: "Work",
      slug: "work",
      persona: "pro" as const,
      timezone: "Asia/Ho_Chi_Minh",
      isDefault: false,
      personaConfig: {},
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const makeMockDb = (rows: unknown[]) => {
      const txSpy = vi.fn();
      const chain = {
        from: vi.fn().mockReturnThis(),
        leftJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue(rows),
      };
      return {
        txSpy,
        db: {
          select: vi.fn(() => chain),
          transaction: txSpy,
        } as unknown as PgDatabase,
      };
    };

    // 1. Fast-path hit: 0 write transactions
    const hit = makeMockDb([{ user: activeUser, workspace: ownedWorkspace }]);
    const ctx = await resolveWorkspaceContextForUser(
      hit.db,
      { id: userId, email: "fastpath@example.com" },
      { requestedWorkspaceId: ownedWsId }
    );
    expect(ctx.workspaceId).toBe(ownedWsId);
    expect(ctx.persona).toBe("pro");
    expect(hit.txSpy).not.toHaveBeenCalled();

    // 2. Fast-path cross-tenant workspaceId -> 404 NOT_FOUND (never 403), 0 write transactions
    const idor = makeMockDb([{ user: activeUser, workspace: null }]);
    await expect(
      resolveWorkspaceContextForUser(
        idor.db,
        { id: userId, email: "fastpath@example.com" },
        { requestedWorkspaceId: foreignWsId }
      )
    ).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    expect(idor.txSpy).not.toHaveBeenCalled();

    // 3. Fast-path suspended user -> 403 FORBIDDEN, 0 write transactions
    const suspended = makeMockDb([
      { user: { ...activeUser, status: "suspended" }, workspace: ownedWorkspace },
    ]);
    await expect(
      resolveWorkspaceContextForUser(
        suspended.db,
        { id: userId, email: "fastpath@example.com" },
        { requestedWorkspaceId: ownedWsId }
      )
    ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
    expect(suspended.txSpy).not.toHaveBeenCalled();
  });
});
