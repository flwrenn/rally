import { connectDatabase, newPlannedSessionId } from "@rally/db";
import { openTestDatabase, type TestDatabase } from "@rally/db/testing";
import { afterAll, beforeAll, expect, test } from "vitest";
import { currentUser } from "../../../lib/current-user";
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

function request(method: "POST" | "PATCH", body: unknown) {
  return new Request(endpoint, {
    method,
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify(body),
  });
}

function write(method: "POST" | "PATCH", body: unknown) {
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

test("the saved plan includes Other, and only the selected session changes tier", async () => {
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
  expect((await write("PATCH", { id: session.id, tier: "supporting" })).status).toBe(204);
  expect(await list()).toStrictEqual({
    planned: [{ ...session, tier: "supporting" }, second, other],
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
  { id: newPlannedSessionId() },
  { confirmation: { kind: "entered" } },
])("invalid or server-owned fields are rejected: %j", async (fields) => {
  const before = await list();
  expect((await write("POST", { ...entry, ...fields })).status).toBe(400);
  expect(await list()).toStrictEqual(before);
});

test("a tier correction requires just an id and a valid tier", async () => {
  const id = newPlannedSessionId();
  expect((await write("PATCH", { id, tier: "high" })).status).toBe(400);
  expect((await write("PATCH", { id, tier: "optional", minutes: 30 })).status).toBe(400);
  expect((await write("PATCH", { id, tier: "optional" })).status).toBe(404);
  expect((await write("PATCH", { id: "unknown", tier: "key" })).status).toBe(404);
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

test.each(["POST", "PATCH"])("%s checks the user and JSON before writing", async (method) => {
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
