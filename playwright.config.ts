import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PLAYWRIGHT_PORT || 3000);
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || `http://127.0.0.1:${PORT}`;
const USE_EXISTING_SERVER =
  process.env.PLAYWRIGHT_SKIP_WEBSERVER === "1" ||
  Boolean(process.env.PLAYWRIGHT_BASE_URL);
const USE_PROD_START =
  process.env.CI === "true" || process.env.PLAYWRIGHT_USE_START === "1";

const BROWSER_CHANNEL = process.env.PLAYWRIGHT_BROWSER_CHANNEL?.trim() || undefined;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  timeout: 45_000,
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: "playwright-report" }],
  ],
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        ...(BROWSER_CHANNEL ? { channel: BROWSER_CHANNEL } : {}),
      },
    },
  ],
  ...(USE_EXISTING_SERVER
    ? {}
    : {
        webServer: {
          command: USE_PROD_START
            ? `npm run start -- -H 127.0.0.1 -p ${PORT}`
            : `npm run dev:web -- -H 127.0.0.1 -p ${PORT}`,
          url: `${BASE_URL}/api/health`,
          reuseExistingServer: !process.env.CI && !USE_PROD_START,
          timeout: 120_000,
        },
      }),
});
