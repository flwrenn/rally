// Recomputes the current user's daily totals from the stored Health samples,
// for samples stored before totals existed and after any change to the rule.
// Running it again changes nothing.
// usage: DATABASE_URL=postgres://… node scripts/daily-totals-rebuild.ts
// exit:  0 the totals were rebuilt, 1 a database call failed, 2 bad invocation.
import { currentUser } from "../apps/web/lib/current-user.ts";
import { parseDatabaseConfig } from "../apps/web/lib/database.ts";
import { connectDatabase, rebuildDailyTotals } from "../packages/db/src/index.ts";

const config = parseDatabaseConfig(process.env);
if (!config.ok) {
  console.error("Expected DATABASE_URL.");
  process.exit(2);
}

const user = await currentUser(undefined);
if (user.kind === "signed-out") {
  console.error("No current user for the daily totals.");
  process.exit(2);
}

try {
  const { db, close } = connectDatabase(config.url);
  try {
    const stored = await rebuildDailyTotals(db, user.userId);
    console.log(`Daily totals stored: ${stored}.`);
  } finally {
    await close();
  }
} catch {
  console.error(
    "Daily totals rebuild failed. Each type that finished is kept, and a rerun is safe.",
  );
  process.exitCode = 1;
}
