import { join } from "node:path";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate, type PgAsyncDatabase, type PgQueryResultHKT } from "drizzle-orm/pg-core";

/** Any PostgreSQL driver Drizzle wraps: node-postgres in the app, PGlite in the tests. */
export type Driver = PgAsyncDatabase<PgQueryResultHKT>;

/**
 * The database, as the rest of the app holds it. `run` is the only way to the
 * driver, so no call can skip the translation of what the driver throws.
 */
export type Database = {
  readonly run: <T>(call: (driver: Driver) => PromiseLike<T>) => Promise<T>;
};

/**
 * The only error a database call throws out of this package. It names the
 * SQLSTATE and the constraint and nothing else. The driver's own error holds
 * the query, its parameters, and in `detail` the whole refused row, so it would
 * put health values in a log.
 */
export class DatabaseError extends Error {
  override readonly name = "DatabaseError";
  readonly sqlState: string | undefined;
  readonly constraint: string | undefined;

  constructor(sqlState: string | undefined, constraint: string | undefined) {
    super(
      sqlState === undefined
        ? "a database call failed with no SQLSTATE"
        : `a database call failed with SQLSTATE ${sqlState}${
            constraint === undefined ? "" : ` on ${constraint}`
          }`,
    );
    this.sqlState = sqlState;
    this.constraint = constraint;
  }
}

// A driver also fails with codes that are not SQLSTATEs, such as ECONNREFUSED.
const sqlState = /^[0-9A-Z]{5}$/;

function hasSqlState(value: unknown): value is { code: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    "code" in value &&
    typeof value.code === "string" &&
    sqlState.test(value.code)
  );
}

// Drizzle wraps what the driver threw and keeps it as `cause`.
function toDatabaseError(thrown: unknown): DatabaseError {
  const cause = thrown instanceof Error ? thrown.cause : undefined;
  const source = [thrown, cause].find(hasSqlState);
  if (source === undefined) return new DatabaseError(undefined, undefined);
  const constraint =
    "constraint" in source && typeof source.constraint === "string" ? source.constraint : undefined;
  return new DatabaseError(source.code, constraint);
}

export function guard(driver: Driver): Database {
  return {
    run: async (call) => {
      try {
        return await call(driver);
      } catch (thrown) {
        throw toDatabaseError(thrown);
      }
    },
  };
}

export function connectDatabase(url: string): { db: Database; close: () => Promise<void> } {
  const driver = drizzle(url);
  return { db: guard(driver), close: () => driver.$client.end() };
}

/** Applies the committed migrations that the database does not have yet. */
export async function migrateDatabase(db: Database): Promise<void> {
  // Found from this module, so it does not depend on where the process started.
  // Read here and not when the module loads, because a bundler that inlines
  // this file gives it another folder, and only a caller that migrates needs it.
  const migrationsFolder = join(import.meta.dirname, "..", "migrations");
  const migrations = readMigrationFiles({ migrationsFolder });
  await db.run((driver) => migrate(migrations, driver, { migrationsFolder }));
}
