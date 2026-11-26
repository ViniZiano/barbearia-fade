import { defineConfig, devices } from "@playwright/test";
import path from "node:path";
const baseURL = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3110";
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60000,
  use: {
    baseURL,
    trace: "retain-on-failure",
    ...(process.env.PLAYWRIGHT_THEME === "light"
      ? {
          storageState: {
            cookies: [],
            origins: [
              {
                origin: new URL(baseURL).origin,
                localStorage: [{ name: "ph-theme", value: "light" }],
              },
            ],
          },
        }
      : {}),
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npx tsx scripts/e2e-server.ts`,
    url: baseURL,
    reuseExistingServer: !!process.env.PLAYWRIGHT_BASE_URL,
    env: {
      DEMO_DATA_DIR: path.join(process.cwd(), ".data", "e2e-" + Date.now()),
      PH_BUILD_DIR: ".next-e2e",
      DATABASE_URL: "",
      APP_URL: baseURL,
    },
    timeout: 120000,
  },
});
