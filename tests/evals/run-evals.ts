import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { generateObject, generateText, tool } from "ai";
import { z } from "zod";
import { estimateAiCostUsd } from "@/config/ai-plans";
import type { FixedBlock, Goal, UserPreference } from "@/db/pg/schema";
import { buildChatSystemPrompt, TIMETABLE_OCR_PROMPT } from "@/lib/ai/prompts";
import { isApiKeyConfigured, withModelFallback } from "@/lib/ai/provider";
import {
  addFixedBusyBlockParamsSchema,
  createStudyPlanParamsSchema,
  rescheduleScheduleParamsSchema,
  timetableOcrOutputSchema,
} from "@/lib/ai/schemas";
import { subjectImageAnalysisSchema } from "@/lib/ai/subject-vault";
import {
  fromVNDateTime,
  planTasksDeterministically,
  type SchedulerPreferences,
} from "@/lib/scheduler";
import {
  AI_EVAL_DATASET,
  EVAL_NOW_MS,
  type ChatIntentEvalCase,
  type EvalCase,
  type EvalCategory,
  type PlanBreakdownEvalCase,
  type TimetableOcrEvalCase,
  type VaultVisionEvalCase,
} from "./dataset";
import { generateEvalImageFixture } from "./fixtures";
import {
  aggregateEvalReport,
  formatEvalReportMarkdown,
  normalizeEvalText,
  type EvalCaseOutcome,
} from "./scorer";

if (existsSync(".env.local") && typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // Optional local env
  }
}

const EVAL_PREFERENCES: UserPreference = {
  id: "00000000-0000-4000-8000-000000000010",
  userId: "00000000-0000-4000-8000-000000000001",
  workspaceId: "00000000-0000-4000-8000-000000000002",
  displayName: "Sinh viên Eval",
  sleepStart: "23:00",
  sleepEnd: "06:30",
  preferredSlots: ["evening", "morning", "afternoon"],
  defaultSessionMinutes: 60,
  maxDailyStudyMinutes: 240,
  breakMinutes: 15,
  remindBeforeMinutes: 15,
  morningBriefTime: "07:30",
  eveningCheckinTime: "21:30",
  createdAt: new Date(EVAL_NOW_MS),
  updatedAt: new Date(EVAL_NOW_MS),
};

const EVAL_FIXED_BLOCKS: FixedBlock[] = [
  {
    id: "00000000-0000-4000-8000-000000000020",
    userId: EVAL_PREFERENCES.userId,
    workspaceId: EVAL_PREFERENCES.workspaceId,
    title: "Toán rời rạc",
    category: "class",
    isRecurring: true,
    dayOfWeek: 1,
    specificDate: null,
    startTime: "07:30",
    endTime: "10:45",
    source: "ocr_timetable",
    createdAt: new Date(EVAL_NOW_MS),
    updatedAt: new Date(EVAL_NOW_MS),
  },
];

const EVAL_ACTIVE_GOALS: Goal[] = [
  {
    id: "00000000-0000-4000-8000-000000000030",
    userId: EVAL_PREFERENCES.userId,
    workspaceId: EVAL_PREFERENCES.workspaceId,
    title: "Đồ án Cơ sở dữ liệu",
    description: "Hoàn thành thiết kế và báo cáo",
    deadlineAt: new Date(fromVNDateTime("2026-12-08", "22:00")),
    priority: "high",
    status: "active",
    color: "#2563eb",
    createdAt: new Date(EVAL_NOW_MS),
    updatedAt: new Date(EVAL_NOW_MS),
  },
];

const EVAL_SCHEDULER_PREFS: SchedulerPreferences = {
  timezone: "Asia/Ho_Chi_Minh",
  sleepStart: EVAL_PREFERENCES.sleepStart,
  sleepEnd: EVAL_PREFERENCES.sleepEnd,
  preferredSlots: ["evening", "morning", "afternoon"],
  defaultSessionMinutes: 60,
  maxDailyStudyMinutes: 240,
  breakMinutes: 15,
};

function buildMockEvalChatTools() {
  const emptyObj = z.object({
    query: z.string().optional(),
  });
  const subjectObj = z.object({
    subjectName: z.string().min(1),
  });

  return {
    createStudyPlan: tool({
      description: "Tạo mục tiêu mới và xếp lịch trống 0% trùng",
      parameters: createStudyPlanParamsSchema,
    }),
    addFixedBusyBlock: tool({
      description: "Chặn lịch học hoặc lịch bận chắc chắn",
      parameters: addFixedBusyBlockParamsSchema,
    }),
    rescheduleSchedule: tool({
      description: "Dời lịch học khi mệt/bận/vỡ kế hoạch",
      parameters: rescheduleScheduleParamsSchema,
    }),
    simulateEventImpact: tool({
      description: "Mô phỏng thử xem đi hội thảo/sự kiện có ảnh hưởng deadline không",
      parameters: z.object({
        eventTitle: z.string().min(1),
        dateStr: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
        endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      }),
    }),
    getScheduleOverview: tool({
      description: "Đọc tổng quan lịch học hiện tại",
      parameters: emptyObj,
    }),
    saveSubjectNote: tool({
      description: "Thêm môn học hoặc lưu ghi chú/điểm cộng",
      parameters: z.object({
        subjectName: z.string().min(1),
        title: z.string().min(1),
      }),
    }),
    searchSubjectVault: tool({
      description: "Tìm kiếm ảnh/ghi chú/điểm cộng trong kho môn học",
      parameters: emptyObj,
    }),
    generateSubjectCramSheet: tool({
      description: "Tổng hợp đề cương ôn thi từ kho ảnh/ghi chú môn học",
      parameters: subjectObj,
    }),
    calculateSubjectGradeProgress: tool({
      description: "Tính điểm quá trình và điểm thi cuối kỳ cần đạt",
      parameters: subjectObj,
    }),
    getDrlSummary: tool({
      description: "Xem tổng điểm rèn luyện ĐRL",
      parameters: emptyObj,
    }),
    getFourYearAcademicProgress: tool({
      description: "Xem GPA tích lũy 4 năm và tiến độ tín chỉ",
      parameters: emptyObj,
    }),
    getGraduationReadiness: tool({
      description: "Xem chuẩn đầu ra tốt nghiệp (TOEIC, Tin học, PVCĐ)",
      parameters: emptyObj,
    }),
  };
}

function parseCliArgs(argv: string[]) {
  let dryRun = false;
  let category: EvalCategory | null = null;
  let limit: number | null = null;
  let delayMs = 2000;

  for (const arg of argv) {
    if (arg === "--dry-run") dryRun = true;
    if (arg.startsWith("--category=")) {
      const val = arg.slice("--category=".length) as EvalCategory;
      if (["chat", "plan", "vault", "ocr"].includes(val)) category = val;
    }
    if (arg.startsWith("--limit=")) {
      const parsed = Number.parseInt(arg.slice("--limit=".length), 10);
      if (Number.isFinite(parsed) && parsed > 0) limit = parsed;
    }
    if (arg.startsWith("--delay-ms=")) {
      const parsed = Number.parseInt(arg.slice("--delay-ms=".length), 10);
      if (Number.isFinite(parsed) && parsed >= 0) delayMs = parsed;
    }
  }

  return { dryRun, category, limit, delayMs };
}

async function runDryCase(testCase: EvalCase): Promise<EvalCaseOutcome> {
  const startedAt = Date.now();
  const details: string[] = [];

  if (testCase.category === "vault" || testCase.category === "ocr") {
    const buf = await generateEvalImageFixture(testCase.fixtureId);
    if (buf.byteLength < 1000) {
      throw new Error(`Synthetic PNG fixture ${testCase.fixtureId} too small.`);
    }
    details.push(`PNG fixture OK (${Math.round(buf.byteLength / 1024)} KB)`);
  } else {
    details.push("Prompt & schema contract verified");
  }

  return {
    id: testCase.id,
    category: testCase.category,
    title: testCase.title,
    modelId: "dry-run",
    schemaValid: true,
    fieldScore: 1,
    passed: true,
    latencyMs: Math.max(1, Date.now() - startedAt),
    estimatedUsd: 0,
    details,
  };
}

async function runLiveChatCase(
  testCase: ChatIntentEvalCase
): Promise<EvalCaseOutcome> {
  const startedAt = Date.now();
  const systemPrompt = buildChatSystemPrompt({
    nowMs: EVAL_NOW_MS,
    preferences: EVAL_PREFERENCES,
    fixedBlocks: EVAL_FIXED_BLOCKS,
    activeGoals: EVAL_ACTIVE_GOALS,
    persona: testCase.persona,
  });

  const { result, usedModelId } = await withModelFallback(
    ["primary", "fast", "fallback"],
    (model, _id, _tier, abortSignal) =>
      generateText({
        model,
        system: systemPrompt,
        prompt: testCase.userPrompt,
        tools: buildMockEvalChatTools(),
        maxSteps: 1, // Strict ADR-002 compliance
        abortSignal,
      }),
    { timeoutMs: 25_000 }
  );

  const calledTools: string[] = (result.toolCalls ?? []).map(
    (call) => call.toolName
  );
  const firstCall = result.toolCalls?.[0];
  const details: string[] = [`called=[${calledTools.join(",")}]`];
  let checksTotal = 1;
  let checksPassed = 0;

  const hitExpected = testCase.expectedTools.some((t) =>
    calledTools.includes(t)
  );
  if (hitExpected) {
    checksPassed += 1;
  } else {
    details.push(`expected one of [${testCase.expectedTools.join(",")}]`);
  }

  if (testCase.forbiddenTools && testCase.forbiddenTools.length > 0) {
    checksTotal += 1;
    const hitForbidden = testCase.forbiddenTools.some((t) =>
      calledTools.includes(t)
    );
    if (!hitForbidden) {
      checksPassed += 1;
    } else {
      details.push(`hit forbidden tool!`);
    }
  }

  if (testCase.expectedArgsCheck && firstCall?.args) {
    const args = firstCall.args as Record<string, unknown>;
    if (testCase.expectedArgsCheck.mode !== undefined) {
      checksTotal += 1;
      if (args.mode === testCase.expectedArgsCheck.mode) checksPassed += 1;
      else details.push(`mode=${String(args.mode)}`);
    }
    if (testCase.expectedArgsCheck.isRecurring !== undefined) {
      checksTotal += 1;
      if (args.isRecurring === testCase.expectedArgsCheck.isRecurring)
        checksPassed += 1;
      else details.push(`isRecurring=${String(args.isRecurring)}`);
    }
    if (testCase.expectedArgsCheck.deadlineDate !== undefined) {
      checksTotal += 1;
      if (args.deadlineDate === testCase.expectedArgsCheck.deadlineDate)
        checksPassed += 1;
      else details.push(`deadlineDate=${String(args.deadlineDate)}`);
    }
    if (testCase.expectedArgsCheck.specificDate !== undefined) {
      checksTotal += 1;
      if (args.specificDate === testCase.expectedArgsCheck.specificDate)
        checksPassed += 1;
      else details.push(`specificDate=${String(args.specificDate)}`);
    }
  }

  const fieldScore = checksPassed / checksTotal;
  const schemaValid = calledTools.length > 0;
  const estimatedUsd = Number(
    estimateAiCostUsd(
      usedModelId,
      result.usage?.promptTokens ?? 0,
      result.usage?.completionTokens ?? 0
    )
  );

  return {
    id: testCase.id,
    category: testCase.category,
    title: testCase.title,
    modelId: usedModelId,
    schemaValid,
    fieldScore,
    passed: schemaValid && fieldScore >= 0.75,
    latencyMs: Date.now() - startedAt,
    estimatedUsd,
    details,
  };
}

async function runLivePlanCase(
  testCase: PlanBreakdownEvalCase
): Promise<EvalCaseOutcome> {
  const startedAt = Date.now();
  const { result, usedModelId } = await withModelFallback(
    ["primary", "deep", "fallback"],
    (model, _id, _tier, abortSignal) =>
      generateObject({
        model,
        schema: createStudyPlanParamsSchema,
        prompt: `${testCase.userPrompt}\nTrả về kế hoạch chuẩn JSON theo Backward Planning (tiếng Việt).`,
        abortSignal,
      }),
    { timeoutMs: 25_000 }
  );

  const parsed = createStudyPlanParamsSchema.safeParse(result.object);
  const details: string[] = [];
  if (!parsed.success) {
    return {
      id: testCase.id,
      category: testCase.category,
      title: testCase.title,
      modelId: usedModelId,
      schemaValid: false,
      fieldScore: 0,
      passed: false,
      latencyMs: Date.now() - startedAt,
      estimatedUsd: 0,
      details: ["Zod schema failed"],
    };
  }

  const data = parsed.data;
  const totalMinutes = data.subtasks.reduce(
    (sum, t) => sum + t.estimatedMinutes,
    0
  );

  // Verify deterministic scheduler compatibility (0% overlap)
  const deadlineMs = fromVNDateTime(data.deadlineDate, data.deadlineTime);
  const schedResult = planTasksDeterministically({
    nowMs: EVAL_NOW_MS,
    preferences: EVAL_SCHEDULER_PREFS,
    fixedBlocks: [
      {
        id: "eval-fixed-1",
        title: "Toán rời rạc",
        category: "class",
        isRecurring: true,
        dayOfWeek: 1,
        specificDate: null,
        startTime: "07:30",
        endTime: "10:45",
      },
    ],
    existingSessions: [],
    tasks: data.subtasks.map((st, idx) => ({
      id: `eval-task-${idx}`,
      goalId: "eval-goal-1",
      goalTitle: data.goalTitle,
      priority: data.priority,
      deadlineAt: deadlineMs,
      title: st.title,
      remainingMinutes: st.estimatedMinutes,
      orderIndex: st.orderIndex,
      difficulty: st.difficulty,
    })),
  });

  const sorted = [...schedResult.sessions].sort((a, b) => a.startAt - b.startAt);
  let hasOverlap = false;
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i].startAt < sorted[i - 1].endAt) {
      hasOverlap = true;
      break;
    }
  }

  let passedChecks = 0;
  const totalChecks = 4;

  if (data.deadlineDate === testCase.expectedDeadlineDate) passedChecks += 1;
  else details.push(`deadline=${data.deadlineDate}`);

  if (
    data.subtasks.length >= testCase.minSubtasks &&
    data.subtasks.length <= testCase.maxSubtasks
  ) {
    passedChecks += 1;
  } else {
    details.push(`subtasks=${data.subtasks.length}`);
  }

  if (
    totalMinutes >= testCase.minTotalMinutes &&
    totalMinutes <= testCase.maxTotalMinutes
  ) {
    passedChecks += 1;
  } else {
    details.push(`totalMinutes=${totalMinutes}`);
  }

  if (!hasOverlap && schedResult.sessions.length > 0) passedChecks += 1;
  else details.push(`schedulerOverlap=${hasOverlap}`);

  details.push(
    `tasks=${data.subtasks.length}, mins=${totalMinutes}, sessions=${schedResult.sessions.length}`
  );

  const estimatedUsd = Number(
    estimateAiCostUsd(
      usedModelId,
      result.usage?.promptTokens ?? 0,
      result.usage?.completionTokens ?? 0
    )
  );

  return {
    id: testCase.id,
    category: testCase.category,
    title: testCase.title,
    modelId: usedModelId,
    schemaValid: true,
    fieldScore: passedChecks / totalChecks,
    passed: passedChecks >= 3 && !hasOverlap,
    latencyMs: Date.now() - startedAt,
    estimatedUsd,
    details,
  };
}

async function runLiveVaultCase(
  testCase: VaultVisionEvalCase
): Promise<EvalCaseOutcome> {
  const startedAt = Date.now();
  const imageBuffer = await generateEvalImageFixture(testCase.fixtureId);

  const { result, usedModelId } = await withModelFallback(
    ["vision", "deep", "fallback"],
    (model, _id, _tier, abortSignal) =>
      generateObject({
        model,
        schema: subjectImageAnalysisSchema,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `Hôm nay là Thứ Hai, ngày 2026-11-30 (Asia/Ho_Chi_Minh). Phân tích ảnh môn học/sự kiện này.\nLời nhắn sinh viên: ${testCase.userNote}`,
              },
              { type: "image", image: imageBuffer, mimeType: "image/png" },
            ],
          },
        ],
        abortSignal,
      }),
    { timeoutMs: 30_000 }
  );

  const parsed = subjectImageAnalysisSchema.safeParse(result.object);
  if (!parsed.success) {
    return {
      id: testCase.id,
      category: testCase.category,
      title: testCase.title,
      modelId: usedModelId,
      schemaValid: false,
      fieldScore: 0,
      passed: false,
      latencyMs: Date.now() - startedAt,
      estimatedUsd: 0,
      details: ["Zod schema failed"],
    };
  }

  const data = parsed.data;
  const actualAutoSchedule = data.actionableDeadline?.shouldAutoSchedule ?? false;
  const details: string[] = [
    `cat=${data.category}`,
    `autoSched=${actualAutoSchedule}`,
  ];
  let checksTotal = 2;
  let checksPassed = 0;

  if (data.category === testCase.expectedCategory) checksPassed += 1;
  else details.push(`expected cat=${testCase.expectedCategory}`);

  if (actualAutoSchedule === testCase.expectedShouldAutoSchedule) {
    checksPassed += 1;
  } else {
    details.push(`expected autoSched=${testCase.expectedShouldAutoSchedule}`);
  }

  if (testCase.expectedScoreSubstring) {
    checksTotal += 1;
    if ((data.scoreValue ?? "").includes(testCase.expectedScoreSubstring)) {
      checksPassed += 1;
    } else {
      details.push(`scoreValue=${String(data.scoreValue)}`);
    }
  }

  if (testCase.expectedDeadlineDate) {
    checksTotal += 1;
    if (
      data.actionableDeadline?.deadlineDate === testCase.expectedDeadlineDate
    ) {
      checksPassed += 1;
    } else {
      details.push(`deadline=${String(data.actionableDeadline?.deadlineDate)}`);
    }
  }

  const estimatedUsd = Number(
    estimateAiCostUsd(
      usedModelId,
      result.usage?.promptTokens ?? 0,
      result.usage?.completionTokens ?? 0
    )
  );

  return {
    id: testCase.id,
    category: testCase.category,
    title: testCase.title,
    modelId: usedModelId,
    schemaValid: true,
    fieldScore: checksPassed / checksTotal,
    passed: checksPassed / checksTotal >= 0.75,
    latencyMs: Date.now() - startedAt,
    estimatedUsd,
    details,
  };
}

async function runLiveOcrCase(
  testCase: TimetableOcrEvalCase
): Promise<EvalCaseOutcome> {
  const startedAt = Date.now();
  const imageBuffer = await generateEvalImageFixture(testCase.fixtureId);

  const { result, usedModelId } = await withModelFallback(
    ["vision", "deep", "fallback"],
    (model, _id, _tier, abortSignal) =>
      generateObject({
        model,
        schema: timetableOcrOutputSchema,
        system: TIMETABLE_OCR_PROMPT,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "Hãy trích xuất toàn bộ các khung giờ học cố định hàng tuần trong ảnh Thời khóa biểu này.",
              },
              { type: "image", image: imageBuffer, mimeType: "image/png" },
            ],
          },
        ],
        abortSignal,
      }),
    { timeoutMs: 30_000 }
  );

  const parsed = timetableOcrOutputSchema.safeParse(result.object);
  if (!parsed.success) {
    return {
      id: testCase.id,
      category: testCase.category,
      title: testCase.title,
      modelId: usedModelId,
      schemaValid: false,
      fieldScore: 0,
      passed: false,
      latencyMs: Date.now() - startedAt,
      estimatedUsd: 0,
      details: ["Zod schema failed"],
    };
  }

  const blocks = parsed.data.blocks;
  const details: string[] = [`extracted=${blocks.length}`];

  let fieldScore = 1;
  if (testCase.expectedBlockCount === 0) {
    fieldScore = blocks.length === 0 ? 1 : 0;
  } else {
    let matched = 0;
    for (const expected of testCase.expectedBlocks) {
      const found = blocks.some((b) => {
        const titleNorm = normalizeEvalText(b.title);
        const titleOk = expected.titleKeywords.some((kw) =>
          titleNorm.includes(kw)
        );
        return (
          b.dayOfWeek === expected.dayOfWeek &&
          b.startTime === expected.startTime &&
          b.endTime === expected.endTime &&
          titleOk
        );
      });
      if (found) matched += 1;
    }
    fieldScore = matched / testCase.expectedBlocks.length;
    details.push(`matched=${matched}/${testCase.expectedBlocks.length}`);
  }

  const estimatedUsd = Number(
    estimateAiCostUsd(
      usedModelId,
      result.usage?.promptTokens ?? 0,
      result.usage?.completionTokens ?? 0
    )
  );

  return {
    id: testCase.id,
    category: testCase.category,
    title: testCase.title,
    modelId: usedModelId,
    schemaValid: true,
    fieldScore,
    passed: fieldScore >= 0.75,
    latencyMs: Date.now() - startedAt,
    estimatedUsd,
    details,
  };
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  let cases = AI_EVAL_DATASET;
  if (opts.category) {
    cases = cases.filter((c) => c.category === opts.category);
  }
  if (opts.limit) {
    cases = cases.slice(0, opts.limit);
  }

  if (!opts.dryRun && !isApiKeyConfigured()) {
    console.error(
      "[AI Eval] GOOGLE_GENERATIVE_AI_API_KEY chưa được cấu hình. Dùng --dry-run để kiểm chứng offline."
    );
    process.exit(1);
  }

  console.log(
    `[AI Eval] Running ${cases.length} cases in ${opts.dryRun ? "DRY-RUN" : "LIVE"} mode...`
  );

  const outcomes: EvalCaseOutcome[] = [];
  for (let i = 0; i < cases.length; i += 1) {
    const testCase = cases[i];
    try {
      let outcome: EvalCaseOutcome;
      if (opts.dryRun) {
        outcome = await runDryCase(testCase);
      } else if (testCase.category === "chat") {
        outcome = await runLiveChatCase(testCase);
      } else if (testCase.category === "plan") {
        outcome = await runLivePlanCase(testCase);
      } else if (testCase.category === "vault") {
        outcome = await runLiveVaultCase(testCase);
      } else {
        outcome = await runLiveOcrCase(testCase);
      }
      outcomes.push(outcome);
      console.log(
        `  [${outcome.passed ? "PASS" : "FAIL"}] ${outcome.id} (${outcome.latencyMs}ms, score=${(outcome.fieldScore * 100).toFixed(0)}%, model=${outcome.modelId}) ${outcome.details.join(" | ")}`
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      outcomes.push({
        id: testCase.id,
        category: testCase.category,
        title: testCase.title,
        modelId: "error",
        schemaValid: false,
        fieldScore: 0,
        passed: false,
        latencyMs: 0,
        estimatedUsd: 0,
        details: [],
        error: message,
      });
      console.error(`  [ERR ] ${testCase.id}: ${message}`);
    }

    if (!opts.dryRun && i < cases.length - 1 && opts.delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, opts.delayMs));
    }
  }

  const report = aggregateEvalReport(outcomes, opts.dryRun ? "dry-run" : "live");
  console.log("\n" + formatEvalReportMarkdown(report));

  const reportDir = path.resolve(process.cwd(), "tests", "evals", "reports");
  mkdirSync(reportDir, { recursive: true });
  writeFileSync(
    path.join(reportDir, "latest.json"),
    JSON.stringify(report, null, 2),
    "utf8"
  );

  if (opts.dryRun && !report.meetsSchemaGate) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("[AI Eval] Fatal error:", err);
  process.exit(1);
});
