import { z } from "zod";
import { getPgDb } from "@/db/pg";
import { notFoundError } from "@/lib/http/errors";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import {
  ACTIVE_WORKSPACE_COOKIE,
  buildWorkspaceCookieOptions,
  requireWorkspaceContext,
} from "@/server/auth/workspace-context";
import { findOwnedWorkspaceById } from "@/server/repositories/workspaces.repository";

const switchWorkspaceSchema = z
  .object({
    workspaceId: z.string().uuid("workspaceId không hợp lệ."),
  })
  .strict();

export async function POST(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);

  try {
    const ctx = await requireWorkspaceContext(request);
    const body = await request.json();
    const { workspaceId } = switchWorkspaceSchema.parse(body);

    const owned = await findOwnedWorkspaceById(
      getPgDb(),
      ctx.userId,
      workspaceId
    );
    if (!owned) {
      // Return 404 (never 403) to prevent cross-tenant workspace ID enumeration
      throw notFoundError("Không tìm thấy không gian làm việc yêu cầu.");
    }

    const res = okResponse(
      {
        workspaceId: owned.id,
        name: owned.name,
        persona: owned.persona,
        timezone: owned.timezone,
      },
      { requestId: ctx.requestId }
    );
    res.cookies.set(
      ACTIVE_WORKSPACE_COOKIE,
      owned.id,
      buildWorkspaceCookieOptions()
    );
    return res;
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "POST /api/workspaces/switch",
      startedAtMs,
    });
  }
}
