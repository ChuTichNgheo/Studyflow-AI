import { sql } from "drizzle-orm";
import type { PgExecutor } from "@/db/pg";

export async function checkPostgresConnectivity(
  db: PgExecutor
): Promise<{ reachable: boolean; latencyMs: number }> {
  const startedAt = Date.now();
  await db.execute(sql`SELECT 1`);
  return {
    reachable: true,
    latencyMs: Date.now() - startedAt,
  };
}
