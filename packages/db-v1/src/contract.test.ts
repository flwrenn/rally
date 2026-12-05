import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { runContract } from "../../../trial/contract.ts";
import { recordRepository } from "./repository.ts";

runContract("drizzle 1.0-rc.6 on pglite", async () => {
  const client = new PGlite();
  const db = drizzle({ client });
  await migrate(db, { migrationsFolder: new URL("../migrations", import.meta.url).pathname });
  return { repo: recordRepository(db), close: () => client.close() };
});
