import { defineConfig, devices } from "@playwright/test";

/**
 * The five journeys the business depends on, in a real browser. They write
 * enquiries and properties, so they only ever run against a copy on this
 * computer. See docs/HANDOVER.md, "Checking a change".
 */
const baseURL = process.env.E2E_URL ?? "http://localhost:3000";
if (!["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname)) throw new Error("These tests write test data. Run them against localhost only.");

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  // One after another: the forms limit how often one address may write.
  workers: 1,
  use: { baseURL, channel: "chrome", trace: "retain-on-failure" },
  projects: [{ name: "computer", use: { ...devices["Desktop Chrome"], channel: "chrome" } }],
});
