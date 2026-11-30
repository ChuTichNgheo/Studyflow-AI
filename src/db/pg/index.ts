import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

export type PgDatabase = PostgresJsDatabase<typeof schema>;
export type PgTransaction = Parameters<
  Parameters<PgDatabase["transaction"]>[0]
>[0];
export type PgExecutor = PgDatabase | PgTransaction;

declare global {
  var __studyflowPgClient: ReturnType<typeof postgres> | undefined;
  var __studyflowPgDb: PgDatabase | undefined;
  var __studyflowPgConfigVersion: string | undefined;
}

const PG_CLIENT_CONFIG_VERSION = "v2-supavisor-max-pipeline-1";

function resolvePostgresUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url || !/^postgres(ql)?:\/\//i.test(url)) {
    throw new Error(
      "Missing or invalid Postgres DATABASE_URL. Configure Supabase Transaction Pooler URL (postgres://...) in .env.local."
    );
  }
  return url;
}

/**
 * Singleton Drizzle Postgres client configured for Supabase Transaction Pooler (ADR-004).
 * - `prepare: false`: required by PgBouncer / Supavisor Transaction mode (port 6543).
 * - `max_pipeline: 1`: disables postgres.js v4 query pipelining (default 100), which
 *   otherwise hangs until `statement_timeout` on Supavisor port 6543 when parallel
 *   queries (`Promise.all`) exceed the pool size `max`.
 */
export function getPgDb(): PgDatabase {
  if (
    globalThis.__studyflowPgDb &&
    globalThis.__studyflowPgConfigVersion === PG_CLIENT_CONFIG_VERSION
  ) {
    return globalThis.__studyflowPgDb;
  }

  if (
    globalThis.__studyflowPgClient &&
    globalThis.__studyflowPgConfigVersion !== PG_CLIENT_CONFIG_VERSION
  ) {
    const staleClient = globalThis.__studyflowPgClient;
    globalThis.__studyflowPgClient = undefined;
    globalThis.__studyflowPgDb = undefined;
    void staleClient.end({ timeout: 2 }).catch(() => {});
  }

  const client =
    globalThis.__studyflowPgClient ??
    postgres(resolvePostgresUrl(), {
      prepare: false,
      max_pipeline: 1,
      max: process.env.NODE_ENV === "production" ? 10 : 8,
      idle_timeout: 20,
      connect_timeout: 15,
    });

  const db = drizzle(client, { schema });

  globalThis.__studyflowPgClient = client;
  globalThis.__studyflowPgDb = db;
  globalThis.__studyflowPgConfigVersion = PG_CLIENT_CONFIG_VERSION;
  return db;
}

export async function closePgPool(): Promise<void> {
  if (globalThis.__studyflowPgClient) {
    await globalThis.__studyflowPgClient.end({ timeout: 5 });
    globalThis.__studyflowPgClient = undefined;
    globalThis.__studyflowPgDb = undefined;
  }
}

export { schema as pgSchema };
