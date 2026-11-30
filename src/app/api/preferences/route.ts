import { z } from "zod";
import { getPgDb } from "@/db/pg";
import { parseJsonBody } from "@/lib/http/request";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import {
  getOrCreatePreferencesForWorkspace,
  updatePreferencesByWorkspace,
} from "@/server/repositories/preferences.repository";
import { updateWorkspaceTimezone } from "@/server/repositories/workspaces.repository";
import { toPreferencesDTO } from "@/server/services/schedule.service";

const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

const updatePreferencesSchema = z
  .object({
    displayName: z.string().trim().min(1).max(80).optional(),
    timezone: z.string().trim().min(3).max(64).optional(),
    sleepStart: z.string().regex(hhmmRegex, "Định dạng HH:mm").optional(),
    sleepEnd: z.string().regex(hhmmRegex, "Định dạng HH:mm").optional(),
    preferredSlots: z
      .array(z.enum(["morning", "afternoon", "evening"]))
      .min(1)
      .max(3)
      .optional(),
    defaultSessionMinutes: z.number().int().min(25).max(180).optional(),
    maxDailyStudyMinutes: z.number().int().min(60).max(720).optional(),
    breakMinutes: z.number().int().min(0).max(60).optional(),
    remindBeforeMinutes: z.number().int().min(1).max(120).optional(),
    morningBriefTime: z.string().regex(hhmmRegex, "Định dạng HH:mm").optional(),
    eveningCheckinTime: z.string().regex(hhmmRegex, "Định dạng HH:mm").optional(),
  })
  .strict();

export async function GET(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);
  let userId: string | undefined;
  let workspaceId: string | undefined;

  try {
    const ctx = await requireWorkspaceContext(request);
    userId = ctx.userId;
    workspaceId = ctx.workspaceId;

    const pref = await getOrCreatePreferencesForWorkspace(
      getPgDb(),
      ctx.workspaceId,
      ctx.userId
    );
    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "GET /api/preferences",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 200,
    });
    return okResponse(toPreferencesDTO(pref, ctx.timezone), {
      requestId: ctx.requestId,
    });
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "GET /api/preferences",
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}

export async function PUT(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);
  let userId: string | undefined;
  let workspaceId: string | undefined;

  try {
    const ctx = await requireWorkspaceContext(request);
    userId = ctx.userId;
    workspaceId = ctx.workspaceId;

    const parsed = updatePreferencesSchema.parse(await parseJsonBody(request));
    const { timezone, ...prefPatch } = parsed;
    const db = getPgDb();

    await getOrCreatePreferencesForWorkspace(db, ctx.workspaceId, ctx.userId);
    const updated =
      Object.keys(prefPatch).length > 0
        ? await updatePreferencesByWorkspace(db, ctx.workspaceId, prefPatch)
        : await getOrCreatePreferencesForWorkspace(db, ctx.workspaceId, ctx.userId);

    let effectiveTimezone = ctx.timezone;
    if (timezone && timezone !== ctx.timezone) {
      const ws = await updateWorkspaceTimezone(
        db,
        ctx.userId,
        ctx.workspaceId,
        timezone
      );
      if (ws) effectiveTimezone = ws.timezone;
    }

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "PUT /api/preferences",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 200,
    });
    return okResponse(
      toPreferencesDTO(
        updated ?? (await getOrCreatePreferencesForWorkspace(db, ctx.workspaceId, ctx.userId)),
        effectiveTimezone
      ),
      { requestId: ctx.requestId }
    );
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "PUT /api/preferences",
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}
