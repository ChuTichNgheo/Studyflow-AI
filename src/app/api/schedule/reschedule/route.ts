import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, getOrCreatePreferences } from "@/db";
import { chatMessages, fixedBlocks } from "@/db/schema";
import { generateOverloadAdvice } from "@/lib/ai/overload-advisor";
import { hhmmRegex } from "@/lib/ai/schemas";
import {
  executeRescheduleAndPersist,
  type ToolExecutionSummary,
} from "@/lib/ai/tools";
import {
  formatMinutesHHMM,
  parseHHMM,
  toVNDateParts,
  type RescheduleMode,
} from "@/lib/scheduler";

const rescheduleRequestSchema = z.object({
  preset: z
    .enum([
      "tonight_off",
      "today_off",
      "missed_only",
      "rebalance_all",
      "custom_busy",
    ])
    .default("tonight_off"),
  reason: z.string().max(180).optional(),
  customBusy: z
    .object({
      title: z.string().min(1).max(120).optional(),
      dateStr: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      startTime: z.string().regex(hhmmRegex),
      endTime: z.string().regex(hhmmRegex),
    })
    .optional(),
  logToChat: z.boolean().default(true),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = rescheduleRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Yêu cầu xếp lại lịch không hợp lệ", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { preset, reason, customBusy, logToChat } = parsed.data;
    const nowMs = Date.now();
    const vnNow = toVNDateParts(nowMs);
    const pref = await getOrCreatePreferences();

    let addedBusyBlock: {
      id: string;
      title: string;
      specificDate: string;
      startTime: string;
      endTime: string;
    } | null = null;

    let schedulerMode: RescheduleMode = "affected_only";

    // Nếu người dùng chọn chặn khung giờ đột xuất (tối nay nghỉ / hôm nay bận / giờ tùy chỉnh)
    // -> Lưu vào fixed_blocks (busy_once) để lịch hiển thị rõ ràng & thuật toán né tuyệt đối!
    if (preset === "tonight_off") {
      const nowMinutes = vnNow.hour * 60 + vnNow.minute;
      const startMin = Math.min(22 * 60 + 30, Math.max(18 * 60, Math.floor(nowMinutes / 5) * 5));
      const sleepStartMin = parseHHMM(pref.sleepStart);
      const endMin = sleepStartMin > startMin ? sleepStartMin : 23 * 60;

      const block = {
        id: crypto.randomUUID(),
        title: reason?.trim() || "Nghỉ / Bận đột xuất tối nay",
        category: "busy_once" as const,
        isRecurring: false,
        dayOfWeek: null,
        specificDate: vnNow.dateStr,
        startTime: formatMinutesHHMM(startMin),
        endTime: formatMinutesHHMM(endMin),
        source: "chat" as const,
        createdAt: new Date(nowMs),
      };
      db.insert(fixedBlocks).values(block).run();
      addedBusyBlock = {
        id: block.id,
        title: block.title,
        specificDate: block.specificDate,
        startTime: block.startTime,
        endTime: block.endTime,
      };
      schedulerMode = "affected_only";
    } else if (preset === "today_off") {
      const nowMinutes = vnNow.hour * 60 + vnNow.minute;
      const sleepStartMin = parseHHMM(pref.sleepStart);
      const startMin = Math.min(
        Math.max(6 * 60 + 30, Math.floor(nowMinutes / 5) * 5),
        Math.max(6 * 60 + 30, sleepStartMin - 30)
      );
      const endMin = sleepStartMin > startMin ? sleepStartMin : 23 * 60;

      const block = {
        id: crypto.randomUUID(),
        title: reason?.trim() || "Bận đột xuất cả phần còn lại hôm nay",
        category: "busy_once" as const,
        isRecurring: false,
        dayOfWeek: null,
        specificDate: vnNow.dateStr,
        startTime: formatMinutesHHMM(startMin),
        endTime: formatMinutesHHMM(endMin),
        source: "chat" as const,
        createdAt: new Date(nowMs),
      };
      db.insert(fixedBlocks).values(block).run();
      addedBusyBlock = {
        id: block.id,
        title: block.title,
        specificDate: block.specificDate,
        startTime: block.startTime,
        endTime: block.endTime,
      };
      schedulerMode = "today_remaining";
    } else if (preset === "custom_busy" && customBusy) {
      const block = {
        id: crypto.randomUUID(),
        title: customBusy.title?.trim() || reason?.trim() || "Lịch bận đột xuất",
        category: "busy_once" as const,
        isRecurring: false,
        dayOfWeek: null,
        specificDate: customBusy.dateStr || vnNow.dateStr,
        startTime: customBusy.startTime,
        endTime: customBusy.endTime,
        source: "chat" as const,
        createdAt: new Date(nowMs),
      };
      db.insert(fixedBlocks).values(block).run();
      addedBusyBlock = {
        id: block.id,
        title: block.title,
        specificDate: block.specificDate,
        startTime: block.startTime,
        endTime: block.endTime,
      };
      schedulerMode = "affected_only";
    } else if (preset === "missed_only") {
      schedulerMode = "missed_and_affected";
    } else if (preset === "rebalance_all") {
      schedulerMode = "all_unfinished";
    }

    // Chạy Deterministic Scheduler Engine để xếp lại toàn bộ phần bị ảnh hưởng
    const result = await executeRescheduleAndPersist(schedulerMode, nowMs);

    // Nếu phát hiện quá tải thực sự -> gọi AI Overload Advisor đề xuất giải cứu
    let aiAdvice = null;
    let advisorModelId: string | null = null;
    if (result.overload.isOverloaded) {
      const advisor = await generateOverloadAdvice(result.overload, {
        sleepStart: pref.sleepStart,
        sleepEnd: pref.sleepEnd,
        reason,
      });
      aiAdvice = advisor.advice;
      advisorModelId = advisor.usedModelId;
    }

    // Ghi nhật ký ngắn vào dòng chat để sinh viên theo dõi lịch sử chữa cháy
    if (logToChat) {
      const toolSummary: ToolExecutionSummary = {
        toolName: "rescheduleSchedule",
        ok: true,
        mutatedSchedule: result.cancelledCount > 0 || Boolean(addedBusyBlock),
        title: "Vỡ kế hoạch — Auto-Reschedule 1 chạm",
        summary:
          result.cancelledCount > 0
            ? `Đã dời ${result.cancelledCount} phiên sang ${result.createdCount} khung giờ trống mới · 0% trùng lịch`
            : addedBusyBlock
            ? `Đã khóa khung bận ${addedBusyBlock.startTime}–${addedBusyBlock.endTime} (${addedBusyBlock.specificDate}) · Không có phiên học nào bị ảnh hưởng`
            : "Lịch hiện tại đều ổn định, chưa có phiên nào cần dời lại.",
        data: {
          ...result,
          addedBusyBlock,
        },
      };

      const msgText =
        result.cancelledCount > 0
          ? `Mình đã hoàn tất **Auto-Reschedule 1 chạm**! Đã gom **${result.cancelledCount} phiên** bị ảnh hưởng và phân bổ lại vào **${result.createdCount} khung giờ trống mới** (0% trùng TKB & giờ ngủ).${
              result.overload.isOverloaded
                ? `\n\n⚠️ **Cảnh báo quá tải:** Hiện còn thiếu **${result.overload.shortfallMinutes} phút** trước deadline — xem gợi ý giải cứu trên banner màu cam nhé!`
                : " Toàn bộ vẫn kịp deadline!"
            }`
          : addedBusyBlock
          ? `Đã khóa lịch bận **${addedBusyBlock.title}** (${addedBusyBlock.startTime}–${addedBusyBlock.endTime}, ngày ${addedBusyBlock.specificDate}). Không có phiên học nào bị đụng giờ!`
          : "Mình đã rà soát toàn bộ lịch — hiện không có phiên học nào bị lỡ hay trùng giờ cần dời lại.";

      db.insert(chatMessages)
        .values({
          id: crypto.randomUUID(),
          role: "assistant",
          content: msgText,
          toolCallsJson: JSON.stringify({
            usedModelId: advisorModelId ?? "deterministic-scheduler",
            toolResults: [toolSummary],
          }),
          createdAt: new Date(Date.now()),
        })
        .run();
    }

    return NextResponse.json({
      ok: true,
      preset,
      addedBusyBlock,
      ...result,
      aiAdvice,
      advisorModelId,
    });
  } catch (error) {
    console.error("[StudyFlow AI] /api/schedule/reschedule error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tự động xếp lại lịch.",
      },
      { status: 500 }
    );
  }
}
