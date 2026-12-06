import {
  connectDatabase,
  listLoggedSessions,
  listPlannedSessions,
  newLoggedSessionId,
  newPlannedSessionId,
  saveLoggedSession,
  savePlannedSession,
} from "@rally/db";
import { openTestDatabase, type TestDatabase } from "@rally/db/testing";
import {
  type CalendarDate,
  isCalendarDate,
  isUserId,
  type LoggedSession,
  type LoggedSessionInput,
  type PlannedSession,
  type PlannedSessionInput,
  toLoggedSession,
  toPlannedSession,
  type UserId,
} from "@rally/engine";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import type { CurrentUser } from "../../../lib/current-user";
import { listSessions } from "./list";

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

// One database serves the whole file, so each test works as a user of its own.
let users = 0;

function newUser(): UserId {
  users += 1;
  const userId = `user-${users}`;
  if (!isUserId(userId)) throw new Error("the test made a user id the record refuses");
  return userId;
}

function day(text: string): CalendarDate {
  if (!isCalendarDate(text)) throw new Error("the test wrote a day the record refuses");
  return text;
}

function signedInAs(userId: UserId): () => Promise<CurrentUser> {
  return async () => ({ kind: "signed-in", userId });
}

async function signedOut(): Promise<CurrentUser> {
  return { kind: "signed-out" };
}

const week = { from: day("2026-01-05"), to: day("2026-01-11") };

function get(query: string): Request {
  return new Request(`http://rally.test/api/sessions${query}`);
}

const getWeek = () => get(`?from=${week.from}&to=${week.to}`);

async function savePlanned(
  input: { userId: string } & Partial<PlannedSessionInput>,
): Promise<PlannedSession> {
  const parsed = toPlannedSession({
    id: newPlannedSessionId(),
    date: "2026-01-05",
    sport: "trail-running",
    sessionType: "easy run",
    tier: "supporting",
    minutes: 45,
    confirmation: { kind: "entered" },
    ...input,
  });
  if (!parsed.ok) throw new Error("the test built a planned session the record refuses");
  await savePlannedSession(database.db, parsed.value);
  return parsed.value;
}

async function saveLogged(
  input: { userId: string } & Partial<LoggedSessionInput>,
): Promise<LoggedSession> {
  const parsed = toLoggedSession({
    id: newLoggedSessionId(),
    date: "2026-01-05",
    sport: "trail-running",
    sessionType: "easy run",
    minutes: 45,
    effort: 4,
    ...input,
  });
  if (!parsed.ok) throw new Error("the test built a logged session the record refuses");
  const result = await saveLoggedSession(database.db, parsed.value);
  if (result.kind !== "saved") throw new Error(`the test could not save: ${result.kind}`);
  return parsed.value;
}

test("the sessions of the range come back as the record lists them, written as JSON", async () => {
  const userId = newUser();
  const entered = await savePlanned({ userId, date: "2026-01-06", tier: "key", minutes: 90 });
  const confirmed = await savePlanned({
    userId,
    date: "2026-01-08",
    sport: "other",
    sportName: "padel",
    confirmation: { kind: "confirmed", confirmedAt: "2026-01-04T18:00:00.123Z" },
  });
  const carriedOut = await saveLogged({
    userId,
    date: "2026-01-06",
    sport: "bouldering",
    sessionType: "limit bouldering",
    effort: 8,
    ratings: { breathing: 2, legs: 0, upperBody: 7 },
    plannedSessionId: entered.id,
  });
  const unplanned = await saveLogged({ userId, date: "2026-01-09" });

  const response = await listSessions(getWeek(), database.db, signedInAs(userId));

  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("application/json");
  const body: unknown = await response.json();
  expect(body).toStrictEqual({ planned: [entered, confirmed], logged: [carriedOut, unplanned] });
  const listed = {
    planned: await listPlannedSessions(database.db, userId, week),
    logged: await listLoggedSessions(database.db, userId, week),
  };
  expect(body).toStrictEqual(JSON.parse(JSON.stringify(listed)));
});

test("a range with no session comes back as two empty lists", async () => {
  const response = await listSessions(getWeek(), database.db, signedInAs(newUser()));

  expect(response.status).toBe(200);
  expect(await response.json()).toStrictEqual({ planned: [], logged: [] });
});

test("the range includes its first and its last day, and no day outside it", async () => {
  const userId = newUser();
  await savePlanned({ userId, date: "2026-01-04" });
  await saveLogged({ userId, date: "2026-01-04" });
  const firstPlanned = await savePlanned({ userId, date: "2026-01-05" });
  const firstLogged = await saveLogged({ userId, date: "2026-01-05" });
  const lastPlanned = await savePlanned({ userId, date: "2026-01-11" });
  const lastLogged = await saveLogged({ userId, date: "2026-01-11" });
  await savePlanned({ userId, date: "2026-01-12" });
  await saveLogged({ userId, date: "2026-01-12" });

  const response = await listSessions(getWeek(), database.db, signedInAs(userId));

  expect(await response.json()).toStrictEqual({
    planned: [firstPlanned, lastPlanned],
    logged: [firstLogged, lastLogged],
  });
});

test("a range of one day is answered", async () => {
  const userId = newUser();
  const planned = await savePlanned({ userId, date: "2026-01-07" });
  await savePlanned({ userId, date: "2026-01-08" });

  const response = await listSessions(
    get("?from=2026-01-07&to=2026-01-07"),
    database.db,
    signedInAs(userId),
  );

  expect(response.status).toBe(200);
  expect(await response.json()).toStrictEqual({ planned: [planned], logged: [] });
});

test("another user's sessions never appear", async () => {
  const userId = newUser();
  const other = newUser();
  const minePlanned = await savePlanned({ userId });
  const mineLogged = await saveLogged({ userId });
  await savePlanned({ userId: other });
  await saveLogged({ userId: other });

  const response = await listSessions(getWeek(), database.db, signedInAs(userId));

  const text = await response.text();
  expect(JSON.parse(text)).toStrictEqual({ planned: [minePlanned], logged: [mineLogged] });
  expect(text).not.toContain(other);
});

test("an unconfirmed planned session never appears", async () => {
  const userId = newUser();
  const entered = await savePlanned({ userId });
  // No function of the database package writes an unconfirmed session yet.
  const unconfirmedId = newPlannedSessionId();
  await database.execute(
    `insert into planned_sessions
       (id, user_id, date, sport, session_type, tier, minutes, confirmation)
     values
       ('${unconfirmedId}', '${userId}', '2026-01-06', 'gym', 'extracted', 'key', 60, 'unconfirmed')`,
  );

  const response = await listSessions(getWeek(), database.db, signedInAs(userId));

  const text = await response.text();
  expect(JSON.parse(text)).toStrictEqual({ planned: [entered], logged: [] });
  expect(text).not.toContain(unconfirmedId);
});

test("a signed-out request is answered 401 with no session", async () => {
  const userId = newUser();
  await savePlanned({ userId });
  await saveLogged({ userId });

  const response = await listSessions(getWeek(), database.db, signedOut);

  expect(response.status).toBe(401);
  expect(await response.json()).toStrictEqual({ error: "signed out" });
});

test("a signed-out request is answered 401 before its dates are read", async () => {
  const response = await listSessions(get("?from=nonsense"), database.db, signedOut);

  expect(response.status).toBe(401);
});

const notADay = "must be a real day as YYYY-MM-DD";

test.each([
  {
    query: "",
    issues: [
      { field: "from", problem: notADay },
      { field: "to", problem: notADay },
    ],
  },
  { query: "?to=2026-01-11", issues: [{ field: "from", problem: notADay }] },
  { query: "?from=2026-01-05", issues: [{ field: "to", problem: notADay }] },
  { query: "?from=&to=2026-01-11", issues: [{ field: "from", problem: notADay }] },
  { query: "?from=2026-02-30&to=2026-03-01", issues: [{ field: "from", problem: notADay }] },
  { query: "?from=2026-01-05&to=2026-1-11", issues: [{ field: "to", problem: notADay }] },
  { query: "?from=2026-01-05&to=2026-01-11T00:00", issues: [{ field: "to", problem: notADay }] },
  {
    query: "?from=05.01.2026&to=11.01.2026",
    issues: [
      { field: "from", problem: notADay },
      { field: "to", problem: notADay },
    ],
  },
  { query: "?from=2026-01-11&to=2026-01-05", issues: [{ field: "from", problem: "is after to" }] },
])("the query $query is answered 400 with what was refused", async ({ query, issues }) => {
  const userId = newUser();
  await savePlanned({ userId });

  const response = await listSessions(get(query), database.db, signedInAs(userId));

  expect(response.status).toBe(400);
  expect(await response.json()).toStrictEqual({ error: "invalid date range", issues });
});

test("a failed database call is answered 500 with a fixed body, and its message is logged", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  // Port 1 on this machine has no listener, so the connection is refused at once.
  const { db, close } = connectDatabase("postgres://rally:invented-password@127.0.0.1:1/rally");
  try {
    const response = await listSessions(getWeek(), db, signedInAs(newUser()));

    expect(response.status).toBe(500);
    expect(await response.json()).toStrictEqual({ error: "database call failed" });
    const printed = logged.mock.calls.flat().join(" ");
    expect(printed).toContain("a database call failed with ECONNREFUSED");
    expect(printed).not.toContain("invented-password");
  } finally {
    await close();
  }
});
