import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

for (const envFile of [".env.local", ".env"]) {
  if (existsSync(envFile) && typeof process.loadEnvFile === "function") {
    try {
      process.loadEnvFile(envFile);
    } catch {
      // Ignore malformed/optional env files when generating offline SQL migrations
    }
  }
}

const directOrPgUrl =
  process.env.DIRECT_URL ||
  (process.env.DATABASE_URL && /^postgres(ql)?:\/\//i.test(process.env.DATABASE_URL)
    ? process.env.DATABASE_URL
    : "postgresql://missing-direct-url@127.0.0.1:1/missing");

export default defineConfig({
  schema: "./src/db/pg/schema/index.ts",
  out: "./drizzle/migrations",
  dialect: "postgresql",
  strict: true,
  verbose: true,
  dbCredentials: {
    url: directOrPgUrl,
  },
});
