import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { probeMessage } from "../../trial/probe-message.ts";
import * as tables from "./src/schema.ts";

const client = new PGlite();
const db = drizzle({ client });
await migrate(db, { migrationsFolder: new URL("./migrations", import.meta.url).pathname });
await probeMessage(process.argv[2] ?? "?", db, tables);
await client.close();
