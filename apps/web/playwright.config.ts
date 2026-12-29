import { defineConfig, devices } from "@playwright/test";

// The tests write to the database, so they start only on the one that scripts/demo.sh makes and
// deletes. The same laptop holds the owner's real record.
const THROWAWAY = /^postgres:\/\/demo@localhost\/postgres\?host=\/tmp\/rally-demo\.\w+$/;
if (!THROWAWAY.test(process.env.DATABASE_URL ?? "")) {
  throw new Error("Run the browser tests with `pnpm test:browser`, which makes their database.");
}

// Neither Next.js nor Playwright runs through `pnpm exec`. It would hand Ctrl-C to Playwright a
// second time, and Playwright then quits before it stops the app.
const NEXT = "node_modules/.bin/next";

// Playwright stops the app on Ctrl-C, but not when a timeout or a closed terminal ends the command.
let ending = false;
for (const signal of ["SIGTERM", "SIGHUP"] as const) {
  process.on(signal, () => {
    // A second SIGINT would make Playwright quit before it stops the app.
    if (!ending) process.kill(process.pid, "SIGINT");
    ending = true;
  });
}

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
    command: `${NEXT} build && ${NEXT} start --hostname 127.0.0.1 --port 0`,
    wait: { stdout: /http:\/\/127\.0\.0\.1:(?<rally_port>\d+)/ },
    // Shows why a build failed.
    stdout: "pipe",
    env: { NEXT_TELEMETRY_DISABLED: "1" },
    timeout: 180_000,
  },
});
