import { defineConfig, devices } from "@playwright/test";

// The tests write to the database, so they start only on the one that scripts/demo.sh makes and
// deletes. The same laptop holds the owner's real record.
const THROWAWAY = /^postgres:\/\/demo@localhost\/postgres\?host=(\/tmp\/rally-demo\.\w+)$/;
const folder = THROWAWAY.exec(process.env.DATABASE_URL ?? "")?.[1];
if (folder === undefined) {
  throw new Error("Run the browser tests with `pnpm test:browser`, which makes their database.");
}

// Playwright stops the app, unless a signal ends Playwright first. So the app has company in its
// process group, which ends the whole group once scripts/demo.sh has removed the database.
const endWithDatabase = `(trap '' HUP INT TERM; while [ -e ${folder} ]; do sleep 0.2; done; kill -KILL 0) </dev/null >/dev/null 2>&1 &`;
const NEXT = "node_modules/.bin/next";

export default defineConfig({
  testDir: "browser",
  // Not *.test.ts or *.spec.ts, which Vitest would run inside `pnpm check`.
  testMatch: "*.flow.ts",
  // Every test has a week of its own, so they can share one app and one database.
  fullyParallel: true,
  workers: 2,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: { actionTimeout: 5_000, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "desktop", use: devices["Desktop Chrome"] },
    { name: "phone", use: devices["Pixel 7"] },
  ],
  webServer: {
    // Port 0 lets the system pick a free port. week.ts reads the one that Next.js reports.
    command: `${endWithDatabase} ${NEXT} build && ${NEXT} start --hostname 127.0.0.1 --port 0`,
    wait: { stdout: /http:\/\/127\.0\.0\.1:(?<rally_port>\d+)/ },
    // Shows why a build failed.
    stdout: "pipe",
    env: { NEXT_TELEMETRY_DISABLED: "1" },
    timeout: 180_000,
  },
});
