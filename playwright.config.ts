import { defineConfig } from "@playwright/test";

// E2E runs locally only (see README); it drives the system Chrome, no browser downloads
export default defineConfig({
  testDir: "tests",
  use: {
    channel: "chrome",
    headless: true,
  },
  webServer: {
    command: "bun run dev",
    port: 5173,
    reuseExistingServer: true,
    timeout: 30000,
  },
});
