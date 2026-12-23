import { join } from "node:path";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { drizzle } from "drizzle-orm/node-postgres";
import {
  migrate,
  type PgAsyncDatabase,
  type PgAsyncTransaction,
  type PgQueryResultHKT,
} from "drizzle-orm/pg-core";
import pg from "pg";

/** Any PostgreSQL driver Drizzle wraps: node-postgres in the app, PGlite in the tests. */
export type Driver = PgAsyncDatabase<PgQueryResultHKT>;
export type Transaction = PgAsyncTransaction<PgQueryResultHKT>;

type Call<T> = (driver: Driver) => PromiseLike<T>;
type Run = <T>(call: Call<T>) => Promise<T>;

/**
 * The database, as the rest of the app holds it. A handle is an empty object:
 * it has nothing a caller outside this package can use or find (boundary 4).
 */
export type Database = { readonly __brand: "Database" };

// The way to the driver is kept here, off the handle. `run` is the only use of
// it, so no call can skip the translation of what the driver throws.
const runs = new WeakMap<object, Run>();

function isDatabase(value: object): value is Database {
  return runs.has(value);
}

export function run<T>(db: Database, call: Call<T>): Promise<T> {
  const guarded = runs.get(db);
  if (guarded === undefined) throw new Error("not a database handle from this package");
  return guarded(call);
}

/**
 * The only error a database call throws out of this package. It names the
 * SQLSTATE and the constraint, or the network code when the server was not
 * reached, or the stored row the record cannot hold, by its id if it has one
 * and its fields. It carries no other value of a row. The driver's own error holds the
 * query, its parameters, and in `detail` the whole refused row, so it would put
 * health values in a log.
 */
export class DatabaseError extends Error {
  override readonly name = "DatabaseError";
  readonly sqlState: string | undefined;
  readonly constraint: string | undefined;
  readonly networkCode: string | undefined;

  constructor(
    code: FailureCode | undefined,
    constraint: string | undefined,
    message: string = failureMessage(code, constraint),
  ) {
    super(message);
    this.sqlState = code?.kind === "sql-state" ? code.value : undefined;
    this.networkCode = code?.kind === "network" ? code.value : undefined;
    this.constraint = constraint;
  }
}

type FailureCode = { kind: "sql-state" | "network"; value: string };

function failureMessage(code: FailureCode | undefined, constraint: string | undefined): string {
  if (code === undefined) return "a database call failed with no code";
  if (code.kind === "network") return `a database call failed with ${code.value}`;
  const on = constraint === undefined ? "" : ` on ${constraint}`;
  return `a database call failed with SQLSTATE ${code.value}${on}`;
}

/**
 * A stored row that the engine's constructors refuse. The table took a write
 * that did not come through this package. `description` names the row by its
 * id and the refused fields, and holds no other value of the row.
 */
export function unreadableRow(description: string): DatabaseError {
  return new DatabaseError(undefined, undefined, description);
}

const sqlState = /^[0-9A-Z]{5}$/;
// What Node names a failed connection, such as ECONNREFUSED or ETIMEDOUT.
const networkCode = /^E[A-Z0-9_]+$/;

function failureCode(value: unknown): FailureCode | undefined {
  if (typeof value !== "object" || value === null || !("code" in value)) return undefined;
  if (typeof value.code !== "string") return undefined;
  if (sqlState.test(value.code)) return { kind: "sql-state", value: value.code };
  if (networkCode.test(value.code)) return { kind: "network", value: value.code };
  return undefined;
}

// Drizzle wraps what the driver threw and keeps it as `cause`.
function toDatabaseError(thrown: unknown): DatabaseError {
  const cause = thrown instanceof Error ? thrown.cause : undefined;
  for (const source of [thrown, cause]) {
    const code = failureCode(source);
    if (code === undefined) continue;
    const constraint =
      typeof source === "object" &&
      source !== null &&
      "constraint" in source &&
      typeof source.constraint === "string"
        ? source.constraint
        : undefined;
    return new DatabaseError(code, constraint);
  }
  return new DatabaseError(undefined, undefined);
}

export function guard(driver: Driver): Database {
  const handle = Object.freeze({});
  runs.set(handle, async (call) => {
    try {
      return await call(driver);
    } catch (thrown) {
      throw toDatabaseError(thrown);
    }
  });
  if (!isDatabase(handle)) throw new Error("the handle was not registered");
  return handle;
}

/**
 * Whether a value names a database this package can connect to. The driver
 * reads a host out of any URL, whatever its scheme, and keeps a port that no
 * socket can use, so those two are checked here. Everything else is the
 * driver's own reading of the value: building a client parses it and connects
 * to nothing.
 */
export function isDatabaseUrl(value: string): boolean {
  if (!/^postgres(?:ql)?:\/\//i.test(value)) return false;
  try {
    const { port } = new pg.Client({ connectionString: value });
    return Number.isInteger(port) && port >= 1 && port <= 65535;
  } catch {
    return false;
  }
}

export function connectDatabase(url: string): { db: Database; close: () => Promise<void> } {
  const driver = drizzle(url);
  // The pool emits "error" when an idle connection drops, as after the laptop
  // sleeps or PostgreSQL restarts. With no listener Node ends the process. The
  // pool has already removed that connection, and the next call opens a new one.
  driver.$client.on("error", () => {});
  return { db: guard(driver), close: () => driver.$client.end() };
}

/** Applies the committed migrations that the database does not have yet. */
export async function migrateDatabase(db: Database): Promise<void> {
  // Found from this module, so it does not depend on where the process started.
  // Read here and not when the module loads, because a bundler that inlines
  // this file gives it another folder, and only a caller that migrates needs it.
  const migrationsFolder = join(import.meta.dirname, "..", "migrations");
  const migrations = readMigrationFiles({ migrationsFolder });
  await run(db, (driver) => migrate(migrations, driver, { migrationsFolder }));
}
