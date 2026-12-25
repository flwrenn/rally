import { isUserId, toLoggedSession } from "@rally/engine";
import { sql } from "drizzle-orm";
import { expect, test } from "vitest";
import { connectDatabase, DatabaseError, isDatabaseUrl, run } from "./database.ts";
import { newLoggedSessionId } from "./ids.ts";
import { listLoggedSessions, saveLoggedSession } from "./sessions.ts";
import { openTestDatabase } from "./testing.ts";

test("a database URL is a postgres or postgresql URL that the driver can read", () => {
  for (const url of [
    "postgres://rally:invented@db.rally.test:5432/rally",
    "postgresql://rally@db.rally.test/rally",
    "POSTGRESQL://rally@db.rally.test/rally",
    // A Unix socket, which the driver reads and a generic URL parser does not.
    "postgresql://rally:invented@/rally?host=/var/run/postgresql",
  ]) {
    expect(isDatabaseUrl(url)).toBe(true);
  }
  for (const url of [
    "",
    "not a url",
    "mysql://rally:invented@db.rally.test/rally",
    "https://rally:invented@db.rally.test/rally",
    // The driver throws on this password when it decodes it.
    "postgres://rally:%FF@db.rally.test/rally",
    // And on an option whose value it does not know.
    "postgres://rally@db.rally.test/rally?sslnegotiation=typo",
    // The driver keeps a port that no socket can use.
    "postgres://rally@db.rally.test/rally?port=65536",
  ]) {
    expect(isDatabaseUrl(url)).toBe(false);
  }
});

test("a server that cannot be reached is named by its network code, not by a missing SQLSTATE", async () => {
  // Port 1 on this machine has no listener, so the connection is refused at once.
  const { db, close } = connectDatabase("postgres://rally:rally@127.0.0.1:1/rally");
  try {
    const failure = await run(db, (driver) => driver.execute(sql`select 1`)).catch(
      (error) => error,
    );
    expect(failure).toBeInstanceOf(DatabaseError);
    expect(failure).toMatchObject({ networkCode: "ECONNREFUSED", sqlState: undefined });
    expect(String(failure)).toContain("ECONNREFUSED");
    expect(String(failure)).not.toContain("rally:rally");
  } finally {
    await close();
  }
});

test("a database handle gives a caller outside this package nothing to call", async () => {
  const { db, close } = connectDatabase("postgres://rally:rally@127.0.0.1:1/rally");
  try {
    expect(Reflect.ownKeys(db)).toEqual([]);
    // @ts-expect-error the driver is reached only through this package's own functions
    expect(db.run).toBeUndefined();
  } finally {
    await close();
  }
});

const serverUrl = process.env.RALLY_TEST_DATABASE_URL;

// PGlite has no second connection to drop the first one from, so this runs on a server only.
test.skipIf(!serverUrl)(
  "a connection the server drops while idle does not end the process, and the next call works",
  async () => {
    const name = `rally-drop-${process.pid}-${Date.now()}`;
    const mine = new URL(serverUrl ?? "");
    mine.searchParams.set("application_name", name);
    const { db, close } = connectDatabase(mine.href);
    const admin = connectDatabase(serverUrl ?? "");
    try {
      await run(db, (driver) => driver.execute(sql`select 1`));
      await run(admin.db, (driver) =>
        driver.execute(
          sql`select pg_terminate_backend(pid) from pg_stat_activity where application_name = ${name}`,
        ),
      );
      // The pool hears of the dropped connection on a later turn of the event loop.
      await new Promise((resolve) => setTimeout(resolve, 200));
      await expect(run(db, (driver) => driver.execute(sql`select 1`))).resolves.toBeDefined();
    } finally {
      await admin.close();
      await close();
    }
  },
);

// One connection, so `set timezone` holds for the read that follows. A server's
// pool gives no such promise, so this runs on PGlite only.
test.skipIf(Boolean(serverUrl))(
  "a calendar date comes back as the same day in a time zone that skipped it",
  async () => {
    const database = await openTestDatabase();
    try {
      // Samoa moved across the date line and had no 2011-12-30.
      await database.execute("set timezone = 'Pacific/Apia'");
      const userId = "user-apia";
      const parsed = toLoggedSession({
        id: newLoggedSessionId(),
        userId,
        date: "2011-12-30",
        sport: "gym",
        sessionType: "lower body",
        minutes: 60,
        effort: 6,
      });
      if (!parsed.ok || !isUserId(userId)) throw new Error("the test built an invalid session");
      await saveLoggedSession(database.db, parsed.value);
      const range = { from: parsed.value.date, to: parsed.value.date };
      expect(await listLoggedSessions(database.db, userId, range)).toStrictEqual([
        { ...parsed.value, revision: 1 },
      ]);
    } finally {
      await database.close();
    }
  },
);
