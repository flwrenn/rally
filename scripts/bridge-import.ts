import { bridgeDirectory } from "../apps/web/app/api/bridge/apple-health/config.ts";
import { importBridgeReceipts } from "../apps/web/lib/bridge-import.ts";
import { currentUser } from "../apps/web/lib/current-user.ts";
import { parseDatabaseConfig } from "../apps/web/lib/database.ts";
import { connectDatabase } from "../packages/db/src/index.ts";

const dir = bridgeDirectory.safeParse(process.env.RALLY_BRIDGE_DIR);
const config = parseDatabaseConfig(process.env);
if (!dir.success || !config.ok) {
  console.error("Expected DATABASE_URL and an absolute RALLY_BRIDGE_DIR outside a git checkout.");
  process.exit(2);
}

const user = await currentUser(undefined);
if (user.kind === "signed-out") {
  console.error("No current user for the bridge import.");
  process.exit(2);
}

try {
  const { db, close } = connectDatabase(config.url);
  try {
    const { applied, skipped } = await importBridgeReceipts(db, user.userId, dir.data);
    console.log(`Bridge data bodies applied: ${applied}. Skipped: ${skipped}.`);
  } finally {
    await close();
  }
} catch {
  console.error("Bridge import failed. Previously committed reads can be replayed safely.");
  process.exitCode = 1;
}
