import type { EvalCategory } from "./dataset";

export interface EvalCaseOutcome {
  id: string;
  category: EvalCategory;
  title: string;
  modelId: string;
  schemaValid: boolean;
  fieldScore: number; // 0..1
  passed: boolean;
  latencyMs: number;
  estimatedUsd: number;
  details: string[];
  error?: string;
}

export interface EvalCategorySummary {
  category: EvalCategory;
  total: number;
  passed: number;
  schemaValidRate: number;
  avgFieldAccuracy: number;
  p95LatencyMs: number;
}

export interface EvalSuiteReport {
  generatedAt: string;
  mode: "dry-run" | "live";
  totalCases: number;
  passedCases: number;
  schemaValidRate: number;
  avgFieldAccuracy: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  totalEstimatedUsd: number;
  meetsSchemaGate: boolean; // >= 0.98
  meetsAccuracyGate: boolean; // >= 0.85
  byCategory: EvalCategorySummary[];
  outcomes: EvalCaseOutcome[];
}

export const EVAL_SCHEMA_VALID_TARGET = 0.98;
export const EVAL_FIELD_ACCURACY_TARGET = 0.85;

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  const index = Math.min(sorted.length - 1, Math.max(0, rank));
  return Math.round(sorted[index]);
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function normalizeEvalText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

export function aggregateEvalReport(
  outcomes: EvalCaseOutcome[],
  mode: "dry-run" | "live",
  generatedAt: string = new Date().toISOString()
): EvalSuiteReport {
  const totalCases = outcomes.length;
  const passedCases = outcomes.filter((o) => o.passed).length;
  const schemaValidCount = outcomes.filter((o) => o.schemaValid).length;
  const schemaValidRate =
    totalCases > 0 ? round4(schemaValidCount / totalCases) : 1;
  const avgFieldAccuracy =
    totalCases > 0
      ? round4(
          outcomes.reduce((acc, item) => acc + item.fieldScore, 0) / totalCases
        )
      : 1;

  const latencies = outcomes.map((o) => o.latencyMs);
  const p50LatencyMs = percentile(latencies, 50);
  const p95LatencyMs = percentile(latencies, 95);
  const totalEstimatedUsd = round4(
    outcomes.reduce((acc, item) => acc + item.estimatedUsd, 0)
  );

  const categories: EvalCategory[] = ["chat", "plan", "vault", "ocr"];
  const byCategory: EvalCategorySummary[] = categories
    .map((category) => {
      const subset = outcomes.filter((o) => o.category === category);
      if (subset.length === 0) return null;
      return {
        category,
        total: subset.length,
        passed: subset.filter((o) => o.passed).length,
        schemaValidRate: round4(
          subset.filter((o) => o.schemaValid).length / subset.length
        ),
        avgFieldAccuracy: round4(
          subset.reduce((acc, item) => acc + item.fieldScore, 0) / subset.length
        ),
        p95LatencyMs: percentile(
          subset.map((o) => o.latencyMs),
          95
        ),
      };
    })
    .filter((item): item is EvalCategorySummary => item !== null);

  return {
    generatedAt,
    mode,
    totalCases,
    passedCases,
    schemaValidRate,
    avgFieldAccuracy,
    p50LatencyMs,
    p95LatencyMs,
    totalEstimatedUsd,
    meetsSchemaGate: schemaValidRate >= EVAL_SCHEMA_VALID_TARGET,
    meetsAccuracyGate: avgFieldAccuracy >= EVAL_FIELD_ACCURACY_TARGET,
    byCategory,
    outcomes,
  };
}

export function formatEvalReportMarkdown(report: EvalSuiteReport): string {
  const lines: string[] = [
    `# StudyFlow AI Eval Report (${report.mode.toUpperCase()})`,
    `- Generated: ${report.generatedAt}`,
    `- Cases: ${report.passedCases}/${report.totalCases} passed`,
    `- Schema Valid Rate: ${(report.schemaValidRate * 100).toFixed(1)}% (target >= ${(EVAL_SCHEMA_VALID_TARGET * 100).toFixed(0)}%) ${report.meetsSchemaGate ? "PASS" : "FAIL"}`,
    `- Field Accuracy: ${(report.avgFieldAccuracy * 100).toFixed(1)}% (target >= ${(EVAL_FIELD_ACCURACY_TARGET * 100).toFixed(0)}%) ${report.meetsAccuracyGate ? "PASS" : "FAIL"}`,
    `- Latency: p50=${report.p50LatencyMs}ms | p95=${report.p95LatencyMs}ms`,
    `- Estimated Cost: $${report.totalEstimatedUsd.toFixed(4)}`,
    "",
    "| Category | Passed | Schema Valid | Field Accuracy | p95 Latency |",
    "| :--- | :---: | :---: | :---: | :---: |",
  ];

  for (const cat of report.byCategory) {
    lines.push(
      `| ${cat.category} | ${cat.passed}/${cat.total} | ${(cat.schemaValidRate * 100).toFixed(1)}% | ${(cat.avgFieldAccuracy * 100).toFixed(1)}% | ${cat.p95LatencyMs}ms |`
    );
  }

  return lines.join("\n");
}
