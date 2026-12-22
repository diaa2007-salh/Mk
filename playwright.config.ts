import { defineConfig, devices } from "@playwright/test";

const databaseUrl = process.env.TEST_DATABASE_URL;
const ownerEmail = process.env.SEED_OWNER_EMAIL;
const ownerPassword = process.env.SEED_OWNER_PASSWORD;

if (!databaseUrl || !new URL(databaseUrl).pathname.toLowerCase().includes("test")) {
  throw new Error("Set TEST_DATABASE_URL to an isolated database with 'test' in its name.");
}
if (!ownerEmail || !ownerPassword) {
  throw new Error("Set SEED_OWNER_EMAIL and SEED_OWNER_PASSWORD for admin E2E tests.");
}

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1 --port 3000",
    url: `${baseURL}/api/auth/csrf`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      NODE_ENV: "development",
      DATABASE_URL: databaseUrl,
      AUTH_SECRET:
        process.env.AUTH_SECRET ??
        "playwright-test-secret-with-at-least-32-characters",
      APP_ORIGIN: baseURL,
      UPSTASH_REDIS_REST_URL: "",
      UPSTASH_REDIS_REST_TOKEN: "",
      SEED_OWNER_EMAIL: ownerEmail,
      SEED_OWNER_PASSWORD: ownerPassword,
    },
  },
});
