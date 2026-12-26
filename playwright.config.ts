import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/e2e", workers: 1, timeout: 90_000, reporter: "line",
  use: { baseURL: "http://localhost:3100", screenshot: "only-on-failure", actionTimeout: 10_000,
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {} },
  webServer: { command: "bash scripts/test-server.sh", url: "http://localhost:3100/api/store", reuseExistingServer: false, timeout: 90_000 },
});
