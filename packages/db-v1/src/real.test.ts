// THROWAWAY: the same contract against a real server, once per driver.
import { randomBytes } from "node:crypto";
import { drizzle as nodePg } from "drizzle-orm/node-postgres";
import { migrate as migrateNodePg } from "drizzle-orm/node-postgres/migrator";
import { drizzle as postgresJs } from "drizzle-orm/postgres-js";
import { migrate as migratePostgresJs } from "drizzle-orm/postgres-js/migrator";
import pg from "pg";
import { describe } from "vitest";
import { runContract } from "../../../trial/contract.ts";
import { probe } from "../../../trial/probe-body.ts";
import { recordRepository } from "./repository.ts";
import * as tables from "./schema.ts";

const admin = process.env.TRIAL_DATABASE_URL;
const migrationsFolder = new URL("../migrations", import.meta.url).pathname;

async function freshDatabase(): Promise<{ url: string; drop: () => Promise<void> }> {
  const name = `trial_${randomBytes(6).toString("hex")}`;
  const client = new pg.Client({ connectionString: admin });
  await client.connect();
  await client.query(`create database ${name}`);
  await client.end();
  const url = new URL(admin ?? "");
  url.pathname = `/${name}`;
  return {
    url: url.toString(),
    drop: async () => {
      const again = new pg.Client({ connectionString: admin });
      await again.connect();
      await again.query(`drop database ${name} with (force)`);
      await again.end();
    },
  };
}

describe.skipIf(!admin)("real server", () => {
  runContract("drizzle 1.0-rc.6, node-postgres", async () => {
    const { url, drop } = await freshDatabase();
    const db = nodePg(url);
    const t0 = performance.now();
    await migrateNodePg(db, { migrationsFolder });
    console.log("drizzle 1.0-rc.6 node-postgres migrate ms", (performance.now() - t0).toFixed(0));
    await probe("drizzle 1.0-rc.6 node-postgres", db, tables);
    return {
      repo: recordRepository(db),
      close: async () => {
        await db.$client.end();
        await drop();
      },
    };
  });
  runContract("drizzle 1.0-rc.6, postgres.js", async () => {
    const { url, drop } = await freshDatabase();
    const db = postgresJs(url);
    await migratePostgresJs(db, { migrationsFolder });
    await probe("drizzle 1.0-rc.6 postgres.js", db, tables);
    return {
      repo: recordRepository(db),
      close: async () => {
        await db.$client.end();
        await drop();
      },
    };
  });
});
