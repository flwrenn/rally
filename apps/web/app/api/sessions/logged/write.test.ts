import { newLoggedSessionId, newPlannedSessionId, savePlannedSession } from "@rally/db";
import { openTestDatabase, type TestDatabase } from "@rally/db/testing";
import { isUserId, type PlannedSessionInput, toPlannedSession, type UserId } from "@rally/engine";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import type { CurrentUser } from "../../../../lib/current-user";
import { listSessions } from "../list";
import { writeLoggedSession } from "./write";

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

const endpoint = "http://rally.test/api/sessions";
const strength = { date: "2026-12-16", sport: "gym", sessionType: "Strength" };
const entry = { ...strength, minutes: 40, effort: 6 };

const LOG_ID = "0d9cdb41-bcf8-4423-846c-32127c86d596";

function attemptIds() {
  const [id, replaces] = [newLoggedSessionId(), newLoggedSessionId()];
  return { id, replaces, plannedSessionId: newPlannedSessionId() };
}

let users = 0;
function newUser(): UserId {
  const id = `user-${++users}`;
  if (!isUserId(id)) throw new Error("the test made a user id the record refuses");
  return id;
}

function signedInAs(userId: UserId): () => Promise<CurrentUser> {
  return async () => ({ kind: "signed-in", userId });
}

function plan(
  userId: UserId,
  confirmation: PlannedSessionInput["confirmation"] = { kind: "entered" },
) {
  const parsed = toPlannedSession({
    ...strength,
    id: newPlannedSessionId(),
    userId,
    minutes: 45,
    tier: "optional",
    confirmation,
  });
  if (!parsed.ok) throw new Error("the test built a planned session the record refuses");
  return parsed.value;
}

function request(
  body: string,
  mediaType = "application/json; charset=utf-8",
  method: "POST" | "PATCH" | "PUT" = "POST",
) {
  return new Request(`${endpoint}/logged`, {
    method,
    headers: { "content-type": mediaType },
    body,
  });
}

function post(userId: UserId, body: unknown) {
  return writeLoggedSession(request(JSON.stringify(body)), database.db, signedInAs(userId));
}

function patch(userId: UserId, body: unknown) {
  const move = request(JSON.stringify(body), undefined, "PATCH");
  return writeLoggedSession(move, database.db, signedInAs(userId));
}

function put(userId: UserId, body: unknown) {
  const change = request(JSON.stringify(body), undefined, "PUT");
  return writeLoggedSession(change, database.db, signedInAs(userId));
}

function remove(userId: UserId, query: string) {
  const deletion = new Request(`${endpoint}/logged${query}`, { method: "DELETE" });
  return writeLoggedSession(deletion, database.db, signedInAs(userId));
}

/** A session as the API lists it before anyone changed it. */
const listed = <T extends object>(session: T) => ({ ...session, revision: 1 });

async function week(userId: UserId) {
  const get = new Request(`${endpoint}?from=2026-12-14&to=2026-12-20`);
  const response = await listSessions(get, database.db, signedInAs(userId));
  expect(response.status).toBe(200);
  return response.json();
}

test("standalone sessions get distinct ids and preserve zero effort and unanswered ratings", async () => {
  const userId = newUser();
  const first = await post(userId, { ...entry, effort: 0 });
  expect(first.status).toBe(201);
  const saved = await first.json();
  expect(saved).toStrictEqual(
    listed({ ...entry, effort: 0, ratings: {}, id: expect.any(String), userId }),
  );

  const other = {
    ...entry,
    date: "2026-12-17",
    sport: "other",
    sportName: "Padel",
    effort: 10,
    ratings: { breathing: 10 },
  };
  const second = await post(userId, { ...other, sportName: "  Padel " });
  expect(second.status).toBe(201);
  const next = await second.json();
  expect(next).toStrictEqual(listed({ ...other, id: expect.any(String), userId }));
  expect(next.id).not.toEqual(saved.id);
  expect(await week(userId)).toStrictEqual({ planned: [], logged: [saved, next] });
});

test.each([
  { kind: "entered" },
  { kind: "confirmed", confirmedAt: "2026-12-14T09:00:00.000Z" },
] as const)(
  "a plan marked $kind accepts one log and keeps it after a retry",
  async (confirmation) => {
    const userId = newUser();
    const planned = plan(userId, confirmation);
    await savePlannedSession(database.db, planned);
    const linked = { ...entry, ratings: { legs: 0, upperBody: 7 }, plannedSessionId: planned.id };
    const response = await post(userId, linked);
    expect(response.status).toBe(201);
    const saved = await response.json();
    expect(saved).toStrictEqual(listed({ ...linked, id: expect.any(String), userId }));
    expect(saved.id).not.toEqual(planned.id);
    const before = await week(userId);
    expect(before).toStrictEqual({ planned: [listed(planned)], logged: [saved] });

    for (const attempt of [linked, { ...linked, minutes: 55 }]) {
      const retry = await post(userId, attempt);
      expect(retry.status).toBe(409);
      expect(await retry.json()).toStrictEqual({ error: "planned session already logged" });
      expect(await week(userId)).toStrictEqual(before);
    }
  },
);

test("unknown, unconfirmed and other users' plans all return the same 404", async () => {
  const userId = newUser();
  const other = newUser();
  const theirs = plan(other);
  await savePlannedSession(database.db, theirs);
  const unconfirmed = plan(userId);
  await database.plantUnconfirmed(unconfirmed);
  const before = await week(userId);
  const otherBefore = await week(other);

  for (const plannedSessionId of [newPlannedSessionId(), "unknown", unconfirmed.id, theirs.id]) {
    const response = await post(userId, { ...entry, plannedSessionId });
    expect(response.status).toBe(404);
    expect(await response.json()).toStrictEqual({ error: "planned session not found" });
    expect(await week(userId)).toStrictEqual(before);
    expect(await week(other)).toStrictEqual(otherBefore);
  }
});

test("an invalid body-area rating names the refused field", async () => {
  const userId = newUser();
  const monday = await post(userId, { ...entry, date: "2026-12-14" });
  expect(monday.status).toBe(201);
  const before = await week(userId);
  const response = await post(userId, { ...entry, ratings: { legs: 11 } });
  expect(response.status).toBe(400);
  expect(await response.json()).toStrictEqual({
    error: "invalid logged session",
    issues: [{ field: "ratings.legs", problem: "must be a whole number from 0 to 10" }],
  });
  expect(await week(userId)).toStrictEqual(before);
});

test.each([
  { minutes: undefined },
  { minutes: "40" },
  { minutes: 0 },
  { minutes: 1.5 },
  { effort: undefined },
  { effort: "6" },
  { effort: null },
  { effort: -1 },
  { effort: 6.5 },
  { effort: 11 },
  { ratings: null },
  { ratings: [] },
  { ratings: { breathing: -1 } },
  { ratings: { legs: "0" } },
  { ratings: { upperBody: 1.5 } },
  { ratings: { legs: null } },
  { ratings: { arms: 1 } },
  { legs: 0 },
  { date: "2026-02-29" },
  { sessionType: " " },
  { sport: "other" },
  { sportName: "Padel" },
  { plannedSessionId: "" },
  { plannedSessionId: null },
  { id: newLoggedSessionId(), replaces: newLoggedSessionId() },
  { ...attemptIds(), replaces: "log-1" },
  { ...attemptIds(), replaces: { toString: null } },
  { ...attemptIds(), id: undefined },
  { ...attemptIds(), id: "log-1" },
  { ...attemptIds(), id: LOG_ID.toUpperCase() },
  { userId: "other-user" },
  { id: "log-1" },
  { id: LOG_ID.toUpperCase() },
  { id: null },
  { tier: "key" },
  { confirmation: { kind: "entered" } },
])("invalid or server-owned fields leave the week unchanged: %j", async (fields) => {
  const userId = newUser();
  const before = await week(userId);
  const response = await post(userId, { ...entry, ...fields });
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ error: "invalid logged session" });
  expect(await week(userId)).toStrictEqual(before);
});

/** A plan whose first attempt holds the link, and a redo that was logged as unplanned. */
async function abortedAndRedone(userId = newUser()) {
  const planned = plan(userId);
  await savePlannedSession(database.db, planned);
  const attempt = { ...entry, minutes: 10, effort: 2, plannedSessionId: planned.id };
  const aborted = await (await post(userId, attempt)).json();
  const redo = await (await post(userId, { ...entry, date: "2026-12-17" })).json();
  return { userId, planned: listed(planned), aborted, redo };
}

test("a moved link leaves both logs, with the redo on the plan, and a retry changes nothing", async () => {
  const { userId, planned, aborted, redo } = await abortedAndRedone();
  const { plannedSessionId, ...unplanned } = aborted;
  expect(await week(userId)).toStrictEqual({ planned: [planned], logged: [aborted, redo] });

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const response = await patch(userId, { id: redo.id, plannedSessionId, replaces: aborted.id });
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(await week(userId)).toStrictEqual({
      planned: [planned],
      logged: [
        { ...unplanned, revision: 2 },
        { ...redo, plannedSessionId, revision: 2 },
      ],
    });
  }
});

test("another attempt takes the place of the log on the plan, and its id is saved once", async () => {
  const userId = newUser();
  const planned = plan(userId);
  await savePlannedSession(database.db, planned);
  const plannedSessionId = planned.id;
  const aborted = await (await post(userId, { ...entry, minutes: 10, plannedSessionId })).json();
  const id = newLoggedSessionId();
  const attempt = { ...entry, id, date: "2026-12-17", plannedSessionId, replaces: aborted.id };

  const response = await post(userId, attempt);
  expect(response.status).toBe(201);
  const saved = await response.json();
  const { replaces: _, ...stored } = attempt;
  expect(saved).toStrictEqual(listed({ ...stored, ratings: {}, userId }));
  const { plannedSessionId: __, ...unplanned } = aborted;
  const after = { planned: [listed(planned)], logged: [{ ...unplanned, revision: 2 }, saved] };
  expect(await week(userId)).toStrictEqual(after);

  const repeat = await post(userId, { ...attempt, minutes: 55 });
  expect(repeat.status).toBe(200);
  expect(await repeat.json()).toStrictEqual(saved);
  expect(await week(userId)).toStrictEqual(after);

  const late = await post(userId, { ...attempt, id: newLoggedSessionId() });
  expect(late.status).toBe(409);
  expect(await late.json()).toStrictEqual({
    error: "another log on the planned session",
    log: saved,
  });
  expect(await week(userId)).toStrictEqual(after);
});

test("a log with no plan is saved once under the id it comes with", async () => {
  const userId = newUser();
  const climb = { ...entry, sport: "bouldering", id: newLoggedSessionId(), ratings: { legs: 0 } };

  const response = await post(userId, climb);
  expect(response.status).toBe(201);
  const saved = await response.json();
  expect(saved).toStrictEqual(listed({ ...climb, userId }));

  const repeat = await post(userId, { ...climb, minutes: 55, date: "2026-12-17" });
  expect(repeat.status).toBe(200);
  expect(await repeat.json()).toStrictEqual(saved);
  expect(await week(userId)).toStrictEqual({ planned: [], logged: [saved] });
});

test("the first log on a plan is saved once under the id it comes with", async () => {
  const userId = newUser();
  const planned = plan(userId);
  await savePlannedSession(database.db, planned);
  const first = { ...entry, id: newLoggedSessionId(), plannedSessionId: planned.id };

  const response = await post(userId, first);
  expect(response.status).toBe(201);
  const saved = await response.json();
  expect(saved).toStrictEqual(listed({ ...first, ratings: {}, userId }));

  const repeat = await post(userId, { ...first, minutes: 55 });
  expect(repeat.status).toBe(200);
  expect(await repeat.json()).toStrictEqual(saved);
  expect(await week(userId)).toStrictEqual({ planned: [listed(planned)], logged: [saved] });
});

test("a change clears a rating, keeps a zero and the link, and is answered alike when repeated", async () => {
  const { userId, planned, redo } = await abortedAndRedone();
  const id = newLoggedSessionId();
  const other = plan(userId);
  await savePlannedSession(database.db, other);
  const linked = { ...entry, id, ratings: { breathing: 2, legs: 4 }, plannedSessionId: other.id };
  await post(userId, linked);
  const { plannedSessionId, ...fields } = linked;
  const change = { ...fields, revision: 1, effort: 0, ratings: { legs: 0 } };

  const stored = { ...change, plannedSessionId, userId, revision: 2 };
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const response = await put(userId, change);
    expect(response.status).toBe(200);
    expect(await response.json()).toStrictEqual(stored);
  }
  const { logged } = await week(userId);
  expect(logged).toHaveLength(3);
  expect(logged).toContainEqual(stored);
  expect(logged).toContainEqual(redo);
  expect(logged).toContainEqual(expect.objectContaining({ plannedSessionId: planned.id }));
});

test("a change or a delete that comes late is refused with what is stored", async () => {
  const { userId, redo } = await abortedAndRedone();
  const change = { ...entry, id: redo.id, revision: 1, minutes: 50 };
  const stored = await (await put(userId, change)).json();
  const before = await week(userId);

  const late = [
    await put(userId, { ...change, minutes: 45 }),
    await remove(userId, `?id=${redo.id}&revision=1`),
  ];
  for (const response of late) {
    expect(response.status).toBe(409);
    expect(await response.json()).toStrictEqual({
      error: "logged session changed",
      session: stored,
    });
  }
  expect(await week(userId)).toStrictEqual(before);
});

test("a deleted log leaves the rest of the week, and a late save does not bring it back", async () => {
  const userId = newUser();
  const planned = plan(userId);
  await savePlannedSession(database.db, planned);
  const first = { ...entry, id: newLoggedSessionId(), plannedSessionId: planned.id };
  const climb = { ...entry, id: newLoggedSessionId(), sport: "bouldering" };
  for (const log of [first, climb]) await post(userId, log);

  for (const { id } of [first, climb]) {
    const response = await remove(userId, `?id=${id}&revision=1`);
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
  }

  const empty = { planned: [listed(planned)], logged: [] };
  expect(await week(userId)).toStrictEqual(empty);
  for (const log of [first, climb]) {
    const late = await post(userId, log);
    expect(late.status).toBe(410);
    expect(await late.json()).toStrictEqual({ error: "logged session deleted" });
    expect(await week(userId)).toStrictEqual(empty);
  }
  // The plan is open for another log.
  expect((await post(userId, { ...first, id: newLoggedSessionId() })).status).toBe(201);
});

test("another user's log, and one that is gone, are not found", async () => {
  const userId = newUser();
  const theirs = await abortedAndRedone();
  const before = await week(theirs.userId);
  for (const id of [theirs.redo.id, newLoggedSessionId(), "log-1"]) {
    for (const response of [
      await put(userId, { ...entry, id, revision: 1 }),
      await remove(userId, `?id=${id}&revision=1`),
    ]) {
      expect(response.status).toBe(404);
      expect(await response.json()).toStrictEqual({ error: "logged session not found" });
    }
  }
  expect(await week(theirs.userId)).toStrictEqual(before);
});

test.each([
  { id: undefined },
  { revision: undefined },
  { revision: "1" },
  { revision: 0 },
  { effort: undefined },
  { effort: 11 },
  { minutes: 0 },
  { ratings: { legs: null } },
  { ratings: { legs: 11 } },
  { sessionType: " " },
  { plannedSessionId: newPlannedSessionId() },
  { replaces: newLoggedSessionId() },
  { tier: "key" },
])("a change takes the whole log and nothing else: %j", async (fields) => {
  const { userId, redo } = await abortedAndRedone();
  const before = await week(userId);
  const response = await put(userId, { ...entry, id: redo.id, revision: 1, ...fields });
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ error: "invalid logged session" });
  expect(await week(userId)).toStrictEqual(before);
});

test("a delete names one log and its revision, and needs a signed-in user", async () => {
  const { userId, redo } = await abortedAndRedone();
  const before = await week(userId);
  for (const query of ["", `?id=${redo.id}`, "?revision=1", `?id=${redo.id}&revision=0`]) {
    const response = await remove(userId, query);
    expect(response.status).toBe(400);
    expect(await response.json()).toStrictEqual({ error: "invalid delete" });
  }
  const deletion = new Request(`${endpoint}/logged?id=${redo.id}&revision=1`, { method: "DELETE" });
  const denied = await writeLoggedSession(deletion, database.db, async () => ({
    kind: "signed-out",
  }));
  expect(denied.status).toBe(401);
  expect(await week(userId)).toStrictEqual(before);
});

test("the id of another user's log is refused without a word about it", async () => {
  const [mine, theirs] = [newUser(), newUser()];
  const climb = { ...entry, id: newLoggedSessionId() };
  await post(theirs, { ...climb, sessionType: "Private session" });

  const response = await post(mine, climb);
  expect(response.status).toBe(500);
  expect(await response.json()).toStrictEqual({ error: "database call failed" });
  expect(await week(mine)).toStrictEqual({ planned: [], logged: [] });
});

test("an attempt at another user's plan is not found", async () => {
  const userId = newUser();
  const mine = await abortedAndRedone(userId);
  const theirs = await abortedAndRedone();
  const before = await week(theirs.userId);
  const response = await post(userId, {
    ...entry,
    id: newLoggedSessionId(),
    plannedSessionId: theirs.planned.id,
    replaces: mine.aborted.id,
  });
  expect(response.status).toBe(404);
  expect(await response.json()).toStrictEqual({ error: "planned session not found" });
  expect(await week(theirs.userId)).toStrictEqual(before);
});

test("a refused move says why and leaves the week unchanged", async () => {
  const userId = newUser();
  const mine = await abortedAndRedone(userId);
  const other = await abortedAndRedone(userId);
  const theirs = await abortedAndRedone();
  const unlogged = plan(userId);
  await savePlannedSession(database.db, unlogged);
  const before = await week(userId);
  const theirsBefore = await week(theirs.userId);

  const planId = mine.planned.id;
  const noPlan = { status: 404, error: "planned session not found" };
  const noLog = { status: 404, error: "logged session not found" };
  const elsewhere = { status: 409, error: "logged session linked to another planned session" };
  const notOnPlan = { status: 409, error: "another log on the planned session" };
  for (const { id, plannedSessionId, refusal } of [
    { id: mine.redo.id, plannedSessionId: newPlannedSessionId(), refusal: noPlan },
    { id: mine.redo.id, plannedSessionId: theirs.planned.id, refusal: noPlan },
    { id: newLoggedSessionId(), plannedSessionId: planId, refusal: noLog },
    { id: theirs.redo.id, plannedSessionId: planId, refusal: noLog },
    { id: other.aborted.id, plannedSessionId: planId, refusal: elsewhere },
    { id: mine.redo.id, plannedSessionId: unlogged.id, refusal: notOnPlan },
  ]) {
    const response = await patch(userId, { id, plannedSessionId, replaces: mine.aborted.id });
    expect(response.status).toBe(refusal.status);
    expect(await response.json()).toStrictEqual({ error: refusal.error });
    expect(await week(userId)).toStrictEqual(before);
    expect(await week(theirs.userId)).toStrictEqual(theirsBefore);
  }
});

test("a move leaves a log that took the place of the one it names, and answers with it", async () => {
  const { userId, planned, aborted, redo } = await abortedAndRedone();
  await remove(userId, `?id=${aborted.id}&revision=1`);
  const { id: _, revision: __, userId: ___, ...values } = aborted;
  const again = await (await post(userId, { ...values, minutes: 45 })).json();
  const before = await week(userId);

  const move = { id: redo.id, plannedSessionId: planned.id, replaces: aborted.id };
  const response = await patch(userId, move);

  expect(response.status).toBe(409);
  expect(await response.json()).toStrictEqual({
    error: "another log on the planned session",
    log: again,
  });
  expect(await week(userId)).toStrictEqual(before);
});

test.each([
  { id: undefined },
  { id: "" },
  { id: 7 },
  { plannedSessionId: undefined },
  { plannedSessionId: null },
  { replaces: undefined },
  { replaces: "" },
  { userId: "other-user" },
  { minutes: 45 },
])("a move takes the three ids and nothing else: %j", async (fields) => {
  const { userId, planned, aborted, redo } = await abortedAndRedone();
  const before = await week(userId);
  const move = { id: redo.id, plannedSessionId: planned.id, replaces: aborted.id };
  const response = await patch(userId, { ...move, ...fields });
  expect(response.status).toBe(400);
  expect(await response.json()).toStrictEqual({ error: "invalid link move" });
  expect(await week(userId)).toStrictEqual(before);
});

test.each([
  { method: "POST", refusal: "invalid logged session" },
  { method: "PATCH", refusal: "invalid link move" },
  { method: "PUT", refusal: "invalid logged session" },
] as const)("only signed-in users can $method JSON", async ({ method, refusal }) => {
  const userId = newUser();
  const before = await week(userId);
  const malformed = request("{", undefined, method);
  const denied = await writeLoggedSession(malformed, database.db, async () => ({
    kind: "signed-out",
  }));
  expect(denied.status).toBe(401);
  expect(await denied.json()).toStrictEqual({ error: "signed out" });
  expect(malformed.bodyUsed).toBe(false);
  expect(await week(userId)).toStrictEqual(before);

  const invalid = await writeLoggedSession(malformed, database.db, signedInAs(userId));
  expect(invalid.status).toBe(400);
  expect(await invalid.json()).toStrictEqual({ error: refusal });
  expect(await week(userId)).toStrictEqual(before);

  const plain = request(JSON.stringify(entry), "text/plain", method);
  const unsupported = await writeLoggedSession(plain, database.db, signedInAs(userId));
  expect(unsupported.status).toBe(415);
  expect(await unsupported.json()).toStrictEqual({ error: "expected JSON" });
  expect(await week(userId)).toStrictEqual(before);
});

const ids = attemptIds();

test.each([
  { method: "POST", body: entry },
  { method: "PATCH", body: ids },
  { method: "PUT", body: { ...entry, id: ids.id, revision: 1 } },
] as const)("a failed $method returns no session or database details", async ({ method, body }) => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  const closed = await openTestDatabase();
  await closed.close();
  const response = await writeLoggedSession(
    request(JSON.stringify(body), undefined, method),
    closed.db,
    signedInAs(newUser()),
  );
  expect(response.status).toBe(500);
  expect(await response.json()).toStrictEqual({ error: "database call failed" });
  const printed = logged.mock.calls.flat().join(" ");
  expect(printed).toContain(`${method} /api/sessions/logged`);
  for (const value of [entry.sessionType, ...Object.values(ids)]) {
    expect(printed).not.toContain(value);
  }
});
