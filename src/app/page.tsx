import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { StudyFlowWorkspace } from "@/components/StudyFlowWorkspace";
import { getPlanWorkspaceLimit } from "@/config/ai-plans";
import { getPgDb } from "@/db/pg";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getAuthenticatedSupabaseUser } from "@/lib/supabase/server";
import { extractAuthUserProfile } from "@/server/auth/bootstrap";
import {
  ACTIVE_WORKSPACE_COOKIE,
  resolveWorkspaceContextForUser,
} from "@/server/auth/workspace-context";
import {
  listChatMessagesByWorkspace,
  toChatMessageDTO,
} from "@/server/repositories/chat-messages.repository";
import {
  getOrCreateGraduationMilestonesForWorkspace,
  toGraduationMilestoneDTO,
} from "@/server/repositories/graduation.repository";
import { listSubjectsWithItemsByWorkspace } from "@/server/repositories/subjects.repository";
import {
  findUserById,
  toCurrentUserSummaryDTO,
} from "@/server/repositories/users.repository";
import {
  listUserWorkspaces,
  toWorkspaceSummaryDTO,
} from "@/server/repositories/workspaces.repository";
import { getScheduleSnapshotForWorkspace } from "@/server/services/schedule.service";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  if (!isSupabaseConfigured()) {
    redirect("/login");
  }

  const authUser = await getAuthenticatedSupabaseUser();
  if (!authUser) {
    redirect("/login");
  }

  const pgDb = getPgDb();
  const profile = extractAuthUserProfile(authUser);
  const cookieStore = await cookies();
  const cookieWs = cookieStore.get(ACTIVE_WORKSPACE_COOKIE)?.value?.trim();

  const ctx = await resolveWorkspaceContextForUser(pgDb, profile, {
    requestedWorkspaceId: cookieWs,
  }).catch(() => resolveWorkspaceContextForUser(pgDb, profile));

  const [
    userRow,
    workspaceRows,
    initialSchedule,
    initialSubjects,
    chatPage,
    milestoneRows,
  ] = await Promise.all([
    findUserById(pgDb, ctx.userId),
    listUserWorkspaces(pgDb, ctx.userId),
    getScheduleSnapshotForWorkspace(pgDb, ctx),
    listSubjectsWithItemsByWorkspace(pgDb, ctx.workspaceId),
    listChatMessagesByWorkspace(pgDb, ctx.workspaceId, { limit: 100 }),
    getOrCreateGraduationMilestonesForWorkspace(
      pgDb,
      ctx.workspaceId,
      ctx.userId,
      ctx.persona
    ),
  ]);

  const initialWorkspaces = workspaceRows.map(toWorkspaceSummaryDTO);
  const initialActiveWorkspace =
    initialWorkspaces.find((ws) => ws.id === ctx.workspaceId) ??
    initialWorkspaces[0] ?? {
      id: ctx.workspaceId,
      name: "Không gian làm việc",
      slug: "default",
      persona: ctx.persona,
      timezone: ctx.timezone,
      isDefault: true,
      createdAt: Date.now(),
    };

  const initialUser = userRow
    ? toCurrentUserSummaryDTO(userRow)
    : {
        id: ctx.userId,
        email: profile.email,
        fullName: profile.fullName ?? null,
        avatarUrl: profile.avatarUrl ?? null,
        role: ctx.role,
        plan: ctx.plan,
        onboardingCompletedAt: null,
      };

  return (
    <StudyFlowWorkspace
      initialUser={initialUser}
      initialActiveWorkspace={initialActiveWorkspace}
      initialWorkspaces={initialWorkspaces}
      maxWorkspaces={getPlanWorkspaceLimit(ctx.plan)}
      initialSchedule={initialSchedule}
      initialMessages={chatPage.rows.map(toChatMessageDTO)}
      initialSubjects={initialSubjects}
      initialMilestones={milestoneRows.map(toGraduationMilestoneDTO)}
    />
  );
}
