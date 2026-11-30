import { z } from "zod";
import { getPgDb } from "@/db/pg";
import { validationError } from "@/lib/http/errors";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import { generatePortfolioForWorkspace } from "@/server/services/portfolio.service";

const ROUTE = "/api/graduation/portfolio";

const portfolioRequestSchema = z
  .object({
    studentName: z.string().trim().max(80).optional(),
    majorName: z.string().trim().max(100).default("Công nghệ Thông tin"),
    targetRole: z
      .string()
      .trim()
      .max(100)
      .default("Thực tập sinh Full-stack / AI Software Engineer"),
    useAiPolish: z.boolean().default(true),
  })
  .strict();

export async function POST(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const raw = await request.json().catch(() => ({}));
    const parsed = portfolioRequestSchema.safeParse(raw ?? {});
    if (!parsed.success) {
      throw validationError(
        "Dữ liệu tạo hồ sơ CV / Portfolio không hợp lệ.",
        parsed.error.flatten()
      );
    }

    const result = await generatePortfolioForWorkspace(
      getPgDb(),
      ctx,
      parsed.data
    );

    logEvent({
      level: "info",
      requestId,
      route: `POST ${ROUTE}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 200,
      modelId: result.usedModelId ?? undefined,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse(result, {
      requestId,
      meta: { quota: result.quota ?? null },
    });
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `POST ${ROUTE}`,
      startedAtMs,
    });
  }
}
