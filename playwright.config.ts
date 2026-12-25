import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.pw.ts",
  use: {
    baseURL: "http://127.0.0.1:4174",
    channel: process.env.PW_CHANNEL || undefined,
    launchOptions: { args: ["--mute-audio"] },
    viewport: { width: 1440, height: 940 },
  },
  webServer: {
    command: "npm start",
    env: { HOST: "127.0.0.1", PORT: "4174", MONGODB_URI: "", JWT_SECRET: "" },
    url: "http://127.0.0.1:4174",
    reuseExistingServer: !process.env.CI,
  },
});
