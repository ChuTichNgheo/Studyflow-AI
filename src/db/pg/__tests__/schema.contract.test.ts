import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import {
  users,
  workspaces,
  workspaceQuotas,
  publicProfiles,
  aiUsageLogs,
  userAiKeys,
  userPreferences,
  fixedBlocks,
  goals,
  tasks,
  studySessions,
  chatMessages,
  pushSubscriptions,
  notificationLogs,
  subjects,
  subjectItems,
  graduationMilestones,
} from "../schema";

const ALL_TABLES: Record<string, PgTable> = {
  users,
  workspaces,
  workspace_quotas: workspaceQuotas,
  public_profiles: publicProfiles,
  ai_usage_logs: aiUsageLogs,
  user_ai_keys: userAiKeys,
  user_preferences: userPreferences,
  fixed_blocks: fixedBlocks,
  goals,
  tasks,
  study_sessions: studySessions,
  chat_messages: chatMessages,
  push_subscriptions: pushSubscriptions,
  notification_logs: notificationLogs,
  subjects,
  subject_items: subjectItems,
  graduation_milestones: graduationMilestones,
};

const WORKSPACE_SCOPED_TABLES = Object.entries(ALL_TABLES).filter(
  ([name]) => name !== "users" && name !== "workspaces"
);

describe("v2 Postgres Schema Multi-Tenant & Security Contract", () => {
  it("defines all 17 expected tables (6 new SaaS core + 11 migrated domain)", () => {
    expect(Object.keys(ALL_TABLES)).toHaveLength(17);

    for (const [expectedName, table] of Object.entries(ALL_TABLES)) {
      const cfg = getTableConfig(table);
      expect(cfg.name).toBe(expectedName);
    }
  });

  it("enforces non-null UUID user_id and workspace_id on every workspace-scoped table", () => {
    expect(WORKSPACE_SCOPED_TABLES).toHaveLength(15);

    for (const [tableName, table] of WORKSPACE_SCOPED_TABLES) {
      const cfg = getTableConfig(table);
      const userIdCol = cfg.columns.find((c) => c.name === "user_id");
      const workspaceIdCol = cfg.columns.find((c) => c.name === "workspace_id");

      expect(userIdCol, `${tableName} missing user_id`).toBeDefined();
      expect(userIdCol?.notNull, `${tableName}.user_id must be NOT NULL`).toBe(true);
      expect(userIdCol?.getSQLType(), `${tableName}.user_id must be uuid`).toBe("uuid");

      expect(workspaceIdCol, `${tableName} missing workspace_id`).toBeDefined();
      expect(
        workspaceIdCol?.notNull,
        `${tableName}.workspace_id must be NOT NULL`
      ).toBe(true);
      expect(
        workspaceIdCol?.getSQLType(),
        `${tableName}.workspace_id must be uuid`
      ).toBe("uuid");
    }

    const wsCfg = getTableConfig(workspaces);
    const wsUserId = wsCfg.columns.find((c) => c.name === "user_id");
    expect(wsUserId?.notNull).toBe(true);
    expect(wsUserId?.getSQLType()).toBe("uuid");
  });

  it("removes singleton id=1 from user_preferences and keeps timezone solely on workspaces", () => {
    const prefCfg = getTableConfig(userPreferences);
    const idCol = prefCfg.columns.find((c) => c.name === "id");
    expect(idCol?.getSQLType()).toBe("uuid");
    expect(idCol?.default).not.toBe(1);

    const hasWorkspaceUnique = prefCfg.uniqueConstraints.some(
      (uq) =>
        uq.name === "user_preferences_workspace_uq" &&
        uq.columns.map((c) => c.name).join(",") === "workspace_id"
    );
    expect(hasWorkspaceUnique).toBe(true);

    // ADR-003: Single source of truth for timezone is workspaces.timezone
    expect(prefCfg.columns.find((c) => c.name === "timezone")).toBeUndefined();
    const wsTimezone = getTableConfig(workspaces).columns.find(
      (c) => c.name === "timezone"
    );
    expect(wsTimezone?.notNull).toBe(true);
    expect(wsTimezone?.default).toBe("Asia/Ho_Chi_Minh");
  });

  it("uses TIMESTAMPTZ (with timezone) for every timestamp column across all 17 tables", () => {
    let timestampCount = 0;

    for (const [tableName, table] of Object.entries(ALL_TABLES)) {
      const cfg = getTableConfig(table);
      for (const col of cfg.columns) {
        const sqlType = col.getSQLType();
        if (sqlType.startsWith("timestamp")) {
          timestampCount += 1;
          expect(
            sqlType,
            `${tableName}.${col.name} must use timestamp with time zone (ADR-003)`
          ).toBe("timestamp with time zone");
        }
      }
    }

    expect(timestampCount).toBeGreaterThanOrEqual(30);
  });

  it("scopes multi-tenant unique constraints by workspace_id instead of v1 global uniques", () => {
    const assertUnique = (
      table: PgTable,
      constraintName: string,
      expectedCols: string[]
    ) => {
      const cfg = getTableConfig(table);
      const found = cfg.uniqueConstraints.find((u) => u.name === constraintName);
      expect(found, `Missing unique constraint ${constraintName}`).toBeDefined();
      expect(found?.columns.map((c) => c.name)).toEqual(expectedCols);
    };

    assertUnique(graduationMilestones, "graduation_milestones_ws_key_uq", [
      "workspace_id",
      "key",
    ]);
    assertUnique(notificationLogs, "notification_logs_ws_ref_uq", [
      "workspace_id",
      "reference_key",
    ]);
    assertUnique(pushSubscriptions, "push_subscriptions_ws_endpoint_uq", [
      "workspace_id",
      "endpoint",
    ]);
    assertUnique(workspaceQuotas, "workspace_quotas_ws_period_type_uq", [
      "workspace_id",
      "period",
      "quota_type",
    ]);
    assertUnique(userAiKeys, "user_ai_keys_ws_provider_uq", [
      "workspace_id",
      "provider",
    ]);
    assertUnique(publicProfiles, "public_profiles_slug_uq", ["slug"]);
    assertUnique(publicProfiles, "public_profiles_workspace_uq", ["workspace_id"]);
  });

  it("enforces cross-tenant-proof composite foreign keys on child tables", () => {
    const assertCompositeFk = (
      table: PgTable,
      fkName: string,
      localCols: string[],
      refTable: string,
      refCols: string[]
    ) => {
      const cfg = getTableConfig(table);
      const fk = cfg.foreignKeys.find((item) => item.getName() === fkName);
      expect(fk, `Missing composite FK ${fkName}`).toBeDefined();
      const ref = fk!.reference();
      expect(ref.columns.map((c) => c.name)).toEqual(localCols);
      expect(getTableConfig(ref.foreignTable).name).toBe(refTable);
      expect(ref.foreignColumns.map((c) => c.name)).toEqual(refCols);
      expect(fk!.onDelete).toBe("cascade");
    };

    assertCompositeFk(
      tasks,
      "tasks_ws_goal_fk",
      ["workspace_id", "goal_id"],
      "goals",
      ["workspace_id", "id"]
    );
    assertCompositeFk(
      studySessions,
      "study_sessions_ws_task_fk",
      ["workspace_id", "task_id"],
      "tasks",
      ["workspace_id", "id"]
    );
    assertCompositeFk(
      studySessions,
      "study_sessions_ws_goal_fk",
      ["workspace_id", "goal_id"],
      "goals",
      ["workspace_id", "id"]
    );
    assertCompositeFk(
      subjectItems,
      "subject_items_ws_subject_fk",
      ["workspace_id", "subject_id"],
      "subjects",
      ["workspace_id", "id"]
    );
  });

  it("enforces PII Firewall defaults and R2 asset fields", () => {
    const pubCfg = getTableConfig(publicProfiles);
    expect(pubCfg.columns.find((c) => c.name === "visibility")?.default).toBe(
      "private"
    );
    expect(pubCfg.columns.find((c) => c.name === "pin_enabled")?.default).toBe(
      false
    );

    for (const [name, table] of [
      ["subjects", subjects],
      ["subject_items", subjectItems],
      ["graduation_milestones", graduationMilestones],
    ] as const) {
      const isPublicCol = getTableConfig(table).columns.find(
        (c) => c.name === "is_public"
      );
      expect(isPublicCol, `${name} missing is_public`).toBeDefined();
      expect(isPublicCol?.default).toBe(false);
    }

    const itemCols = getTableConfig(subjectItems).columns.map((c) => c.name);
    expect(itemCols).toContain("asset_key");
    expect(itemCols).toContain("asset_mime_type");
    expect(itemCols).toContain("asset_size_bytes");
    expect(itemCols).not.toContain("image_path");
  });

  it("verifies Drizzle migrations include all 17 RLS locks, anon/authenticated REVOKE, and Zero-Overlap constraint", () => {
    const migrationsDir = path.resolve(process.cwd(), "drizzle", "migrations");
    const journal = JSON.parse(
      readFileSync(path.join(migrationsDir, "meta", "_journal.json"), "utf-8")
    ) as { entries: Array<{ tag: string }> };

    const tags = journal.entries.map((e) => e.tag);
    expect(tags).toEqual([
      "0000_init_v2_multi_tenant_schema",
      "0001_rls_and_security_hardening",
    ]);

    const rlsSql = readFileSync(
      path.join(migrationsDir, "0001_rls_and_security_hardening.sql"),
      "utf-8"
    );

    for (const tableName of Object.keys(ALL_TABLES)) {
      expect(
        rlsSql,
        `Missing ENABLE ROW LEVEL SECURITY for ${tableName}`
      ).toContain(
        `ALTER TABLE "public"."${tableName}" ENABLE ROW LEVEL SECURITY;`
      );
    }

    expect(rlsSql).toContain("CREATE EXTENSION IF NOT EXISTS btree_gist;");
    expect(rlsSql).toContain("study_sessions_no_overlap_excl");
    expect(rlsSql).toContain("ARRAY['anon', 'authenticated']");
    expect(rlsSql).toContain("REVOKE ALL ON ALL TABLES IN SCHEMA public");
    expect(rlsSql).toContain("ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL");
  });
});
