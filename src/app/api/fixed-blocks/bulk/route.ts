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
import { saveBulkTimetableForWorkspace } from "@/server/services/schedule.service";

const bulkFixedBlocksSchema = z
  .object({
    replaceExistingOcr: z.boolean().default(true),
    autoRescheduleConflicts: z.boolean().default(true),
    autoSyncSubjects: z.boolean().default(true),
    blocks: z
      .array(
        z
          .object({
            title: z.string().trim().min(1).max(120),
            category: z.enum(["class", "work", "personal"]).default("class"),
            dayOfWeek: z.number().int().min(0).max(6),
            startTime: z.string().regex(hhmmRegex, "Định dạng HH:mm"),
            endTime: z.string().regex(hhmmRegex, "Định dạng HH:mm"),
            room: z.string().trim().max(50).nullable().optional(),
            lecturer: z.string().trim().max(80).nullable().optional(),
            code: z.string().trim().max(30).nullable().optional(),
          })
          .strict()
          .refine((b) => b.endTime > b.startTime, {
            message: "Giờ kết thúc phải lớn hơn giờ bắt đầu.",
          })
      )
      .min(1, "Cần chọn ít nhất 1 khung giờ để lưu")
      .max(100),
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

    const parsed = bulkFixedBlocksSchema.parse(await parseJsonBody(request));
    const result = await saveBulkTimetableForWorkspace(getPgDb(), ctx, parsed);

    logEvent({
      level: "info",
      requestId: ctx.requestId,
      route: "POST /api/fixed-blocks/bulk",
      userId,
      workspaceId,
      latencyMs: Date.now() - startedAtMs,
      status: 201,
    });
    return okResponse(result, { status: 201, requestId: ctx.requestId });
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "POST /api/fixed-blocks/bulk",
      userId,
      workspaceId,
      startedAtMs,
    });
  }
}
