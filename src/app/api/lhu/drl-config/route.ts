import { z } from "zod";
import {
  DEFAULT_LHU_DRL_SELF_ASSESSMENT,
  sanitizeLhuSelfAssessmentConfig,
  type LhuDrlSelfAssessmentConfig,
} from "@/config/lhu-rules";
import { getPgDb } from "@/db/pg";
import { validationError } from "@/lib/http/errors";
import { parseJsonBody } from "@/lib/http/request";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import {
  findOwnedWorkspaceById,
  updateOwnedWorkspace,
} from "@/server/repositories/workspaces.repository";

const ROUTE = "/api/lhu/drl-config";

const putDrlConfigSchema = z
  .object({
    semester: z.string().trim().min(2).max(40).default("default"),
    noLawViolation: z.boolean(),
    noSchoolViolation: z.boolean(),
    section3Option: z.enum([
      "none",
      "class_officer",
      "faculty_union",
      "school_union_club",
      "special_award",
    ]),
    section3Points: z.number().min(0).max(20),
  })
  .strict();

function extractDrlConfigMap(
  personaConfig: Record<string, unknown> | null | undefined
): Record<string, LhuDrlSelfAssessmentConfig> {
  if (!personaConfig || typeof personaConfig !== "object") return {};
  const raw = personaConfig.lhuDrlBySemester;
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, LhuDrlSelfAssessmentConfig> = {};
  for (const [sem, val] of Object.entries(raw as Record<string, unknown>)) {
    out[sem] = sanitizeLhuSelfAssessmentConfig(val);
  }
  return out;
}

export async function GET(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const ws = await findOwnedWorkspaceById(
      getPgDb(),
      ctx.userId,
      ctx.workspaceId
    );
    const bySemester = extractDrlConfigMap(ws?.personaConfig);
    return okResponse(
      {
        bySemester,
        defaultConfig: DEFAULT_LHU_DRL_SELF_ASSESSMENT,
      },
      { requestId }
    );
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `GET ${ROUTE}`,
      startedAtMs,
    });
  }
}

export async function PUT(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const body = await parseJsonBody(request);
    const parsed = putDrlConfigSchema.safeParse(body);
    if (!parsed.success) {
      throw validationError(
        "Cấu hình Phiếu ĐRL LHU không hợp lệ.",
        parsed.error.flatten()
      );
    }

    const db = getPgDb();
    const ws = await findOwnedWorkspaceById(db, ctx.userId, ctx.workspaceId);
    const existingPersonaConfig =
      ws?.personaConfig && typeof ws.personaConfig === "object"
        ? { ...ws.personaConfig }
        : {};
    const bySemester = extractDrlConfigMap(existingPersonaConfig);

    const nextConfig = sanitizeLhuSelfAssessmentConfig({
      noLawViolation: parsed.data.noLawViolation,
      noSchoolViolation: parsed.data.noSchoolViolation,
      section3Option: parsed.data.section3Option,
      section3Points: parsed.data.section3Points,
    });
    bySemester[parsed.data.semester] = nextConfig;

    await updateOwnedWorkspace(db, ctx.userId, ctx.workspaceId, {
      personaConfig: {
        ...existingPersonaConfig,
        lhuDrlBySemester: bySemester,
      },
    });

    return okResponse(
      {
        semester: parsed.data.semester,
        config: nextConfig,
        bySemester,
      },
      { requestId }
    );
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `PUT ${ROUTE}`,
      startedAtMs,
    });
  }
}
