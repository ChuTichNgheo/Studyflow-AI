import { getPlanWorkspaceLimit } from "@/config/ai-plans";
import { getPgDb } from "@/db/pg";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import {
  findUserById,
  toCurrentUserSummaryDTO,
} from "@/server/repositories/users.repository";
import {
  listUserWorkspaces,
  toWorkspaceSummaryDTO,
} from "@/server/repositories/workspaces.repository";

export async function GET(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);

  try {
    const ctx = await requireWorkspaceContext(request);
    const db = getPgDb();
    const [userRow, ownedWorkspaces] = await Promise.all([
      findUserById(db, ctx.userId),
      listUserWorkspaces(db, ctx.userId),
    ]);

    const workspacesDTO = ownedWorkspaces.map(toWorkspaceSummaryDTO);
    const activeWorkspace =
      workspacesDTO.find((ws) => ws.id === ctx.workspaceId) ?? null;

    return okResponse(
      {
        user: userRow
          ? toCurrentUserSummaryDTO(userRow)
          : {
              id: ctx.userId,
              email: "",
              fullName: null,
              avatarUrl: null,
              role: ctx.role,
              plan: ctx.plan,
              onboardingCompletedAt: null,
            },
        activeWorkspace: activeWorkspace ?? {
          id: ctx.workspaceId,
          name: "Không gian làm việc",
          slug: "default",
          persona: ctx.persona,
          timezone: ctx.timezone,
          isDefault: true,
          createdAt: Date.now(),
        },
        maxWorkspaces: getPlanWorkspaceLimit(ctx.plan),
        workspaces: workspacesDTO,
      },
      { requestId: ctx.requestId }
    );
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "GET /api/auth/me",
      startedAtMs,
    });
  }
}
