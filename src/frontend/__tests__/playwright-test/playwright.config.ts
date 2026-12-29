import { defineConfig, devices } from "@playwright/test"

export default defineConfig({
  testDir: "./tests",
  timeout: 90000,
  forbidOnly: !!process.env.CI,
  // One loopback model with one ordered conversation per test.
  workers: 1,
  reporter: "list",
  use: {
    actionTimeout: 9000,
    serviceWorkers: "block",
    trace: "retain-on-failure",
    locale: "zh-CN"
  },
  webServer: {
    command: "node offline-server.cjs",
    wait: { stdout: /Workspace running on (?<mentoros_port>\d+)/ },
    reuseExistingServer: false
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: { executablePath: process.env.BROWSER_PATH || undefined }
      }
    },
    { name: "firefox", use: devices["Desktop Firefox"] },
    { name: "webkit", use: devices["Desktop Safari"] }
  ]
})
