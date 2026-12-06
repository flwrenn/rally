import { sql } from "drizzle-orm";
import { expect, test } from "vitest";
import { connectDatabase, DatabaseError } from "./database.ts";

test("a server that cannot be reached is named by its network code, not by a missing SQLSTATE", async () => {
  // Port 1 on this machine has no listener, so the connection is refused at once.
  const { db, close } = connectDatabase("postgres://rally:rally@127.0.0.1:1/rally");
  try {
    const failure = await db.run((driver) => driver.execute(sql`select 1`)).catch((error) => error);
    expect(failure).toBeInstanceOf(DatabaseError);
    expect(failure).toMatchObject({ networkCode: "ECONNREFUSED", sqlState: undefined });
    expect(String(failure)).toContain("ECONNREFUSED");
    expect(String(failure)).not.toContain("rally:rally");
  } finally {
    await close();
  }
});
