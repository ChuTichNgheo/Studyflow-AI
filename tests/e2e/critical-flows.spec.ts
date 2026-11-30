import crypto from "node:crypto";
import { existsSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { inArray } from "drizzle-orm";
import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "@/db/pg/schema";
import { hashPinScrypt } from "@/lib/crypto/pin";
import { ensureUserAndDefaultWorkspace } from "@/server/auth/bootstrap";

if (existsSync(".env.local") && typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // Optional local env
  }
}

const DATABASE_URL = process.env.DATABASE_URL?.trim();

test.describe("Tier 4 E2E — Auth Boundary, Health & Security Headers", () => {
  test("redirects anonymous visitor from / to /login and renders LoginCard", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("button", { name: /OTP|Google/i }).first()).toBeVisible();
  });

  test("redirects anonymous visitor from /admin to /login?next=/admin", async ({
    page,
  }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin|\/login\?next=\/admin/);
  });

  test("rejects unauthenticated GET /api/admin/telemetry with 401 envelope + x-request-id", async ({
    request,
  }) => {
    const res = await request.get("/api/admin/telemetry");
    expect(res.status()).toBe(401);
    expect(res.headers()["x-request-id"]).toBeTruthy();

    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.error?.code).toBe("UNAUTHORIZED");
  });

  test("rejects unauthorized GET /api/cron/reminders with 401 envelope", async ({
    request,
  }) => {
    const res = await request.get("/api/cron/reminders");
    expect(res.status()).toBe(401);
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.error?.code).toBe("UNAUTHORIZED");
  });

  test("GET /api/health returns 200 OK without leaking PII or secrets", async ({
    request,
  }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    const text = await res.text();
    expect(text).not.toContain("@");
    expect(text).not.toContain("AIza");

    const body = JSON.parse(text);
    expect(body.ok).toBe(true);
    expect(body.data?.status).toBe("ok");
    expect(body.data?.version).toBe("v2");
  });
});

test.describe("Tier 4 E2E — Public CV /p/[slug] Verified Proof, PIN Gate & Zero-PII Firewall", () => {
  test.skip(
    !DATABASE_URL,
    "DATABASE_URL is not configured; skipping live Postgres Public CV E2E."
  );

  let sqlClient: postgres.Sql;
  let db: PostgresJsDatabase<typeof schema>;
  const createdUserIds: string[] = [];

  const runId = crypto.randomUUID().slice(0, 8);
  const secretEmail = `e2e-pii-firewall-${runId}@example.com`;
  const secretNote = `PRIVATE_SECRET_NOTE_${runId}_NEVER_LEAK`;
  const publicSlug = `e2e-public-${runId}`;
  const pinSlug = `e2e-pin-${runId}`;
  const privateSlug = `e2e-private-${runId}`;
  const validPin = "246810";
  let seededWorkspaceId = "";
  let seededPinHash = "";

  test.beforeAll(async () => {
    sqlClient = postgres(DATABASE_URL!, {
      max: 4,
      prepare: false,
      max_pipeline: 1,
    });
    db = drizzle(sqlClient, { schema });

    // 1) Public CV tenant
    const publicUserId = crypto.randomUUID();
    createdUserIds.push(publicUserId);
    const pubTenant = await ensureUserAndDefaultWorkspace(db, {
      id: publicUserId,
      email: secretEmail,
      fullName: `Nguyen E2E ${runId}`,
    });
    seededWorkspaceId = pubTenant.defaultWorkspace.id;

    // Seed public subject + private hidden subject
    const [pubSubject] = await db
      .insert(schema.subjects)
      .values({
        userId: publicUserId,
        workspaceId: seededWorkspaceId,
        name: "Toán rời rạc Verified",
        code: "IT101",
        credits: 3,
        finalScore10: 9.2,
        isPublic: true,
      })
      .returning();

    await db.insert(schema.subjects).values({
      userId: publicUserId,
      workspaceId: seededWorkspaceId,
      name: `Hidden Subject ${secretNote}`,
      code: "PRIV99",
      credits: 2,
      finalScore10: 5.0,
      isPublic: false,
    });

    await db.insert(schema.subjectItems).values({
      userId: publicUserId,
      workspaceId: seededWorkspaceId,
      subjectId: pubSubject.id,
      category: "bonus_point",
      title: "Giải đúng bài chứng minh De Morgan trên bảng",
      note: secretNote,
      scoreValue: "+1",
      isPublic: true,
    });

    await db.insert(schema.publicProfiles).values({
      userId: publicUserId,
      workspaceId: seededWorkspaceId,
      slug: publicSlug,
      visibility: "public",
      displayName: `E2E Verified Student ${runId}`,
      headline: "Khoa CNTT — Portfolio Minh chứng Thực tế",
      bio: "Hồ sơ công khai kiểm chứng E2E.",
      theme: "modern",
      showcaseConfig: {
        showGpa: true,
        showSubjects: true,
        showMilestones: true,
        showStudyStats: true,
        showProofImages: true,
      },
      pinEnabled: false,
      publishedAt: new Date(),
    });

    // 2) PIN-protected CV tenant
    const pinUserId = crypto.randomUUID();
    createdUserIds.push(pinUserId);
    const pinTenant = await ensureUserAndDefaultWorkspace(db, {
      id: pinUserId,
      email: `e2e-pin-owner-${runId}@example.com`,
      fullName: `Pin Owner ${runId}`,
    });
    seededPinHash = await hashPinScrypt(validPin);

    await db.insert(schema.publicProfiles).values({
      userId: pinUserId,
      workspaceId: pinTenant.defaultWorkspace.id,
      slug: pinSlug,
      visibility: "unlisted",
      displayName: `PIN Unlocked Showcase ${runId}`,
      headline: "Hồ sơ được bảo vệ PIN",
      theme: "academic",
      pinEnabled: true,
      pinHash: seededPinHash,
      publishedAt: new Date(),
    });

    // 3) Private CV tenant (must 404)
    const privUserId = crypto.randomUUID();
    createdUserIds.push(privUserId);
    const privTenant = await ensureUserAndDefaultWorkspace(db, {
      id: privUserId,
      email: `e2e-priv-owner-${runId}@example.com`,
      fullName: `Private Owner ${runId}`,
    });

    await db.insert(schema.publicProfiles).values({
      userId: privUserId,
      workspaceId: privTenant.defaultWorkspace.id,
      slug: privateSlug,
      visibility: "private",
      displayName: `Never Visible ${runId}`,
      theme: "minimal",
      pinEnabled: false,
    });
  });

  test.afterAll(async () => {
    if (createdUserIds.length > 0 && db) {
      await db
        .delete(schema.users)
        .where(inArray(schema.users.id, createdUserIds));
    }
    if (sqlClient) {
      await sqlClient.end({ timeout: 5 });
    }
  });

  test("renders public /p/[slug] cleanly in incognito and leaks ZERO PII in HTML/RSC", async ({
    browser,
  }) => {
    const incognito = await browser.newContext();
    const page = await incognito.newPage();

    try {
      const response = await page.goto(`/p/${publicSlug}`, {
        waitUntil: "networkidle",
      });
      expect(response?.status()).toBe(200);

      await expect(
        page.getByRole("heading", { name: `E2E Verified Student ${runId}` })
      ).toBeVisible();
      await expect(
        page.getByText("Toán rời rạc Verified").first()
      ).toBeVisible();
      await expect(page.locator("svg").first()).toBeVisible();

      const fullHtml = await page.content();
      expect(fullHtml).not.toContain(secretEmail);
      expect(fullHtml).not.toContain(secretNote);
      expect(fullHtml).not.toContain(seededWorkspaceId);
      expect(fullHtml).not.toContain("Hidden Subject");
    } finally {
      await incognito.close();
    }
  });

  test("blocks PIN-protected /p/[slug] until valid PIN is entered and never leaks pinHash", async ({
    browser,
  }) => {
    const incognito = await browser.newContext();
    const page = await incognito.newPage();

    try {
      await page.goto(`/p/${pinSlug}`, { waitUntil: "networkidle" });
      await expect(
        page.getByRole("heading", { name: "Hồ sơ được bảo vệ bằng mã PIN" })
      ).toBeVisible();

      // Locked page must not expose displayName or pinHash
      const lockedHtml = await page.content();
      expect(lockedHtml).not.toContain(`PIN Unlocked Showcase ${runId}`);
      expect(lockedHtml).not.toContain(seededPinHash);

      // Enter wrong PIN -> error alert
      const pinInput = page.locator('input[type="password"]');
      await pinInput.fill("000000");
      await page.getByRole("button", { name: /Mở khóa Hồ sơ/i }).click();
      await expect(page.getByRole("alert")).toBeVisible();

      // Enter valid PIN -> unlocks and renders showcase
      await pinInput.fill(validPin);
      await page.getByRole("button", { name: /Mở khóa Hồ sơ/i }).click();
      await expect(
        page.getByRole("heading", { name: `PIN Unlocked Showcase ${runId}` })
      ).toBeVisible({ timeout: 15_000 });
    } finally {
      await incognito.close();
    }
  });

  test("returns 404 for private /p/[slug] profile", async ({ browser }) => {
    const incognito = await browser.newContext();
    const page = await incognito.newPage();

    try {
      const response = await page.goto(`/p/${privateSlug}`);
      expect(response?.status()).toBe(404);
      const html = await page.content();
      expect(html).not.toContain(`Never Visible ${runId}`);
    } finally {
      await incognito.close();
    }
  });
});
