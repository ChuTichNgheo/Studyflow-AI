import { z } from "zod";
import { getPgDb } from "@/db/pg";
import { hhmmRegex } from "@/lib/ai/schemas";
import { parseJsonBody } from "@/lib/http/request";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import { runPresetRescheduleForWorkspace } from "@/server/services/schedule.service";

const rescheduleRequestSchema = z
  .object({
    preset: z
      .enum([
        "tonight_off",
        "today_off",
        "missed_only",
        "rebalance_all",
        "custom_busy",
      ])
      .default("tonight_off"),
    reason: z.string().trim().max(180).optional(),
    customBusy: z
      .object({
        title: z.string().trim().min(1).max(120).optional(),
        dateStr: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
        startTime: z.string().regex(hhmmRegex, "Định dạng HH:mm"),
        endTime: z.string().regex(hhmmRegex, "Định dạng HH:mm"),
      })
      .strict()
      .refine((b) => b.endTime > b.startTime, {
        message: "Giờ kết thúc phải lớn hơn giờ bắt đầu.",
      })
      .optional(),
    logToChat: z.boolean().default(true),
  })
  .strict();

export async function POST(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);
  let userId: string | undefined;
  let workspaceId: string | undefined;

  try {
    const ctx = await requireWorkspaceContext(request);
    userId = ctx.userId;
    workspaceId = ctx.workspaceId;

    const parsed = rescheduleRequestSchema.parse(await parseJsonBody(request));
    const data = await runPresetRescheduleForWorkspace(getPgDb(), ctx, parsed);

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "POST /api/schedule/reschedule",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 200,
      modelId: data.advisorModelId ?? undefined,
    });
    return okResponse(data, { requestId: ctx.requestId });
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "POST /api/schedule/reschedule",
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}
