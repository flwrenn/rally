import { applyHealthSnapshot, connectDatabase } from "@rally/db";
import { openTestDatabase, type TestDatabase } from "@rally/db/testing";
import { type HealthSample, isUserId, toHealthSnapshot, type UserId } from "@rally/engine";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import type { CurrentUser } from "../../../lib/current-user";
import { listTotals } from "./list";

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

function signedInAs(userId: UserId): () => Promise<CurrentUser> {
  return async () => ({ kind: "signed-in", userId });
}

async function signedOut(): Promise<CurrentUser> {
  return { kind: "signed-out" };
}

function get(query: string): Request {
  return new Request(`http://rally.test/api/daily-totals${query}`);
}

const getWeek = () => get("?from=2026-01-05&to=2026-01-11");

function sample(source: string, start: string, value: string, unit: string): HealthSample {
  return { start, end: start, source, value, unit, duration: "0", name: "invented" };
}

const yazio = (start: string, value: string, unit = "kcal") => sample("Yazio", start, value, unit);

// Each read comes after the last one and after every sample, so each is applied.
let clock = Date.parse("2026-01-20T00:00:00Z");

/** One bridge read of one type. It returned fewer samples than its limit, so it replaces the type. */
async function read(userId: UserId, type: string, samples: HealthSample[]): Promise<void> {
  clock += 1000;
  const readAt = new Date(clock).toISOString();
  const parsed = toHealthSnapshot({
    type,
    readAt,
    receivedAt: readAt,
    file: `${clock}.json`,
    limit: samples.length + 1,
    samples,
  });
  if (!parsed.ok) throw new Error("the test built a snapshot the bridge refuses");
  if ((await applyHealthSnapshot(database.db, userId, parsed.value)) !== "applied") {
    throw new Error("the test's read was skipped");
  }
}

async function totalsOf(userId: UserId, request = getWeek()): Promise<unknown> {
  const response = await listTotals(request, database.db, signedInAs(userId));
  expect(response.status).toBe(200);
  return response.json();
}

test("a total comes back on its diary day, written as JSON", async () => {
  const userId = newUser();
  // 00:30 at +01:00 is still the evening before in UTC, but counts on the phone's day.
  await read(userId, "Dietary Calories", [
    yazio("2026-01-06T00:30:00+01:00", "320.5"),
    yazio("2026-01-06T12:00:00+01:00", "700"),
  ]);

  const response = await listTotals(getWeek(), database.db, signedInAs(userId));

  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("application/json");
  expect(await response.json()).toStrictEqual({
    totals: [
      {
        type: "Dietary Calories",
        day: "2026-01-06",
        source: "Yazio",
        value: "1020.5",
        unit: "kcal",
        samples: 2,
      },
    ],
  });
});

test("every totalled type comes back, ordered by day and then type", async () => {
  const userId = newUser();
  await read(userId, "Protein", [
    yazio("2026-01-07T12:00:00+01:00", "30", "g"),
    yazio("2026-01-08T12:00:00+01:00", "0", "g"),
  ]);
  await read(userId, "Steps", [sample("Suunto", "2026-01-07T09:00:00+01:00", "4200", "count")]);

  expect(await totalsOf(userId)).toStrictEqual({
    totals: [
      { type: "Protein", day: "2026-01-07", source: "Yazio", value: "30", unit: "g", samples: 1 },
      {
        type: "Steps",
        day: "2026-01-07",
        source: "Suunto",
        value: "4200",
        unit: "count",
        samples: 1,
      },
      { type: "Protein", day: "2026-01-08", source: "Yazio", value: "0", unit: "g", samples: 1 },
    ],
  });
});

test("a range with no total comes back as an empty list", async () => {
  expect(await totalsOf(newUser())).toStrictEqual({ totals: [] });
});

test("the range includes its first and its last day, and no day outside it", async () => {
  const userId = newUser();
  await read(userId, "Dietary Calories", [
    yazio("2026-01-04T12:00:00+01:00", "100"),
    yazio("2026-01-05T12:00:00+01:00", "200"),
    yazio("2026-01-11T12:00:00+01:00", "300"),
    yazio("2026-01-12T12:00:00+01:00", "400"),
  ]);

  const body = await totalsOf(userId);

  expect(body).toStrictEqual({
    totals: [
      {
        type: "Dietary Calories",
        day: "2026-01-05",
        source: "Yazio",
        value: "200",
        unit: "kcal",
        samples: 1,
      },
      {
        type: "Dietary Calories",
        day: "2026-01-11",
        source: "Yazio",
        value: "300",
        unit: "kcal",
        samples: 1,
      },
    ],
  });
});

test("a late entry, an edit and a removal each show on the next read", async () => {
  const userId = newUser();
  const lunch = yazio("2026-01-06T12:00:00+01:00", "500");
  const dinner = yazio("2026-01-06T20:00:00+01:00", "250");
  const nextLunch = yazio("2026-01-07T12:00:00+01:00", "400");
  const total = (day: string, value: string, samples: number) => ({
    type: "Dietary Calories",
    day,
    source: "Yazio",
    value,
    unit: "kcal",
    samples,
  });

  await read(userId, "Dietary Calories", [lunch]);
  expect(await totalsOf(userId)).toStrictEqual({ totals: [total("2026-01-06", "500", 1)] });

  // Logged the next day, stamped on the day it was eaten.
  await read(userId, "Dietary Calories", [lunch, dinner, nextLunch]);
  expect(await totalsOf(userId)).toStrictEqual({
    totals: [total("2026-01-06", "750", 2), total("2026-01-07", "400", 1)],
  });

  await read(userId, "Dietary Calories", [lunch, { ...dinner, value: "275" }, nextLunch]);
  expect(await totalsOf(userId)).toStrictEqual({
    totals: [total("2026-01-06", "775", 2), total("2026-01-07", "400", 1)],
  });

  await read(userId, "Dietary Calories", [lunch, { ...dinner, value: "275" }]);
  expect(await totalsOf(userId)).toStrictEqual({ totals: [total("2026-01-06", "775", 2)] });
});

test("another user's totals never appear", async () => {
  const userId = newUser();
  const other = newUser();
  await read(userId, "Dietary Calories", [yazio("2026-01-06T12:00:00+01:00", "500")]);
  await read(other, "Dietary Calories", [yazio("2026-01-06T12:00:00+01:00", "900")]);

  expect(await totalsOf(userId)).toStrictEqual({
    totals: [
      {
        type: "Dietary Calories",
        day: "2026-01-06",
        source: "Yazio",
        value: "500",
        unit: "kcal",
        samples: 1,
      },
    ],
  });
});

test("a signed-out request is answered 401 with no total", async () => {
  const userId = newUser();
  await read(userId, "Dietary Calories", [yazio("2026-01-06T12:00:00+01:00", "500")]);

  const response = await listTotals(getWeek(), database.db, signedOut);

  expect(response.status).toBe(401);
  expect(await response.json()).toStrictEqual({ error: "signed out" });
});

test("a signed-out request is answered 401 before its dates are read", async () => {
  const response = await listTotals(get("?from=nonsense"), database.db, signedOut);

  expect(response.status).toBe(401);
});

const notADay = "must be a real day as YYYY-MM-DD";
const refused = (...fields: string[]) => fields.map((field) => ({ field, problem: notADay }));

test.each([
  { issues: refused("from", "to"), query: "" },
  { issues: refused("from"), query: "?to=2026-01-11" },
  { issues: refused("to"), query: "?from=2026-01-05" },
  { issues: refused("from"), query: "?from=2026-02-30&to=2026-03-01" },
  { issues: refused("to"), query: "?from=2026-01-05&to=2026-01-11T00:00" },
  { issues: [{ field: "from", problem: "is after to" }], query: "?from=2026-01-11&to=2026-01-05" },
])("the query $query is answered 400 with what was refused", async ({ query, issues }) => {
  const response = await listTotals(get(query), database.db, signedInAs(newUser()));

  expect(response.status).toBe(400);
  expect(await response.json()).toStrictEqual({ error: "invalid date range", issues });
});

test("a failed database call is answered 500 with a fixed body, and its message is logged", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  // Port 1 on this machine has no listener, so the connection is refused at once.
  const { db, close } = connectDatabase("postgres://rally:invented-password@127.0.0.1:1/rally");
  try {
    const response = await listTotals(getWeek(), db, signedInAs(newUser()));

    expect(response.status).toBe(500);
    expect(await response.json()).toStrictEqual({ error: "database call failed" });
    const printed = logged.mock.calls.flat().join(" ");
    expect(printed).toContain("a database call failed with ECONNREFUSED");
    expect(printed).not.toContain("invented-password");
  } finally {
    await close();
  }
});
