import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { connectDatabase, type Database, guard, migrateDatabase, run } from "./database.ts";

export type TestDatabase = {
  readonly db: Database;
  /** Runs SQL as written, to plant a row that no repository function writes. */
  readonly execute: (statement: string) => Promise<void>;
  readonly close: () => Promise<void>;
};

type Opened = Pick<TestDatabase, "db" | "close">;

/**
 * Opens a migrated, empty database for a test. It is an in-memory PGlite, so
 * the check needs no service and no network. With RALLY_TEST_DATABASE_URL set,
 * it is a new database on that server, dropped again on close.
 */
export async function openTestDatabase(): Promise<TestDatabase> {
  const serverUrl = process.env.RALLY_TEST_DATABASE_URL;
  const { db, close } = serverUrl ? await openOnServer(serverUrl) : openInMemory();
  try {
    await migrateDatabase(db);
  } catch (error) {
    await close();
    throw error;
  }
  return { db, execute: (statement) => execute(db, statement), close };
}

async function execute(db: Database, statement: string): Promise<void> {
  await run(db, (driver) => driver.execute(sql.raw(statement)));
}

function openInMemory(): Opened {
  const client = new PGlite();
  return { db: guard(drizzle({ client })), close: () => client.close() };
}

async function openOnServer(serverUrl: string): Promise<Opened> {
  const name = `rally_test_${randomUUID().replaceAll("-", "")}`;
  await onServer(serverUrl, `create database ${name}`);
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  const { db, close } = connectDatabase(url.href);
  return {
    db,
    close: async () => {
      await close();
      await onServer(serverUrl, `drop database ${name}`);
    },
  };
}

async function onServer(serverUrl: string, statement: string): Promise<void> {
  const { db, close } = connectDatabase(serverUrl);
  try {
    await execute(db, statement);
  } finally {
    await close();
  }
}
