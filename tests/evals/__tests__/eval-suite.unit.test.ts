import { describe, expect, it } from "vitest";
import { AI_EVAL_DATASET, EVAL_NOW_MS } from "../dataset";
import {
  generateEvalImageFixture,
  type EvalImageFixtureId,
} from "../fixtures";
import {
  aggregateEvalReport,
  formatEvalReportMarkdown,
  percentile,
  type EvalCaseOutcome,
} from "../scorer";

describe("Phase 10: AI Eval Suite Dataset, Synthetic Fixtures & Scorer", () => {
  it("contains 25 unique curated cases across all 4 required categories", () => {
    expect(AI_EVAL_DATASET.length).toBe(25);
    expect(Number.isFinite(EVAL_NOW_MS)).toBe(true);

    const ids = new Set(AI_EVAL_DATASET.map((c) => c.id));
    expect(ids.size).toBe(25);

    const counts = {
      chat: AI_EVAL_DATASET.filter((c) => c.category === "chat").length,
      plan: AI_EVAL_DATASET.filter((c) => c.category === "plan").length,
      vault: AI_EVAL_DATASET.filter((c) => c.category === "vault").length,
      ocr: AI_EVAL_DATASET.filter((c) => c.category === "ocr").length,
    };
    expect(counts).toEqual({ chat: 10, plan: 5, vault: 5, ocr: 5 });
  });

  it("generates valid PNG magic-byte fixtures for all vision & OCR cases", async () => {
    const fixtureIds = new Set<EvalImageFixtureId>();
    for (const c of AI_EVAL_DATASET) {
      if (c.category === "vault" || c.category === "ocr") {
        fixtureIds.add(c.fixtureId);
      }
    }
    expect(fixtureIds.size).toBe(10);

    for (const id of fixtureIds) {
      const buf = await generateEvalImageFixture(id);
      expect(buf.byteLength).toBeGreaterThan(2000);
      // PNG magic bytes: 89 50 4E 47
      expect(buf[0]).toBe(0x89);
      expect(buf[1]).toBe(0x50);
      expect(buf[2]).toBe(0x4e);
      expect(buf[3]).toBe(0x47);
    }
  });

  it("aggregates schema_valid_rate, field accuracy & p95 latency accurately", () => {
    expect(percentile([100, 200, 300, 400, 1000], 95)).toBe(1000);
    expect(percentile([100, 200, 300, 400, 1000], 50)).toBe(300);

    const sampleOutcomes: EvalCaseOutcome[] = [
      {
        id: "c1",
        category: "chat",
        title: "Case 1",
        modelId: "gemini-3.5-flash-lite",
        schemaValid: true,
        fieldScore: 1,
        passed: true,
        latencyMs: 900,
        estimatedUsd: 0.0005,
        details: [],
      },
      {
        id: "c2",
        category: "ocr",
        title: "Case 2",
        modelId: "gemini-3.8-flash",
        schemaValid: true,
        fieldScore: 0.8,
        passed: true,
        latencyMs: 2200,
        estimatedUsd: 0.0015,
        details: [],
      },
    ];

    const report = aggregateEvalReport(sampleOutcomes, "live");
    expect(report.totalCases).toBe(2);
    expect(report.passedCases).toBe(2);
    expect(report.schemaValidRate).toBe(1);
    expect(report.avgFieldAccuracy).toBe(0.9);
    expect(report.p95LatencyMs).toBe(2200);
    expect(report.meetsSchemaGate).toBe(true);
    expect(report.meetsAccuracyGate).toBe(true);

    const md = formatEvalReportMarkdown(report);
    expect(md).toContain("StudyFlow AI Eval Report (LIVE)");
    expect(md).toContain("Schema Valid Rate: 100.0%");
  });
});
