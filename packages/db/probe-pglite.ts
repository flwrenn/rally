import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { probe } from "../../trial/probe-body.ts";
import * as tables from "./src/schema.ts";

const t0 = performance.now();
const client = new PGlite();
const db = drizzle({ client });
await client.waitReady;
const t1 = performance.now();
await migrate(db, { migrationsFolder: new URL("./migrations", import.meta.url).pathname });
const t2 = performance.now();
console.log(`pglite start ${(t1 - t0).toFixed(0)} ms, migrate ${(t2 - t1).toFixed(0)} ms`);
await probe(process.argv[2] ?? "?", db, tables);
await client.close();
