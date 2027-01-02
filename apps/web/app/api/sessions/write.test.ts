import {
  connectDatabase,
  newLoggedSessionId,
  newPlannedSessionId,
  saveLoggedSession,
  savePlannedSession,
} from "@rally/db";
import { openTestDatabase, type TestDatabase } from "@rally/db/testing";
import { isUserId, toLoggedSession, toPlannedSession, type UserId } from "@rally/engine";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type CurrentUser, currentUser } from "../../../lib/current-user";
import { listSessions } from "./list";
import { writeSession } from "./write";

let database: TestDatabase;
beforeAll(async () => {
  database = await openTestDatabase();
});
afterAll(async () => {
  await database.close();
});

const endpoint = "http://rally.test/api/sessions";
const entry = {
  date: "2026-01-05",
  sport: "gym",
  sessionType: "strength",
  minutes: 45,
  tier: "key",
};

type Method = "POST" | "PUT";

function request(method: Method, body: unknown) {
  return new Request(endpoint, {
    method,
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify(body),
  });
}

function write(method: Method, body: unknown) {
  return writeSession(request(method, body), database.db, currentUser);
}

async function list() {
  const response = await listSessions(
    new Request(`${endpoint}?from=2026-01-05&to=2026-01-11`),
    database.db,
    currentUser,
  );
  return response.json();
}

test("the saved plan includes Other, and only the selected session changes", async () => {
  const first = await write("POST", entry);
  expect(first.status).toBe(201);
  const user = await currentUser(undefined);
  if (user.kind !== "signed-in") throw new Error("expected a signed-in user");
  const session = await first.json();
  expect(session).toStrictEqual({
    ...entry,
    id: expect.any(String),
    userId: user.userId,
    confirmation: { kind: "entered" },
    revision: 1,
  });
  const second = await (await write("POST", { ...entry, date: "2026-01-06" })).json();
  expect(second.id).not.toEqual(session.id);
  const other = await (
    await write("POST", {
      ...entry,
      date: "2026-01-11",
      sport: "other",
      sportName: "  Table  tennis ",
      sessionType: "  Club   match ",
    })
  ).json();
  expect(other).toMatchObject({
    sport: "other",
    sportName: "Table tennis",
    sessionType: "Club match",
  });
  const change = { ...entry, id: session.id, tier: "supporting", revision: 1 };
  const changed = await write("PUT", change);
  expect(changed.status).toBe(200);
  const stored = { ...session, tier: "supporting", revision: 2 };
  expect(await changed.json()).toStrictEqual({ session: stored });
  expect(await list()).toStrictEqual({
    planned: [stored, second, other],
    logged: [],
  });
});

test.each([
  { tier: undefined },
  { tier: "" },
  { tier: "high" },
  { minutes: "45" },
  { minutes: 0 },
  { minutes: 1.5 },
  { date: "2026-02-29" },
  { sessionType: "  " },
  { sport: "other" },
  { sportName: "Padel" },
  { sport: "other", sportName: "Gym" },
  { userId: "other-user" },
  { id: "plan-1" },
  { id: "E125F0FE-C44F-4F17-BDFB-FF38E08DEED4" },
  { confirmation: { kind: "entered" } },
])("invalid or server-owned fields are rejected: %j", async (fields) => {
  const before = await list();
  expect((await write("POST", { ...entry, ...fields })).status).toBe(400);
  expect(await list()).toStrictEqual(before);
});

test.each([
  { id: undefined },
  { id: "" },
  { revision: undefined },
  { revision: "1" },
  { revision: 0 },
  { revision: 1.5 },
  { tier: "high" },
  { minutes: 0 },
  { date: "2026-02-29" },
  { sessionType: "  " },
  { userId: "other-user" },
  { confirmation: { kind: "entered" } },
])("a change takes the whole session and nothing else: %j", async (fields) => {
  const saved = await (await write("POST", entry)).json();
  const before = await list();
  const change = { ...entry, id: saved.id, revision: 1, minutes: 60, ...fields };
  expect((await write("PUT", change)).status).toBe(400);
  expect(await list()).toStrictEqual(before);
});

/** Adds planned sessions as a user of their own. */
function adder(name: string) {
  if (!isUserId(name)) throw new Error("the test made a user id the record refuses");
  const signedIn = signedInAs(name);
  const range = new Request(`${endpoint}?from=2026-01-05&to=2026-01-11`);
  return {
    add: (fields: object) =>
      writeSession(request("POST", { ...entry, ...fields }), database.db, signedIn),
    planned: async () => (await (await listSessions(range, database.db, signedIn)).json()).planned,
  };
}

test("a repeat under the same id adds nothing, and is answered with what is stored", async () => {
  const { add, planned } = adder("presses-twice");
  const id = newPlannedSessionId();
  const first = await add({ id });
  expect(first.status).toBe(201);
  const stored = await first.json();
  expect(stored).toMatchObject({ ...entry, id, revision: 1 });

  for (const repeat of [await add({ id }), await add({ id, date: "2026-01-06", minutes: 50 })]) {
    expect(repeat.status).toBe(200);
    expect(await repeat.json()).toStrictEqual(stored);
  }
  expect(await planned()).toStrictEqual([stored]);
});

test("two like sessions under ids of their own are both added", async () => {
  const { add, planned } = adder("plans-two");
  const ids = [newPlannedSessionId(), newPlannedSessionId()];
  for (const id of ids) expect((await add({ id })).status).toBe(201);
  const saved = (await planned()).map(({ id }: { id: string }) => id);
  expect(saved.sort()).toStrictEqual(ids.sort());
});

test("the id of another user's planned session is refused without a word about it", async () => {
  const [mine, theirs] = [adder("guesses"), adder("is-guessed")];
  const id = newPlannedSessionId();
  await theirs.add({ id, sessionType: "Private session" });

  const response = await mine.add({ id });
  expect(response.status).toBe(500);
  expect(await response.json()).toStrictEqual({ error: "database call failed" });
  expect(await mine.planned()).toStrictEqual([]);
  expect(await theirs.planned()).toMatchObject([{ id, sessionType: "Private session" }]);
});

function signedInAs(userId: UserId): () => Promise<CurrentUser> {
  return async () => ({ kind: "signed-in", userId });
}

/** A planned session with a log, of a user of their own. */
async function planAndLog(name: string) {
  if (!isUserId(name)) throw new Error("the test made a user id the record refuses");
  const { tier, ...session } = entry;
  const own = { ...session, userId: name };
  const plan = toPlannedSession({
    ...own,
    tier,
    id: newPlannedSessionId(),
    confirmation: { kind: "entered" },
  });
  if (!plan.ok) throw new Error("the test built a planned session the record refuses");
  await savePlannedSession(database.db, plan.value);
  const id = newLoggedSessionId();
  const log = toLoggedSession({ ...own, id, effort: 6, plannedSessionId: plan.value.id });
  if (!log.ok) throw new Error("the test built a log the record refuses");
  await saveLoggedSession(database.db, log.value);
  const signedIn = signedInAs(name);
  return {
    plan: { ...plan.value, revision: 1 },
    log: { ...log.value, revision: 1 },
    change: (fields: object) => {
      const change = { ...entry, id: plan.value.id, revision: 1, ...fields };
      return writeSession(request("PUT", change), database.db, signedIn);
    },
    remove: (query = `?id=${plan.value.id}&revision=1`) =>
      writeSession(new Request(`${endpoint}${query}`, { method: "DELETE" }), database.db, signedIn),
    week: async () =>
      (
        await listSessions(
          new Request(`${endpoint}?from=2026-01-05&to=2026-01-11`),
          database.db,
          signedIn,
        )
      ).json(),
  };
}

test("a new session type goes to the log too, and the answer holds both", async () => {
  const mine = await planAndLog("renames");
  const response = await mine.change({ sessionType: "  Pull   day " });
  expect(response.status).toBe(200);
  const session = { ...mine.plan, sessionType: "Pull day", revision: 2 };
  const log = { ...mine.log, sessionType: "Pull day", revision: 2 };
  expect(await response.json()).toStrictEqual({ session, log });
  expect(await mine.week()).toStrictEqual({ planned: [session], logged: [log] });
});

test("a repeat is answered like the change, and a late one is refused with what is stored", async () => {
  const mine = await planAndLog("repeats");
  expect((await mine.change({ minutes: 60 })).status).toBe(200);
  const stored = { ...mine.plan, minutes: 60, revision: 2 };
  const repeat = await mine.change({ minutes: 60 });
  expect([repeat.status, await repeat.json()]).toStrictEqual([200, { session: stored }]);

  for (const late of [await mine.change({ minutes: 50 }), await mine.remove()]) {
    expect(late.status).toBe(409);
    expect(await late.json()).toStrictEqual({ error: "planned session changed", session: stored });
  }
  expect(await mine.week()).toStrictEqual({ planned: [stored], logged: [mine.log] });
});

test("a deleted planned session leaves its log, and the answer holds it", async () => {
  const mine = await planAndLog("deletes");
  const response = await mine.remove();
  expect(response.status).toBe(200);
  const { plannedSessionId: _, ...unlinked } = mine.log;
  const log = { ...unlinked, revision: 2 };
  expect(await response.json()).toStrictEqual({ log });
  expect(await mine.week()).toStrictEqual({ planned: [], logged: [log] });

  const again = await mine.remove();
  expect(again.status).toBe(404);
  expect(await again.json()).toStrictEqual({ error: "planned session not found" });
});

test("another user's planned session is not found", async () => {
  const mine = await planAndLog("asks");
  const theirs = await planAndLog("owns");
  const query = `?id=${theirs.plan.id}&revision=1`;
  for (const refused of [await mine.change({ id: theirs.plan.id }), await mine.remove(query)]) {
    expect(refused.status).toBe(404);
    expect(await refused.json()).toStrictEqual({ error: "planned session not found" });
  }
  expect(await theirs.week()).toStrictEqual({ planned: [theirs.plan], logged: [theirs.log] });
});

test.each([
  "",
  "?id=X",
  "?revision=1",
  "?id=X&revision=0",
  "?id=X&revision=1.5",
  "?id=X&revision=",
  "?id=X&revision=1&all=1",
])("a delete names one session and its revision, not %j", async (query) => {
  const mine = await planAndLog(`names${query.replaceAll(/\W/g, "-")}`);
  const response = await mine.remove(query.replace("X", mine.plan.id));
  expect(response.status).toBe(400);
  expect(await response.json()).toStrictEqual({ error: "invalid delete" });
  expect(await mine.week()).toStrictEqual({ planned: [mine.plan], logged: [mine.log] });
});

test("only a signed-in user can delete", async () => {
  const mine = await planAndLog("stays");
  const remove = new Request(`${endpoint}?id=${mine.plan.id}&revision=1`, { method: "DELETE" });
  const denied = await writeSession(remove, database.db, async () => ({ kind: "signed-out" }));
  expect(denied.status).toBe(401);
  expect(await mine.week()).toStrictEqual({ planned: [mine.plan], logged: [mine.log] });
});

test("a failed write does not return the session or the database details", async () => {
  const { db, close } = connectDatabase("postgres://rally:invented@127.0.0.1:1/rally");
  try {
    const response = await writeSession(request("POST", entry), db, currentUser);
    expect(response.status).toBe(500);
    expect(await response.json()).toStrictEqual({ error: "database call failed" });
  } finally {
    await close();
  }
});

test.each(["POST", "PUT"])("%s checks the user and JSON before writing", async (method) => {
  const bad = new Request(endpoint, {
    method,
    body: "{",
    headers: { "content-type": "application/json" },
  });
  const denied = await writeSession(bad, database.db, async () => ({ kind: "signed-out" }));
  expect(denied.status).toBe(401);
  expect(bad.bodyUsed).toBe(false);
  expect((await writeSession(bad, database.db, currentUser)).status).toBe(400);
  const plain = new Request(endpoint, { method, body: JSON.stringify(entry) });
  expect((await writeSession(plain, database.db, currentUser)).status).toBe(415);
});
