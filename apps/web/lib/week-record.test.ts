import { applyHealthSnapshot, newPlannedSessionId, savePlannedSession } from "@rally/db";
import { openTestDatabase } from "@rally/db/testing";
import { isUserId, toHealthSnapshot, toPlannedSession } from "@rally/engine";
import { describe, expect, test } from "vitest";
import { listTotals } from "../app/api/daily-totals/list";
import { listSessions } from "../app/api/sessions/list";
import { writeLoggedSession } from "../app/api/sessions/logged/write";
import { compareWeek, readWeekRecord, totalsResponse, weekResponse } from "./week-record";

// Invented sessions in the shape GET /api/sessions returns.
const easyRun = {
  id: "5b1c7f0e-6a51-4d3c-9d6e-0f2b8a7e4c11",
  userId: "first-user",
  date: "2026-12-14",
  sport: "trail-running",
  sessionType: "Easy run",
  minutes: 40,
  tier: "supporting",
  confirmation: { kind: "entered" },
};
const secondEasyRun = { ...easyRun, id: "c3d9e2a4-1f7b-4e8a-b5c6-7d8e9f0a1b22" };
const strength = {
  ...easyRun,
  id: "a6fbfd17-028b-490e-818a-e15e1295df16",
  date: "2026-12-16",
  sport: "gym",
  sessionType: "Strength",
  minutes: 45,
  tier: "optional",
};
const log = {
  id: "0d9cdb41-bcf8-4423-846c-32127c86d596",
  userId: "first-user",
  date: "2026-12-14",
  sport: "trail-running",
  sessionType: "Easy run",
  minutes: 35,
  effort: 3,
  ratings: { breathing: 2, upperBody: 0 },
};

function week(body: unknown) {
  return compareWeek(weekResponse.parse(body));
}

test("an empty week has no entries", () => {
  expect(week({ planned: [], logged: [] }).size).toBe(0);
});

test("a log is paired with the plan it names, and the other plans are outstanding", () => {
  const linked = { ...log, plannedSessionId: easyRun.id };
  const days = week({ planned: [easyRun, strength], logged: [linked] });
  expect(days.get("2026-12-14")).toMatchObject([
    { kind: "plan", plan: { id: easyRun.id }, log: { id: linked.id } },
  ]);
  expect(days.get("2026-12-16")).toMatchObject([
    { kind: "plan", plan: { id: strength.id }, log: undefined },
  ]);
});

test("two plans with the same sport and type are told apart by id", () => {
  // The log names the second plan, so matching on sport and type, or on order, would fail.
  const linked = { ...log, plannedSessionId: secondEasyRun.id };
  const entries = week({ planned: [easyRun, secondEasyRun], logged: [linked] }).get("2026-12-14");
  expect(entries).toMatchObject([
    { kind: "plan", plan: { id: easyRun.id }, log: undefined },
    { kind: "plan", plan: { id: secondEasyRun.id }, log: { id: linked.id } },
  ]);
});

test("a week of unplanned sessions lists each on its own day", () => {
  const tuesday = { ...log, id: "7e2f4a90-3b1c-4d5e-8f6a-9b0c1d2e3f44", date: "2026-12-15" };
  const days = week({ planned: [], logged: [log, tuesday] });
  expect(days.get("2026-12-14")).toMatchObject([{ kind: "unplanned", log: { id: log.id } }]);
  expect(days.get("2026-12-15")).toMatchObject([{ kind: "unplanned", log: { id: tuesday.id } }]);
});

test("a log of a plan the week does not list stays on its own day and pairs with nothing", () => {
  const linked = { ...log, plannedSessionId: "9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b10" };
  const days = week({ planned: [easyRun], logged: [linked] });
  expect(days.get("2026-12-14")).toMatchObject([
    { kind: "plan", plan: { id: easyRun.id }, log: undefined },
    { kind: "plan-not-listed", log: { id: linked.id } },
  ]);
});

test("a log dated another day of the week sits on its plan's day", () => {
  const late = { ...log, date: "2026-12-15", plannedSessionId: easyRun.id };
  const days = week({ planned: [easyRun], logged: [late] });
  expect(days.get("2026-12-14")).toMatchObject([{ kind: "plan", log: { date: "2026-12-15" } }]);
  expect(days.has("2026-12-15")).toBe(false);
});

test("a log saved through the API pairs with its plan when the week is read back", async () => {
  const database = await openTestDatabase();
  try {
    const userId = "week-reader";
    if (!isUserId(userId)) throw new Error("the test made a user id the record refuses");
    const currentUser = async () => ({ kind: "signed-in", userId }) as const;
    const plans = [];
    for (const minutes of [40, 50]) {
      const plan = toPlannedSession({
        ...easyRun,
        id: newPlannedSessionId(),
        userId,
        minutes,
        confirmation: { kind: "entered" },
      });
      if (!plan.ok) throw new Error("the test built a plan the record refuses");
      await savePlannedSession(database.db, plan.value);
      plans.push(plan.value);
    }
    const [first, second] = plans;
    const saved = await writeLoggedSession(
      new Request("http://rally.test/api/sessions/logged", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          date: "2026-12-14",
          sport: "trail-running",
          sessionType: "Easy run",
          minutes: 48,
          effort: 4,
          plannedSessionId: second?.id,
        }),
      }),
      database.db,
      currentUser,
    );
    expect(saved.status).toBe(201);

    const response = await listSessions(
      new Request("http://rally.test/api/sessions?from=2026-12-14&to=2026-12-20"),
      database.db,
      currentUser,
    );
    // Plans saved in the same instant come back in id order, so find each by id.
    const entries = week(await response.json()).get("2026-12-14") ?? [];
    const outcome = (id: string | undefined) =>
      entries.find((entry) => entry.kind === "plan" && entry.plan.id === id);
    expect(entries).toHaveLength(2);
    expect(outcome(first?.id)).toMatchObject({ kind: "plan", log: undefined });
    expect(outcome(second?.id)).toMatchObject({ kind: "plan", log: { minutes: 48, effort: 4 } });
  } finally {
    await database.close();
  }
});

test("a total read back through the API keeps its value as the exact text stored", async () => {
  const database = await openTestDatabase();
  try {
    const userId = "totals-reader";
    if (!isUserId(userId)) throw new Error("the test made a user id the record refuses");
    const snapshot = toHealthSnapshot({
      type: "Protein",
      readAt: "2026-12-20T09:00:00Z",
      receivedAt: "2026-12-20T09:00:00Z",
      file: "invented.json",
      limit: 3,
      samples: ["0.1", "0.2"].map((value, index) => ({
        start: `2026-12-15T1${index}:00:00+01:00`,
        end: `2026-12-15T1${index}:00:00+01:00`,
        source: "Yazio",
        value,
        unit: "g",
        duration: "0",
        name: "invented",
      })),
    });
    if (!snapshot.ok) throw new Error("the test built a snapshot the bridge refuses");
    await applyHealthSnapshot(database.db, userId, snapshot.value);

    const response = await listTotals(
      new Request("http://rally.test/api/daily-totals?from=2026-12-14&to=2026-12-20"),
      database.db,
      async () => ({ kind: "signed-in", userId }),
    );

    expect(totalsResponse.parse(await response.json())).toStrictEqual({
      totals: [{ type: "Protein", day: "2026-12-15", value: "0.3", unit: "g" }],
    });
  } finally {
    await database.close();
  }
});

test.each(["", "1e3", "-5", "12,5"])("a total whose value is %j is refused", (value) => {
  const total = { type: "Protein", day: "2026-12-15", value, unit: "g" };
  expect(totalsResponse.safeParse({ totals: [total] }).success).toBe(false);
});

describe("reading the week", () => {
  const sessions = { planned: [easyRun], logged: [] };
  const total = { type: "Protein", day: "2026-12-14", value: "90", unit: "g" };

  function reader(bodies: Record<string, unknown>) {
    return async (path: string) => {
      const body = bodies[path];
      if (body instanceof Error) throw body;
      return body;
    };
  }

  test("returns the sessions with the totals", async () => {
    const week = await readWeekRecord(reader({ sessions, "daily-totals": { totals: [total] } }));
    expect(week.planned.map(({ id }) => id)).toStrictEqual([easyRun.id]);
    expect(week.totals).toStrictEqual([total]);
  });

  test.each([
    ["fails", new Error("totals unavailable")],
    ["returns a body that is not totals", { totals: [{ ...total, value: "1e3" }] }],
  ])("keeps the sessions when the totals read %s", async (_, body) => {
    const week = await readWeekRecord(reader({ sessions, "daily-totals": body }));
    expect(week.planned.map(({ id }) => id)).toStrictEqual([easyRun.id]);
    expect(week.totals).toBe("failed");
  });

  test("fails when the sessions read fails", async () => {
    const read = reader({
      sessions: new Error("sessions unavailable"),
      "daily-totals": { totals: [] },
    });
    await expect(readWeekRecord(read)).rejects.toThrow("sessions unavailable");
  });
});
