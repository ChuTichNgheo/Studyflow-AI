import { cookies } from "next/headers";
import { z } from "zod";
import { getPgDb, type PgDatabase } from "@/db/pg";
import type { USER_PLANS, USER_ROLES, WORKSPACE_PERSONAS } from "@/db/pg/schema";
import {
  forbiddenError,
  notFoundError,
  unauthorizedError,
} from "@/lib/http/errors";
import { getOrCreateRequestId } from "@/lib/http/response";
import { getAuthenticatedSupabaseUser } from "@/lib/supabase/server";
import {
  findOwnedWorkspaceById,
  findUserWithWorkspaceForAuth,
} from "@/server/repositories/workspaces.repository";
import {
  ensureUserAndDefaultWorkspace,
  extractAuthUserProfile,
  isBootstrapAdminEmail,
  type AuthUserProfile,
} from "./bootstrap";

export const ACTIVE_WORKSPACE_COOKIE = "sf_workspace_id";
export const WORKSPACE_HEADER = "x-workspace-id";

const uuidSchema = z.string().uuid();

export interface WorkspaceContext {
  userId: string;
  workspaceId: string;
  role: (typeof USER_ROLES)[number];
  persona: (typeof WORKSPACE_PERSONAS)[number];
  plan: (typeof USER_PLANS)[number];
  timezone: string;
  requestId: string;
}

export interface ResolveWorkspaceOptions {
  requestedWorkspaceId?: string | null;
  requestId?: string;
}

export function buildWorkspaceCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  };
}

/**
 * Prevents open-redirect vulnerabilities on OAuth/OTP callbacks.
 * Only permits relative paths starting with a single `/`.
 */
export function sanitizeRedirectPath(nextPath?: string | null): string {
  if (!nextPath) return "/";
  const trimmed = nextPath.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    trimmed.includes("\r") ||
    trimmed.includes("\n")
  ) {
    return "/";
  }
  return trimmed;
}

/**
 * Pure server-side tenant resolver (used by `requireWorkspaceContext` and live IDOR tests).
 * Returns `404 NOT_FOUND` whenever `requestedWorkspaceId` does not belong to `authUser.id`
 * to prevent cross-tenant ID enumeration (SECURITY_TENANCY.md §1).
 */
export async function resolveWorkspaceContextForUser(
  db: PgDatabase,
  authUser: AuthUserProfile,
  options?: ResolveWorkspaceOptions
): Promise<WorkspaceContext> {
  const requestId = options?.requestId ?? crypto.randomUUID();
  const requested = options?.requestedWorkspaceId?.trim() || null;

  if (requested && !uuidSchema.safeParse(requested).success) {
    throw notFoundError("Không tìm thấy không gian làm việc yêu cầu.");
  }

  const normalizedEmail = authUser.email.toLowerCase();
  const shouldElevateToAdmin = isBootstrapAdminEmail(normalizedEmail);

  // Fast path: 1 read-only LEFT JOIN (0 write transactions / locks) for active bootstrapped users.
  const fast = await findUserWithWorkspaceForAuth(db, authUser.id, requested);
  if (
    fast &&
    fast.user.email === normalizedEmail &&
    (!shouldElevateToAdmin || fast.user.role === "admin")
  ) {
    if (fast.user.status !== "active") {
      throw forbiddenError("Tài khoản hiện không hoạt động.");
    }

    if (requested) {
      if (!fast.workspace) {
        throw notFoundError("Không tìm thấy không gian làm việc yêu cầu.");
      }
      return {
        userId: fast.user.id,
        workspaceId: fast.workspace.id,
        role: fast.user.role,
        persona: fast.workspace.persona,
        plan: fast.user.plan,
        timezone: fast.workspace.timezone,
        requestId,
      };
    }

    if (fast.workspace) {
      return {
        userId: fast.user.id,
        workspaceId: fast.workspace.id,
        role: fast.user.role,
        persona: fast.workspace.persona,
        plan: fast.user.plan,
        timezone: fast.workspace.timezone,
        requestId,
      };
    }
  }

  // Slow path: first login, email sync, admin bootstrap elevation, or missing default workspace.
  const { user, defaultWorkspace } = await ensureUserAndDefaultWorkspace(
    db,
    authUser
  );

  if (user.status !== "active") {
    throw forbiddenError("Tài khoản hiện không hoạt động.");
  }

  let activeWorkspace = defaultWorkspace;

  if (requested) {
    const owned = await findOwnedWorkspaceById(db, user.id, requested);
    if (!owned) {
      throw notFoundError("Không tìm thấy không gian làm việc yêu cầu.");
    }
    activeWorkspace = owned;
  }

  return {
    userId: user.id,
    workspaceId: activeWorkspace.id,
    role: user.role,
    persona: activeWorkspace.persona,
    plan: user.plan,
    timezone: activeWorkspace.timezone,
    requestId,
  };
}

/**
 * Centralized Auth & Tenant Guard for ALL private API routes (SECURITY_TENANCY.md §1).
 * 1. Verifies JWT directly against Supabase Auth via `getUser()` (never `getSession()`).
 * 2. Throws `401 UNAUTHORIZED` when unauthenticated.
 * 3. Resolves workspace ownership and throws `404 NOT_FOUND` on cross-tenant workspace IDs.
 */
export async function requireWorkspaceContext(
  req?: Request,
  options?: { workspaceId?: string | null }
): Promise<WorkspaceContext> {
  const requestId = getOrCreateRequestId(req);
  const authUser = await getAuthenticatedSupabaseUser();

  if (!authUser) {
    throw unauthorizedError();
  }

  let requestedWorkspaceId =
    options?.workspaceId?.trim() || req?.headers.get(WORKSPACE_HEADER)?.trim();

  if (!requestedWorkspaceId) {
    const cookieStore = await cookies();
    requestedWorkspaceId = cookieStore.get(ACTIVE_WORKSPACE_COOKIE)?.value?.trim();
  }

  return resolveWorkspaceContextForUser(
    getPgDb(),
    extractAuthUserProfile(authUser),
    {
      requestedWorkspaceId,
      requestId,
    }
  );
}

/**
 * Pure role assertion helper for Admin Telemetry & Platform Operations.
 * Throws `403 FORBIDDEN` whenever `ctx.role !== "admin"`.
 */
export function assertAdminRole(ctx: WorkspaceContext): WorkspaceContext {
  if (ctx.role !== "admin") {
    throw forbiddenError(
      "Chỉ quản trị viên hệ thống mới có quyền truy cập tài nguyên này."
    );
  }
  return ctx;
}

/**
 * Centralized Admin Guard for `/api/admin/**`.
 * Verifies authenticated Supabase user via `getUser()` and asserts `role === "admin"`.
 */
export async function requireAdminContext(
  req?: Request,
  options?: { workspaceId?: string | null }
): Promise<WorkspaceContext> {
  const ctx = await requireWorkspaceContext(req, options);
  return assertAdminRole(ctx);
}
