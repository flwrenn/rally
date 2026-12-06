// Applies the committed migrations that the database does not have yet. The web app never migrates.
// usage: DATABASE_URL=postgres://… node scripts/db-migrate.ts
// exit:  0 the database has every committed migration, 1 a database call failed, 2 bad invocation.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import {
  connectDatabase,
  DatabaseError,
  isDatabaseUrl,
  migrateDatabase,
} from "../packages/db/src/index.ts";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. It names the database that gets the migrations.");
  process.exit(2);
}
if (!isDatabaseUrl(url)) {
  // The value holds a password, so it is not printed.
  console.error("DATABASE_URL is not a postgres:// or postgresql:// URL the driver can read.");
  process.exit(2);
}

// One folder per migration, as `pnpm --filter @rally/db generate` writes them.
const committed = readdirSync(join(import.meta.dirname, "..", "packages", "db", "migrations"), {
  withFileTypes: true,
})
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

const { db, close } = connectDatabase(url);
try {
  await migrateDatabase(db);
  // The database package does not say which of them this run applied.
  console.log("The database has every committed migration:");
  for (const name of committed) console.log(`  ${name}`);
} catch (error) {
  if (!(error instanceof DatabaseError)) throw error;
  // The message names a code and holds no part of the URL.
  console.error(`The migrations were not applied: ${error.message}`);
  process.exitCode = 1;
} finally {
  await close();
}
