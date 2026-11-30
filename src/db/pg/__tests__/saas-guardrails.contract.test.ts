import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT_DIR = process.cwd();

function walkFiles(dir: string, exts = [".ts", ".tsx"]): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (
        entry.name === "node_modules" ||
        entry.name === ".next" ||
        entry.name === "__tests__"
      ) {
        continue;
      }
      results.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

describe("Phase 10: Static SaaS Security & Architecture Guardrails", () => {
  const apiRouteFiles = walkFiles(path.join(ROOT_DIR, "src", "app", "api")).filter(
    (file) => file.endsWith(`${path.sep}route.ts`)
  );

  it("enforces zero raw db.select/insert/update/delete calls inside src/app/api/** route handlers", () => {
    expect(apiRouteFiles.length).toBeGreaterThanOrEqual(30);
    const rawDbQueryPattern = /\b(db|pgDb|tx)\.(select|insert|update|delete)\s*\(/;
    const violations: string[] = [];

    for (const file of apiRouteFiles) {
      const content = fs.readFileSync(file, "utf8");
      if (rawDbQueryPattern.test(content)) {
        violations.push(path.relative(ROOT_DIR, file));
      }
    }

    expect(violations).toEqual([]);
  });

  it("enforces zero server-side supabase.auth.getSession() usage (must use getUser())", () => {
    const serverFiles = [
      ...apiRouteFiles,
      ...walkFiles(path.join(ROOT_DIR, "src", "server")),
      path.join(ROOT_DIR, "src", "middleware.ts"),
    ].filter((f) => fs.existsSync(f));

    const violations: string[] = [];
    for (const file of serverFiles) {
      const content = fs.readFileSync(file, "utf8");
      if (/\.auth\.getSession\s*\(/.test(content)) {
        violations.push(path.relative(ROOT_DIR, file));
      }
    }

    expect(violations).toEqual([]);
  });

  it("enforces Gemini 3.x policy (ADR-002): zero gemini-2.5-* references in src/", () => {
    const srcFiles = walkFiles(path.join(ROOT_DIR, "src"));
    const violations: string[] = [];
    for (const file of srcFiles) {
      const content = fs.readFileSync(file, "utf8");
      if (/gemini-2\.5-/i.test(content)) {
        violations.push(path.relative(ROOT_DIR, file));
      }
    }
    expect(violations).toEqual([]);
  });

  it("enforces requireAdminContext() on all /api/admin/** routes and requireCronAuth() on /api/cron/** routes", () => {
    const adminRoutes = apiRouteFiles.filter((f) =>
      f.includes(`${path.sep}api${path.sep}admin${path.sep}`)
    );
    expect(adminRoutes.length).toBeGreaterThanOrEqual(1);
    for (const file of adminRoutes) {
      const content = fs.readFileSync(file, "utf8");
      expect(content).toContain("requireAdminContext(");
    }

    const cronRoutes = apiRouteFiles.filter((f) =>
      f.includes(`${path.sep}api${path.sep}cron${path.sep}`)
    );
    expect(cronRoutes.length).toBe(3);
    for (const file of cronRoutes) {
      const content = fs.readFileSync(file, "utf8");
      expect(content).toContain("requireCronAuth(");
    }
  });
});
