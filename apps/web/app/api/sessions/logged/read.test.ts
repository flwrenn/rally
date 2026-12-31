import { deleteLoggedSession, newLoggedSessionId, saveLoggedSession } from "@rally/db";
import { openTestDatabase, type TestDatabase } from "@rally/db/testing";
import { isUserId, toLoggedSession, type UserId } from "@rally/engine";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import type { CurrentUser } from "../../../../lib/current-user";
import { readLoggedSession } from "./read";

let database: TestDatabase;
beforeAll(async () => {
  database = await openTestDatabase();
});
afterAll(async () => {
  await database.close();
});
afterEach(() => {
  vi.restoreAllMocks();
});

let users = 0;
/** A user with one log. */
async function athlete() {
  const userId = `reader-${++users}`;
  if (!isUserId(userId)) throw new Error("the test made a user id the record refuses");
  const parsed = toLoggedSession({
    id: newLoggedSessionId(),
    userId,
    date: "2026-12-16",
    sport: "gym",
    sessionType: "Private session",
    minutes: 40,
    effort: 6,
  });
  if (!parsed.ok) throw new Error("the test built a log the record refuses");
  await saveLoggedSession(database.db, parsed.value);
  return { userId, log: parsed.value };
}

function read(userId: UserId, query: string, db = database.db) {
  const request = new Request(`http://rally.test/api/sessions/logged${query}`);
  const currentUser = async (): Promise<CurrentUser> => ({ kind: "signed-in", userId });
  return readLoggedSession(request, db, currentUser);
}

test("a log is read by its id until it is deleted", async () => {
  const { userId, log } = await athlete();
  const found = await read(userId, `?id=${log.id}`);
  expect(found.status).toBe(200);
  expect(await found.json()).toStrictEqual({ ...log, revision: 1 });

  await deleteLoggedSession(database.db, userId, log.id, 1);
  const gone = await read(userId, `?id=${log.id}`);
  expect(gone.status).toBe(410);
  expect(await gone.json()).toStrictEqual({ error: "logged session deleted" });
});

test("an unknown log and another user's look the same", async () => {
  const [mine, theirs] = [await athlete(), await athlete()];
  for (const id of [newLoggedSessionId(), theirs.log.id, "log-1"]) {
    const response = await read(mine.userId, `?id=${id}`);
    expect(response.status).toBe(404);
    expect(await response.json()).toStrictEqual({ error: "logged session not found" });
  }
});

test("a read names a log and needs a signed-in user", async () => {
  const { userId, log } = await athlete();
  for (const query of ["", "?id=", "?id=%20"]) {
    const response = await read(userId, query);
    expect(response.status).toBe(400);
    expect(await response.json()).toStrictEqual({ error: "invalid id" });
  }
  const request = new Request(`http://rally.test/api/sessions/logged?id=${log.id}`);
  const denied = await readLoggedSession(request, database.db, async () => ({
    kind: "signed-out",
  }));
  expect(denied.status).toBe(401);
});

test("a failed read returns no session or database details", async () => {
  const printed = vi.spyOn(console, "error").mockImplementation(() => {});
  const { userId, log } = await athlete();
  const closed = await openTestDatabase();
  await closed.close();
  const response = await read(userId, `?id=${log.id}`, closed.db);
  expect(response.status).toBe(500);
  expect(await response.json()).toStrictEqual({ error: "database call failed" });
  const said = printed.mock.calls.flat().join(" ");
  expect(said).toContain("GET /api/sessions/logged");
  expect(said).not.toContain(log.id);
});
