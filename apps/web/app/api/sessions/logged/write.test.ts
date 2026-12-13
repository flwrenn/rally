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

function request(body: string, mediaType = "application/json; charset=utf-8") {
  return new Request(`${endpoint}/logged`, {
    method: "POST",
    headers: { "content-type": mediaType },
    body,
  });
}

function post(userId: UserId, body: unknown) {
  return writeLoggedSession(request(JSON.stringify(body)), database.db, signedInAs(userId));
}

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
  expect(saved).toStrictEqual({ ...entry, effort: 0, ratings: {}, id: expect.any(String), userId });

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
  expect(next).toStrictEqual({ ...other, id: expect.any(String), userId });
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
    expect(saved).toStrictEqual({ ...linked, id: expect.any(String), userId });
    expect(saved.id).not.toEqual(planned.id);
    const before = await week(userId);
    expect(before).toStrictEqual({ planned: [planned], logged: [saved] });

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
  { userId: "other-user" },
  { id: newLoggedSessionId() },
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

test("only signed-in users can post JSON", async () => {
  const userId = newUser();
  const before = await week(userId);
  const malformed = request("{");
  const denied = await writeLoggedSession(malformed, database.db, async () => ({
    kind: "signed-out",
  }));
  expect(denied.status).toBe(401);
  expect(await denied.json()).toStrictEqual({ error: "signed out" });
  expect(malformed.bodyUsed).toBe(false);
  expect(await week(userId)).toStrictEqual(before);

  const invalid = await writeLoggedSession(malformed, database.db, signedInAs(userId));
  expect(invalid.status).toBe(400);
  expect(await invalid.json()).toStrictEqual({ error: "invalid logged session" });
  expect(await week(userId)).toStrictEqual(before);

  const plain = request(JSON.stringify(entry), "text/plain");
  const unsupported = await writeLoggedSession(plain, database.db, signedInAs(userId));
  expect(unsupported.status).toBe(415);
  expect(await unsupported.json()).toStrictEqual({ error: "expected JSON" });
  expect(await week(userId)).toStrictEqual(before);
});

test("a failed write returns no session or database details", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  const closed = await openTestDatabase();
  await closed.close();
  const response = await writeLoggedSession(
    request(JSON.stringify(entry)),
    closed.db,
    signedInAs(newUser()),
  );
  expect(response.status).toBe(500);
  expect(await response.json()).toStrictEqual({ error: "database call failed" });
  const printed = logged.mock.calls.flat().join(" ");
  expect(printed).toContain("POST /api/sessions/logged");
  expect(printed).not.toContain(entry.sessionType);
});
