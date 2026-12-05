import { generateText, type CoreMessage } from "ai";
import { z } from "zod";
import { BRAND_CONFIG } from "@/config/brand";
import { getPgDb } from "@/db/pg";
import { buildChatSystemPrompt } from "@/lib/ai/prompts";
import { withModelFallback } from "@/lib/ai/provider";
import { analyzeAndSaveSubjectImage } from "@/lib/ai/subject-vault";
import {
  buildStudyFlowTools,
  type ToolExecutionSummary,
} from "@/lib/ai/tools";
import { validationError } from "@/lib/http/errors";
import { parseJsonBody } from "@/lib/http/request";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import {
  MAX_UPLOAD_PDF_BYTES,
  MAX_UPLOAD_RAW_BYTES,
  assertRawUploadSize,
} from "@/lib/storage/media-validator";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import {
  clearChatMessagesInWorkspace,
  insertChatMessageInWorkspace,
  listChatMessagesByWorkspace,
  listRecentChatMessagesByWorkspace,
  toChatMessageDTO,
} from "@/server/repositories/chat-messages.repository";
import { listFixedBlocksByWorkspace } from "@/server/repositories/fixed-blocks.repository";
import { listGoalsByWorkspace } from "@/server/repositories/goals.repository";
import { getOrCreatePreferencesForWorkspace } from "@/server/repositories/preferences.repository";
import { listSubjectsWithItemsByWorkspace } from "@/server/repositories/subjects.repository";
import {
  extractAiSdkUsage,
  recordAuxiliaryAiUsage,
  runGuardedAiExecution,
} from "@/server/services/ai-guard.service";
import { getScheduleSnapshotForWorkspace } from "@/server/services/schedule.service";

const ROUTE = "/api/chat";

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.coerce.number().int().positive().optional(),
});

const sendChatSchema = z
  .object({
    message: z.string().trim().min(1, "Vui lòng nhập nội dung").max(2000),
  })
  .strict();

const CATEGORY_VN_LABEL: Record<string, string> = {
  bonus_point: "Điểm cộng / Lên bảng",
  board_note: "Ảnh chụp bảng / Bài giảng",
  homework: "Đề bài tập",
  exam_score: "Bài kiểm tra / Điểm",
  resource: "Tài liệu / Ghi chú",
};

function buildFallbackToolReply(toolResults: ToolExecutionSummary[]): string {
  return toolResults.map((t) => `• **${t.title}**: ${t.summary}`).join("\n");
}

export async function GET(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const { searchParams } = new URL(request.url);
    const parsed = listQuerySchema.safeParse({
      limit: searchParams.get("limit") || undefined,
      cursor: searchParams.get("cursor") || undefined,
    });
    if (!parsed.success) {
      throw validationError(
        "Tham số truy vấn lịch sử chat không hợp lệ.",
        parsed.error.flatten()
      );
    }

    const { rows, hasMore, nextCursor } = await listChatMessagesByWorkspace(
      getPgDb(),
      ctx.workspaceId,
      {
        limit: parsed.data.limit,
        beforeCreatedAt: parsed.data.cursor
          ? new Date(parsed.data.cursor)
          : undefined,
      }
    );

    logEvent({
      level: "info",
      requestId,
      route: `GET ${ROUTE}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse(
      { messages: rows.map(toChatMessageDTO) },
      {
        requestId,
        meta: {
          pagination: {
            limit: parsed.data.limit,
            hasMore,
            nextCursor,
          },
        },
      }
    );
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `GET ${ROUTE}`,
      startedAtMs,
    });
  }
}

export async function DELETE(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const res = await clearChatMessagesInWorkspace(getPgDb(), ctx.workspaceId);

    logEvent({
      level: "info",
      requestId,
      route: `DELETE ${ROUTE}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse(
      { cleared: true, deletedCount: res.deletedCount },
      { requestId }
    );
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `DELETE ${ROUTE}`,
      startedAtMs,
    });
  }
}

export async function POST(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const pgDb = getPgDb();
    const contentType = request.headers.get("content-type") || "";
    const nowMs = Date.now();

    // =========================================================================
    // NHÁNH ĐA PHƯƠNG THỨC: Ảnh + câu lệnh -> Lưu ảnh + Vision OCR + Auto-Schedule
    // =========================================================================
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      const rawMessage = String(formData.get("message") || "").trim();

      if (!(file instanceof File)) {
        throw validationError(
          "Vui lòng đính kèm tệp ảnh (PNG, JPG, WEBP) hoặc tài liệu PDF hợp lệ."
        );
      }
      const isLikelyPdf =
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf");
      assertRawUploadSize(
        file.size,
        isLikelyPdf ? MAX_UPLOAD_PDF_BYTES : MAX_UPLOAD_RAW_BYTES
      );

      const userText =
        rawMessage ||
        (isLikelyPdf
          ? "Lưu tài liệu PDF này vào đúng môn học giúp mình"
          : "Lưu ảnh minh chứng này vào đúng môn học giúp mình");
      const saved = await analyzeAndSaveSubjectImage(pgDb, ctx, {
        file,
        userInstruction: userText,
        autoScheduleIfDetected: true,
      });

      const isSavedPdf = saved.item.assetMimeType === "application/pdf";

      const userMsgRow = await insertChatMessageInWorkspace(
        pgDb,
        ctx.workspaceId,
        ctx.userId,
        {
          role: "user",
          content: userText,
          toolCalls: {
            attachedImageUrl: saved.item.imagePath,
            attachedFileMime: saved.item.assetMimeType ?? null,
            attachedFileName: file.name || null,
          },
          createdAt: new Date(nowMs),
        }
      );

      const catLabel =
        CATEGORY_VN_LABEL[saved.item.category] || "Tài liệu môn học";

      const vaultToolSummary: ToolExecutionSummary = {
        toolName: "saveSubjectImage",
        ok: true,
        mutatedSchedule: false,
        title: isSavedPdf
          ? `Đã lưu tài liệu PDF vào môn ${saved.subject.name}`
          : `Đã cất ảnh vào môn ${saved.subject.name}`,
        summary: `${catLabel} · ${saved.item.title}${
          saved.item.scoreValue ? ` (${saved.item.scoreValue})` : ""
        }`,
        data: {
          subjectId: saved.subject.id,
          subjectName: saved.subject.name,
          subjectColor: saved.subject.color,
          createdNewSubject: saved.createdNewSubject,
          category: saved.item.category,
          categoryLabel: catLabel,
          title: saved.item.title,
          aiSummary: saved.item.aiSummary,
          scoreValue: saved.item.scoreValue,
          tags: saved.item.tags,
          imagePath: saved.item.imagePath,
          assetMimeType: saved.item.assetMimeType ?? null,
          assetSizeBytes: saved.item.assetSizeBytes ?? null,
        },
      };

      const toolResultsList: ToolExecutionSummary[] = [vaultToolSummary];
      const autoPlan = saved.autoScheduledPlan;
      const posterSim = saved.posterEventSimulation;

      if (autoPlan) {
        toolResultsList.push({
          toolName: "createStudyPlan",
          ok: true,
          mutatedSchedule: true,
          title: `Tự động xếp lịch từ ảnh: ${autoPlan.goalTitle}`,
          summary: `${autoPlan.tasksCount} đầu việc → ${autoPlan.sessionsCreated} phiên (${Math.round((autoPlan.totalMinutesScheduled / 60) * 10) / 10}h) trước hạn ${autoPlan.deadline} · 0% trùng lịch`,
          data: autoPlan as unknown as Record<string, unknown>,
        });
      }

      if (posterSim) {
        toolResultsList.push({
          toolName: "simulateEventImpact",
          ok: true,
          mutatedSchedule: false,
          title: `Bóc Poster & Mô phỏng What-If: ${posterSim.event.title}`,
          summary: posterSim.verdictHeadline,
          data: posterSim as unknown as Record<string, unknown>,
        });
      }

      const scheduleSentence = autoPlan
        ? `\n\n📅 **Phát hiện có hạn nộp/kiểm tra (${autoPlan.deadline})!** Mình đã tự chạy Deterministic Scheduler xếp luôn **${autoPlan.sessionsCreated} phiên làm bài** lên lịch (0% trùng TKB & giờ ngủ) — bạn không cần phải thao tác thêm gì nữa!`
        : posterSim
        ? `\n\n🎪 **Đã bóc Poster sự kiện (${posterSim.event.dateStr} · ${posterSim.event.startTime}–${posterSim.event.endTime})!** ${posterSim.verdictHeadline} Bấm ngay nút **Chốt tham gia & tự dời lịch** bên dưới nếu bạn muốn khóa lịch sự kiện này!`
        : isSavedPdf
        ? `\n\nBạn có thể mở xem trước PDF, tải xuống hoặc bấm **AI Cram Sheet** trong tab **Môn học** để tổng hợp đề cương ôn thi từ tài liệu này!`
        : `\n\nKhi nào thầy/cô cần đối chiếu, bạn chỉ cần nói *"Lấy ảnh môn ${saved.subject.name}"* hoặc mở tab **Môn học** là phóng to ảnh gốc trong 2 giây!`;

      const assistantText = `Mình đã lưu ${
        isSavedPdf ? "tài liệu PDF" : "ảnh gốc"
      } vào **Kho môn ${saved.subject.name}**${
        saved.createdNewSubject ? " *(vừa tự tạo môn mới)*" : ""
      } thuộc mục **${catLabel}**!\n• **Tiêu đề:** ${saved.item.title}${
        saved.item.scoreValue
          ? `\n• **Điểm ghi nhận:** ${saved.item.scoreValue}`
          : ""
      }\n• **AI đọc nội dung:** ${saved.item.aiSummary}${scheduleSentence}`;

      const assistantMsgRow = await insertChatMessageInWorkspace(
        pgDb,
        ctx.workspaceId,
        ctx.userId,
        {
          role: "assistant",
          content: assistantText,
          toolCalls: {
            usedModelId: saved.usedModelId ?? "local-vault",
            toolResults: toolResultsList,
          },
          createdAt: new Date(Date.now()),
        }
      );

      const scheduleMutated = Boolean(autoPlan);
      const [scheduleSnapshot, subjectsSnapshot] = await Promise.all([
        scheduleMutated
          ? getScheduleSnapshotForWorkspace(pgDb, ctx).catch(() => null)
          : Promise.resolve(null),
        listSubjectsWithItemsByWorkspace(pgDb, ctx.workspaceId).catch(
          () => null
        ),
      ]);

      logEvent({
        level: "info",
        requestId,
        route: `POST ${ROUTE}`,
        userId: ctx.userId,
        workspaceId: ctx.workspaceId,
        status: 200,
        modelId: saved.usedModelId ?? undefined,
        fallbackUsed: saved.fallbackUsed,
        latencyMs: Date.now() - startedAtMs,
      });

      return okResponse(
        {
          userMessage: toChatMessageDTO(userMsgRow),
          assistantMessage: toChatMessageDTO(assistantMsgRow),
          usedModelId: saved.usedModelId,
          scheduleMutated,
          subjectsMutated: true,
          ...(scheduleSnapshot ? { scheduleSnapshot } : {}),
          ...(subjectsSnapshot ? { subjects: subjectsSnapshot } : {}),
        },
        {
          requestId,
          meta: { quota: saved.quota ?? null },
        }
      );
    }

    // =========================================================================
    // NHÁNH CHAT VĂN BẢN / GIỌNG NÓI + TWO-PHASE TOOL CALLING (maxSteps: 1, ADR-002)
    // =========================================================================
    const body = await parseJsonBody(request);
    const parsed = sendChatSchema.safeParse(body);
    if (!parsed.success) {
      throw validationError("Tin nhắn không hợp lệ.", parsed.error.flatten());
    }

    const userText = parsed.data.message;
    const previousRows = await listRecentChatMessagesByWorkspace(
      pgDb,
      ctx.workspaceId,
      10
    );

    const [pref, allFixed, allGoals] = await Promise.all([
      getOrCreatePreferencesForWorkspace(pgDb, ctx.workspaceId, ctx.userId),
      listFixedBlocksByWorkspace(pgDb, ctx.workspaceId),
      listGoalsByWorkspace(pgDb, ctx.workspaceId),
    ]);
    const activeGoals = allGoals.filter((g) => g.status !== "archived");

    const systemPrompt = buildChatSystemPrompt({
      nowMs,
      preferences: pref,
      fixedBlocks: allFixed,
      activeGoals,
      persona: ctx.persona,
      timezone: ctx.timezone,
    });

    const coreMessages: CoreMessage[] = [
      ...previousRows
        .filter((m) => m.role === "user" || m.role === "assistant")
        .map((m) => ({
          role: m.role as "user" | "assistant",
          content: m.content,
        })),
      { role: "user", content: userText },
    ];

    const collectedToolResults: ToolExecutionSummary[] = [];

    // PHA 1: BẮT BUỘC giữ maxSteps: 1 để bảo toàn thought_signature trên Gemini 3.x (ADR-002)
    // AI Cost Guard: Rate limit + BYOK/Managed + Atomic Quota Reserve + Refund khi lỗi 5xx
    const guardedStep1 = await runGuardedAiExecution(pgDb, ctx, {
      actionType: "chat",
      quotaBucket: "ai_credits_monthly",
      execute: (runtime) =>
        withModelFallback(
          ["primary", "fast", "fallback", "vision"],
          async (model, _modelId, _tier, abortSignal) => {
            collectedToolResults.length = 0;
            const tools = buildStudyFlowTools(
              pgDb,
              ctx,
              nowMs,
              collectedToolResults,
              runtime
            );

            return generateText({
              model,
              system: systemPrompt,
              messages: coreMessages,
              tools,
              maxSteps: 1,
              maxRetries: 0,
              abortSignal,
              temperature: 0.25,
            });
          },
          {
            timeoutMs: 18_000,
            apiKey: runtime.apiKey,
            keySource: runtime.keySource,
          }
        ),
    });

    const step1Result = guardedStep1.result;
    const usedModelId = guardedStep1.usedModelId;
    const fallbackUsed = guardedStep1.fallbackUsed;

    const userMsgRow = await insertChatMessageInWorkspace(
      pgDb,
      ctx.workspaceId,
      ctx.userId,
      {
        role: "user",
        content: userText,
        toolCalls: null,
        createdAt: new Date(nowMs),
      }
    );

    let assistantText = step1Result.text.trim();

    // PHA 2: Plain-text summary (không truyền tools, dùng chung runtime & quotaCost = 0)
    if (!assistantText && collectedToolResults.length > 0) {
      const step2StartMs = Date.now();
      try {
        const compactResults = collectedToolResults.map((t) => ({
          tool: t.toolName,
          title: t.title,
          summary: t.summary,
          data: t.data,
        }));

        const { result: step2, usedModelId: step2ModelId } =
          await withModelFallback(
            ["primary", "fast", "fallback"],
            async (model, _modelId, _tier, abortSignal) =>
              generateText({
                model,
                maxRetries: 0,
                abortSignal,
                temperature: 0.35,
                prompt: `Bạn là ${BRAND_CONFIG.appName} (trợ lý học tập cho sinh viên ${BRAND_CONFIG.defaultInstitution}).
Sinh viên vừa nhắn: "${userText}"

Hệ thống đã thực thi xong các hành động sau (dữ liệu thật 100%):
${JSON.stringify(compactResults, null, 2)}

Hãy viết câu trả lời tiếng Việt ngắn gọn (3–5 dòng), rõ ràng, thân thiện:
- Tóm tắt đúng dữ liệu thật từ JSON trên (KHÔNG bịa thêm giờ/môn không có trong JSON).
- Nếu kết quả có \`grade.hasExamScore === false\`, BẮT BUỘC ghi rõ rằng vì chưa có điểm kiểm tra giữa kỳ nên hệ thống tạm ước tính từ nền 7.0 + điểm cộng (khuyên sinh viên nhập/chụp điểm giữa kỳ để tính chính xác tuyệt đối).
- Nếu có \`overload.isOverloaded: true\`, nêu rõ số phút thiếu và gợi ý nhanh cách xử lý.
- Kết bằng 1 câu động viên ngắn gọn.`,
              }),
            {
              timeoutMs: 12_000,
              apiKey: guardedStep1.runtime.apiKey,
              keySource: guardedStep1.runtime.keySource,
            }
          );

        assistantText = step2.text.trim();
        await recordAuxiliaryAiUsage(pgDb, ctx, {
          actionType: "chat",
          modelId: step2ModelId,
          keySource: guardedStep1.keySource,
          usage: extractAiSdkUsage(step2),
          status: "success",
          latencyMs: Date.now() - step2StartMs,
        });
      } catch {
        await recordAuxiliaryAiUsage(pgDb, ctx, {
          actionType: "chat",
          modelId: "phase2-fallback",
          keySource: guardedStep1.keySource,
          status: "error",
          errorCode: "PHASE2_FALLBACK",
          latencyMs: Date.now() - step2StartMs,
        });
        // Fallback deterministically below
      }
    }

    if (!assistantText) {
      assistantText =
        collectedToolResults.length > 0
          ? buildFallbackToolReply(collectedToolResults)
          : "Mình đã tiếp nhận yêu cầu của bạn!";
    }

    const assistantMsgRow = await insertChatMessageInWorkspace(
      pgDb,
      ctx.workspaceId,
      ctx.userId,
      {
        role: "assistant",
        content: assistantText,
        toolCalls: {
          usedModelId,
          toolResults: collectedToolResults,
        },
        createdAt: new Date(Date.now()),
      }
    );

    const scheduleMutated = collectedToolResults.some((t) => t.mutatedSchedule);
    const subjectsMutated = collectedToolResults.some(
      (t) =>
        t.toolName === "saveSubjectNote" ||
        t.toolName === "generateSubjectCramSheet"
    );

    const [scheduleSnapshot, subjectsSnapshot] = await Promise.all([
      scheduleMutated
        ? getScheduleSnapshotForWorkspace(pgDb, ctx).catch(() => null)
        : Promise.resolve(null),
      subjectsMutated
        ? listSubjectsWithItemsByWorkspace(pgDb, ctx.workspaceId).catch(
            () => null
          )
        : Promise.resolve(null),
    ]);

    logEvent({
      level: "info",
      requestId,
      route: `POST ${ROUTE}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 200,
      modelId: usedModelId,
      fallbackUsed,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse(
      {
        userMessage: toChatMessageDTO(userMsgRow),
        assistantMessage: toChatMessageDTO(assistantMsgRow),
        usedModelId,
        keySource: guardedStep1.keySource,
        scheduleMutated,
        subjectsMutated,
        ...(scheduleSnapshot ? { scheduleSnapshot } : {}),
        ...(subjectsSnapshot ? { subjects: subjectsSnapshot } : {}),
      },
      {
        requestId,
        meta: { quota: guardedStep1.quota },
      }
    );
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `POST ${ROUTE}`,
      startedAtMs,
    });
  }
}
