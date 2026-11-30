import { z } from "zod";
import { BRAND_CONFIG } from "@/config/brand";
import { getPgDb } from "@/db/pg";
import { validationError } from "@/lib/http/errors";
import { parseJsonBody } from "@/lib/http/request";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import {
  getOwnerPublicProfileState,
  saveOwnerPublicProfile,
} from "@/server/services/public-portfolio.service";

const ROUTE = "/api/public-profile";

const publicLinkSchema = z
  .object({
    label: z.string().trim().min(1).max(40),
    url: z.string().trim().min(1).max(300),
  })
  .strict();

const showcaseConfigSchema = z
  .object({
    showGpa: z.boolean().optional(),
    showSubjects: z.boolean().optional(),
    showMilestones: z.boolean().optional(),
    showStudyStats: z.boolean().optional(),
    showProofImages: z.boolean().optional(),
  })
  .strict();

const putPublicProfileSchema = z
  .object({
    slug: z.string().trim().min(4).max(50),
    visibility: z.enum(["private", "unlisted", "public"]),
    displayName: z.string().trim().min(1).max(100),
    headline: z.string().trim().max(140).nullable().optional(),
    bio: z.string().trim().max(600).nullable().optional(),
    publicLinks: z.array(publicLinkSchema).max(6).optional(),
    theme: z.enum(["minimal", "academic", "modern"]).optional(),
    showcaseConfig: showcaseConfigSchema.optional(),
    pinEnabled: z.boolean(),
    pin: z.string().trim().max(24).nullable().optional(),
    expiresAt: z.string().trim().max(64).nullable().optional(),
  })
  .strict();

export async function GET(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  let userId: string | undefined;
  let workspaceId: string | undefined;

  try {
    const ctx = await requireWorkspaceContext(request);
    userId = ctx.userId;
    workspaceId = ctx.workspaceId;

    const state = await getOwnerPublicProfileState(getPgDb(), ctx);

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: `GET ${ROUTE}`,
      userId,
      workspaceId,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse(
      {
        ...state,
        publicDomain: BRAND_CONFIG.publicDomain,
      },
      { requestId: ctx.requestId }
    );
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `GET ${ROUTE}`,
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}

export async function PUT(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  let userId: string | undefined;
  let workspaceId: string | undefined;

  try {
    const ctx = await requireWorkspaceContext(request);
    userId = ctx.userId;
    workspaceId = ctx.workspaceId;

    const body = await parseJsonBody(request);
    const parsed = putPublicProfileSchema.safeParse(body);
    if (!parsed.success) {
      throw validationError(
        "Thông tin cấu hình Public CV không hợp lệ.",
        parsed.error.flatten()
      );
    }

    const profile = await saveOwnerPublicProfile(getPgDb(), ctx, parsed.data);

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: `PUT ${ROUTE}`,
      userId,
      workspaceId,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse({ profile }, { requestId: ctx.requestId });
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `PUT ${ROUTE}`,
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}
