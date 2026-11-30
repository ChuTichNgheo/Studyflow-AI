import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getPlanWorkspaceLimit } from "@/config/ai-plans";
import {
  getPersonaConfig,
  isValidIanaTimezone,
  listAllPersonas,
  PERSONA_IDS,
  PERSONA_REGISTRY,
  PERSONA_TAB_ORDER,
  slugifyWorkspaceName,
} from "@/config/personas";
import { WORKSPACE_PERSONAS, type UserPreference } from "@/db/pg/schema";
import { buildChatSystemPrompt } from "@/lib/ai/prompts";

const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/;

const MOCK_PREFERENCES: UserPreference = {
  id: "00000000-0000-0000-0000-000000000001",
  userId: "00000000-0000-0000-0000-000000000002",
  workspaceId: "00000000-0000-0000-0000-000000000003",
  displayName: "Test User",
  sleepStart: "23:00",
  sleepEnd: "06:30",
  preferredSlots: ["morning", "evening"],
  defaultSessionMinutes: 90,
  maxDailyStudyMinutes: 240,
  breakMinutes: 15,
  remindBeforeMinutes: 15,
  morningBriefTime: "07:30",
  eveningCheckinTime: "21:30",
  createdAt: new Date("2026-11-30T00:00:00Z"),
  updatedAt: new Date("2026-11-30T00:00:00Z"),
};

describe("Phase 7: Declarative PersonaRegistry & Helpers (Unit)", () => {
  it("covers all 4 WORKSPACE_PERSONAS with complete tabs, prompts, flags, and default milestones", () => {
    expect([...PERSONA_IDS]).toEqual([...WORKSPACE_PERSONAS]);
    const all = listAllPersonas();
    expect(all).toHaveLength(4);

    for (const persona of all) {
      expect(PERSONA_REGISTRY[persona.id]).toBe(persona);
      expect(persona.name.length).toBeGreaterThan(2);
      expect(SLUG_REGEX.test(persona.defaultWorkspaceSlug)).toBe(true);
      expect(persona.chat.quickPrompts.length).toBeGreaterThanOrEqual(3);
      expect(persona.chat.aiSystemPersonaBlock.length).toBeGreaterThan(40);
      expect(persona.defaultMilestones.length).toBeGreaterThanOrEqual(4);

      for (const tabKey of PERSONA_TAB_ORDER) {
        const tab = persona.tabs[tabKey];
        expect(tab.key).toBe(tabKey);
        expect(tab.label.trim().length).toBeGreaterThan(1);
        expect(tab.mobileLabel.trim().length).toBeGreaterThan(1);
      }

      const milestoneKeys = new Set(persona.defaultMilestones.map((m) => m.key));
      expect(milestoneKeys.size).toBe(persona.defaultMilestones.length);
    }
  });

  it("enables academic modules for student and disables student-only modules for pro/team", () => {
    const student = getPersonaConfig("student");
    expect(student.modules.showGpaTracker).toBe(true);
    expect(student.modules.showDrlScore).toBe(true);
    expect(student.modules.showPvcdProgress).toBe(true);
    expect(student.modules.showSemesterFilter).toBe(true);
    expect(student.modules.showCramSheet).toBe(true);
    expect(student.modules.showTimetableOcr).toBe(true);
    expect(student.defaultMilestones).toHaveLength(7);

    const educator = getPersonaConfig("educator");
    expect(educator.modules.showGpaTracker).toBe(false);
    expect(educator.modules.showDrlScore).toBe(false);
    expect(educator.modules.showSemesterFilter).toBe(true);
    expect(educator.modules.showTimetableOcr).toBe(true);

    const pro = getPersonaConfig("pro");
    expect(pro.modules.showGpaTracker).toBe(false);
    expect(pro.modules.showDrlScore).toBe(false);
    expect(pro.modules.showPvcdProgress).toBe(false);
    expect(pro.modules.showSemesterFilter).toBe(false);
    expect(pro.modules.showTimetableOcr).toBe(false);

    const team = getPersonaConfig("team");
    expect(team.modules.showGpaTracker).toBe(false);
    expect(team.modules.showDrlScore).toBe(false);
    expect(team.modules.showPvcdProgress).toBe(false);

    // Unknown persona falls back safely to student
    expect(getPersonaConfig("unknown-role").id).toBe("student");
    expect(getPersonaConfig(null).id).toBe("student");
  });

  it("slugifies Vietnamese workspace names into valid DB slugs and validates IANA timezones", () => {
    const cases = [
      "Không gian Học tập ĐH Lạc Hồng",
      "Dự án Freelance 2026!!!",
      "A",
      "Đội nhóm Startup Core",
      "   ---   ",
    ];
    for (const input of cases) {
      const slug = slugifyWorkspaceName(input);
      expect(SLUG_REGEX.test(slug), `Expected valid slug for "${input}", got "${slug}"`).toBe(
        true
      );
    }

    expect(slugifyWorkspaceName("Đồ án Tốt nghiệp 2026")).toBe(
      "do-an-tot-nghiep-2026"
    );

    expect(isValidIanaTimezone("Asia/Ho_Chi_Minh")).toBe(true);
    expect(isValidIanaTimezone("UTC")).toBe(true);
    expect(isValidIanaTimezone("America/New_York")).toBe(true);
    expect(isValidIanaTimezone("Mars/Olympus_Mons")).toBe(false);
    expect(isValidIanaTimezone("")).toBe(false);
  });

  it("adapts buildChatSystemPrompt per persona and workspace timezone", () => {
    const base = {
      nowMs: Date.UTC(2026, 10, 30, 7, 0, 0),
      preferences: MOCK_PREFERENCES,
      fixedBlocks: [],
      activeGoals: [],
    };

    const studentPrompt = buildChatSystemPrompt({
      ...base,
      persona: "student",
      timezone: "Asia/Ho_Chi_Minh",
    });
    expect(studentPrompt).toContain("sinh viên");
    expect(studentPrompt).toContain("Asia/Ho_Chi_Minh");

    const proPrompt = buildChatSystemPrompt({
      ...base,
      persona: "pro",
      timezone: "Asia/Tokyo",
    });
    expect(proPrompt).toContain("Deep Work");
    expect(proPrompt).toContain("Portfolio");
    expect(proPrompt).toContain("Asia/Tokyo");
    expect(proPrompt).not.toContain("Đại học Lạc Hồng");

    const teamPrompt = buildChatSystemPrompt({
      ...base,
      persona: "team",
      timezone: "UTC",
    });
    expect(teamPrompt).toContain("Sprint");
    expect(teamPrompt).toContain("OKR/KPI");
    expect(teamPrompt).toContain("UTC");
  });

  it("enforces sane plan workspace limits (free allows testing all 4 personas)", () => {
    expect(getPlanWorkspaceLimit("free")).toBe(4);
    expect(getPlanWorkspaceLimit("student_pro")).toBeGreaterThan(4);
    expect(getPlanWorkspaceLimit("pro")).toBeGreaterThan(
      getPlanWorkspaceLimit("student_pro")
    );
    expect(getPlanWorkspaceLimit("enterprise")).toBeGreaterThan(
      getPlanWorkspaceLimit("pro")
    );
  });

  it("statically guarantees UI workspaces do not scatter hardcoded persona if/else checks", () => {
    const uiFiles = [
      "src/components/StudyFlowWorkspace.tsx",
      "src/components/chat/ChatPanel.tsx",
      "src/components/subjects/SubjectsWorkspace.tsx",
      "src/components/activities/ActivitiesWorkspace.tsx",
      "src/components/roadmap/RoadmapWorkspace.tsx",
    ];

    const forbiddenPattern =
      /persona(?:\.id)?\s*[!=]==?\s*["'`](?:student|educator|pro|team)["'`]/;

    for (const relPath of uiFiles) {
      const source = readFileSync(path.resolve(process.cwd(), relPath), "utf-8");
      expect(
        source,
        `${relPath} must use declarative PersonaRegistry fields/flags instead of hardcoded persona if/else checks`
      ).not.toMatch(forbiddenPattern);
    }
  });
});
