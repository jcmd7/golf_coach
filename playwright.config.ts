import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/browser",
  timeout: 300000,
  expect: { timeout: 10000 },
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: "list",
  use: {
    actionTimeout: 10000,
    baseURL: "http://localhost:3100",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
      args: ["--enable-unsafe-swiftshader"],
    },
  },
  projects: [
    {
      name: "desktop-chromium",
      use: { browserName: "chromium", viewport: { width: 1440, height: 1000 } },
    },
    {
      name: "mobile-chromium",
      use: {
        browserName: "chromium",
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: "npm run build && npm run start -- --port 3100",
    url: "http://localhost:3100",
    timeout: 120000,
    reuseExistingServer: process.env.FAIRWAY_REUSE_SERVER === "1",
    env: {
      FAIRWAY_BUILD_DIR:
        ".next-browser-" +
        (process.env.FAIRWAY_TEST_DELEGATE || "GPU").toLowerCase(),
      NEXT_TELEMETRY_DISABLED: "1",
      OPENAI_API_KEY: "",
      NEXT_PUBLIC_POSE_DELEGATE: process.env.FAIRWAY_TEST_DELEGATE || "GPU",
    },
  },
});
