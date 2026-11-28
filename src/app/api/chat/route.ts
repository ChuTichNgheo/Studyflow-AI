import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { generateText, type CoreMessage } from "ai";
import { asc, ne } from "drizzle-orm";
import { z } from "zod";
import { db, getOrCreatePreferences } from "@/db";
import { chatMessages, fixedBlocks, goals } from "@/db/schema";
import { isApiKeyConfigured, withModelFallback } from "@/lib/ai/provider";
import { buildChatSystemPrompt } from "@/lib/ai/prompts";
import { analyzeAndSaveSubjectImage } from "@/lib/ai/subject-vault";
import {
  buildStudyFlowTools,
  type ToolExecutionSummary,
} from "@/lib/ai/tools";

const MAX_CHAT_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB

const sendChatSchema = z.object({
  message: z.string().trim().min(1, "Vui lòng nhập nội dung").max(2000),
});

interface StoredToolMeta {
  usedModelId?: string;
  attachedImageUrl?: string | null;
  toolResults?: ToolExecutionSummary[];
}

function parseToolMeta(raw: string | null): StoredToolMeta {
  if (!raw) return {};
  try {
    return JSON.parse(raw) as StoredToolMeta;
  } catch {
    return {};
  }
}

function buildFallbackToolReply(toolResults: ToolExecutionSummary[]): string {
  return toolResults.map((t) => `• **${t.title}**: ${t.summary}`).join("\n");
}

const CATEGORY_VN_LABEL: Record<string, string> = {
  bonus_point: "Điểm cộng / Lên bảng",
  board_note: "Ảnh chụp bảng / Bài giảng",
  homework: "Đề bài tập",
  exam_score: "Bài kiểm tra / Điểm",
  resource: "Tài liệu / Ghi chú",
};

export async function GET() {
  const rows = db
    .select()
    .from(chatMessages)
    .orderBy(asc(chatMessages.createdAt))
    .all();

  return NextResponse.json({
    messages: rows.map((row) => {
      const meta = parseToolMeta(row.toolCallsJson);
      return {
        id: row.id,
        role: row.role,
        content: row.content,
        createdAt: row.createdAt.getTime(),
        usedModelId: meta.usedModelId ?? null,
        attachedImageUrl: meta.attachedImageUrl ?? null,
        toolResults: meta.toolResults ?? [],
      };
    }),
  });
}

export async function DELETE() {
  db.delete(chatMessages).run();
  return NextResponse.json({ cleared: true });
}

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") || "";
    const nowMs = Date.now();

    // =========================================================================
    // NHÁNH ĐA PHƯƠNG THỨC: Sinh viên quăng ảnh + câu lệnh vào Chat AI
    // -> Lưu ảnh cục bộ + Gemini Vision phân tích & xếp thẳng vào đúng Môn học!
    // =========================================================================
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      const rawMessage = String(formData.get("message") || "").trim();

      if (!(file instanceof File) || !file.type.startsWith("image/")) {
        return NextResponse.json(
          { error: "Vui lòng đính kèm tệp ảnh hợp lệ (PNG, JPG, WEBP)." },
          { status: 400 }
        );
      }

      if (file.size > MAX_CHAT_IMAGE_BYTES) {
        return NextResponse.json(
          { error: "Ảnh quá lớn (tối đa 10MB)." },
          { status: 400 }
        );
      }

      const userText = rawMessage || "Lưu ảnh minh chứng này vào đúng môn học giúp mình";
      const saved = await analyzeAndSaveSubjectImage({
        file,
        userInstruction: userText,
        autoScheduleIfDetected: true,
      });

      const userMessageId = crypto.randomUUID();
      db.insert(chatMessages)
        .values({
          id: userMessageId,
          role: "user",
          content: userText,
          toolCallsJson: JSON.stringify({
            attachedImageUrl: saved.item.imagePath,
          } satisfies StoredToolMeta),
          createdAt: new Date(nowMs),
        })
        .run();

      const catLabel =
        CATEGORY_VN_LABEL[saved.item.category] || "Tài liệu môn học";

      const vaultToolSummary: ToolExecutionSummary = {
        toolName: "saveSubjectImage",
        ok: true,
        mutatedSchedule: false,
        title: `Đã cất ảnh vào môn ${saved.subject.name}`,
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
        : `\n\nKhi nào thầy/cô cần đối chiếu, bạn chỉ cần nói *"Lấy ảnh môn ${saved.subject.name}"* hoặc mở tab **Môn học** là phóng to ảnh gốc trong 2 giây!`;

      const assistantText = `Mình đã lưu ảnh gốc vào **Kho môn ${saved.subject.name}**${
        saved.createdNewSubject ? " *(vừa tự tạo môn mới)*" : ""
      } thuộc mục **${catLabel}**!\n• **Tiêu đề:** ${saved.item.title}${
        saved.item.scoreValue ? `\n• **Điểm ghi nhận:** ${saved.item.scoreValue}` : ""
      }\n• **AI đọc từ ảnh:** ${saved.item.aiSummary}${scheduleSentence}`;

      const assistantMessageId = crypto.randomUUID();
      const assistantCreatedAt = Date.now();
      db.insert(chatMessages)
        .values({
          id: assistantMessageId,
          role: "assistant",
          content: assistantText,
          toolCallsJson: JSON.stringify({
            usedModelId: saved.usedModelId ?? "local-vault",
            toolResults: toolResultsList,
          } satisfies StoredToolMeta),
          createdAt: new Date(assistantCreatedAt),
        })
        .run();

      return NextResponse.json({
        userMessage: {
          id: userMessageId,
          role: "user",
          content: userText,
          createdAt: nowMs,
          usedModelId: null,
          attachedImageUrl: saved.item.imagePath,
          toolResults: [],
        },
        assistantMessage: {
          id: assistantMessageId,
          role: "assistant",
          content: assistantText,
          createdAt: assistantCreatedAt,
          usedModelId: saved.usedModelId ?? "local-vault",
          attachedImageUrl: null,
          toolResults: toolResultsList,
        },
        usedModelId: saved.usedModelId,
        scheduleMutated: Boolean(autoPlan),
        subjectsMutated: true,
      });
    }

    // =========================================================================
    // NHÁNH CHAT VĂN BẢN / GIỌNG NÓI + TOOL CALLING 2 PHA (Gemini 3.x)
    // =========================================================================
    if (!isApiKeyConfigured()) {
      return NextResponse.json(
        {
          error:
            "Chưa điền GOOGLE_GENERATIVE_AI_API_KEY thật trong .env.local. Hãy dán key AIza... từ Google AI Studio vào .env.local rồi khởi động lại server.",
        },
        { status: 500 }
      );
    }

    const body = await request.json();
    const parsed = sendChatSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Tin nhắn không hợp lệ", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const userMessageId = crypto.randomUUID();
    const userText = parsed.data.message;

    const previousRows = db
      .select()
      .from(chatMessages)
      .orderBy(asc(chatMessages.createdAt))
      .all()
      .slice(-10);

    db.insert(chatMessages)
      .values({
        id: userMessageId,
        role: "user",
        content: userText,
        toolCallsJson: null,
        createdAt: new Date(nowMs),
      })
      .run();

    const pref = await getOrCreatePreferences();
    const allFixed = db.select().from(fixedBlocks).all();
    const activeGoals = db
      .select()
      .from(goals)
      .where(ne(goals.status, "archived"))
      .all();

    const systemPrompt = buildChatSystemPrompt({
      nowMs,
      preferences: pref,
      fixedBlocks: allFixed,
      activeGoals,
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

    const { result: step1, usedModelId } = await withModelFallback(
      ["primary", "fast", "fallback", "vision"],
      async (model, _modelId, _tier, abortSignal) => {
        collectedToolResults.length = 0;
        const tools = buildStudyFlowTools(nowMs, collectedToolResults);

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
      { timeoutMs: 18_000 }
    );

    let assistantText = step1.text.trim();

    if (!assistantText && collectedToolResults.length > 0) {
      try {
        const compactResults = collectedToolResults.map((t) => ({
          tool: t.toolName,
          title: t.title,
          summary: t.summary,
          data: t.data,
        }));

        const { result: step2 } = await withModelFallback(
          ["primary", "fast", "fallback"],
          async (model, _modelId, _tier, abortSignal) =>
            generateText({
              model,
              maxRetries: 0,
              abortSignal,
              temperature: 0.35,
              prompt: `Bạn là StudyFlow AI (trợ lý học tập cho sinh viên LHU).
Sinh viên vừa nhắn: "${userText}"

Hệ thống đã thực thi xong các hành động sau (dữ liệu thật 100%):
${JSON.stringify(compactResults, null, 2)}

Hãy viết câu trả lời tiếng Việt ngắn gọn (3–5 dòng), rõ ràng, thân thiện:
- Tóm tắt đúng dữ liệu thật từ JSON trên (KHÔNG bịa thêm giờ/môn không có trong JSON).
- Nếu kết quả có \`grade.hasExamScore === false\`, BẮT BUỘC ghi rõ rằng vì chưa có điểm kiểm tra giữa kỳ nên hệ thống tạm ước tính từ nền 7.0 + điểm cộng (khuyên sinh viên nhập/chụp điểm giữa kỳ để tính chính xác tuyệt đối).
- Nếu có \`overload.isOverloaded: true\`, nêu rõ số phút thiếu và gợi ý nhanh cách xử lý.
- Kết bằng 1 câu động viên ngắn gọn.`,
            }),
          { timeoutMs: 12_000 }
        );

        assistantText = step2.text.trim();
      } catch (summaryErr) {
        console.warn("[StudyFlow AI] Summary phase fallback:", summaryErr);
      }
    }

    if (!assistantText) {
      assistantText =
        collectedToolResults.length > 0
          ? buildFallbackToolReply(collectedToolResults)
          : "Mình đã tiếp nhận yêu cầu của bạn!";
    }

    const assistantMessageId = crypto.randomUUID();
    const assistantCreatedAt = Date.now();
    const metaPayload: StoredToolMeta = {
      usedModelId,
      toolResults: collectedToolResults,
    };

    db.insert(chatMessages)
      .values({
        id: assistantMessageId,
        role: "assistant",
        content: assistantText,
        toolCallsJson: JSON.stringify(metaPayload),
        createdAt: new Date(assistantCreatedAt),
      })
      .run();

    const scheduleMutated = collectedToolResults.some((t) => t.mutatedSchedule);
    const subjectsMutated = collectedToolResults.some(
      (t) =>
        t.toolName === "saveSubjectNote" ||
        t.toolName === "generateSubjectCramSheet"
    );

    return NextResponse.json({
      userMessage: {
        id: userMessageId,
        role: "user",
        content: userText,
        createdAt: nowMs,
        usedModelId: null,
        attachedImageUrl: null,
        toolResults: [],
      },
      assistantMessage: {
        id: assistantMessageId,
        role: "assistant",
        content: assistantText,
        createdAt: assistantCreatedAt,
        usedModelId,
        attachedImageUrl: null,
        toolResults: collectedToolResults,
      },
      usedModelId,
      scheduleMutated,
      subjectsMutated,
    });
  } catch (error) {
    console.error("[StudyFlow AI] /api/chat error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? `Không thể kết nối AI: ${error.message}`
            : "Đã có lỗi xảy ra khi xử lý tin nhắn AI.",
      },
      { status: 500 }
    );
  }
}
