import { newPlannedSessionId, savePlannedSession } from "@rally/db";
import { openTestDatabase, type TestDatabase } from "@rally/db/testing";
import { isUserId, toPlannedSession } from "@rally/engine";
import { afterAll, beforeAll, expect, test } from "vitest";
import { listSessions } from "../app/api/sessions/list";
import { writeLoggedSession } from "../app/api/sessions/logged/write";
import type { CurrentUser } from "./current-user";
import { moveLink, saveAttempt, saveLog } from "./log-entry";
import { weekResponse } from "./week-record";

let database: TestDatabase;
beforeAll(async () => {
  database = await openTestDatabase();
});
afterAll(async () => {
  await database.close();
});

const TUE = "2026-12-22";
const WED = "2026-12-23";

function card(fields: Record<string, string>) {
  const form = new FormData();
  const blank = { minutes: "", effort: "", date: "", breathing: "", legs: "", upperBody: "" };
  for (const [name, value] of Object.entries({ ...blank, ...fields })) form.set(name, value);
  return form;
}
const redo = (date = WED, more: Record<string, string> = {}) =>
  card({ date, minutes: "50", effort: "7", legs: "0", ...more });

/** Whether the request never arrives, only its answer is lost, or it arrives late, by `arrive`. */
type Loss = { step: "GET" | "POST" | "PATCH"; lost: "request" | "answer" | "until later" };

let users = 0;
/** A user whose Tuesday run was stopped after ten minutes, and the app's own route handlers. */
async function aborted() {
  const userId = `athlete-${++users}`;
  if (!isUserId(userId)) throw new Error("the test made a user id the record refuses");
  const currentUser = async (): Promise<CurrentUser> => ({ kind: "signed-in", userId });
  const losses: Loss[] = [];
  const late: (() => Promise<Response>)[] = [];
  const send: typeof fetch = async (url, init) => {
    const request = new Request(new URL(String(url), "http://rally.test"), init);
    const at = losses.findIndex(({ step }) => step === request.method);
    const lost = at === -1 ? undefined : losses.splice(at, 1)[0]?.lost;
    const handle = () =>
      (request.method === "GET" ? listSessions : writeLoggedSession)(
        request,
        database.db,
        currentUser,
      );
    if (lost === "until later") late.push(handle);
    if (lost === "request" || lost === "until later") throw new TypeError("fetch failed");
    const response = await handle();
    if (lost === "answer") throw new TypeError("fetch failed");
    return response;
  };
  const week = async () => {
    const response = await send("/api/sessions?from=2026-12-21&to=2027-01-03");
    return weekResponse.parse(await response.json());
  };

  const planned = toPlannedSession({
    id: newPlannedSessionId(),
    userId,
    date: TUE,
    sport: "other",
    sportName: "Orienteering",
    sessionType: "Hill repeats",
    minutes: 50,
    tier: "key",
    confirmation: { kind: "entered" },
  });
  if (!planned.ok) throw new Error("the test built a plan the record refuses");
  await savePlannedSession(database.db, planned.value);
  const [plan] = (await week()).planned;
  if (plan === undefined) throw new Error("the plan was not listed");
  const saved = await saveLog(plan, card({ date: TUE, minutes: "10", effort: "2" }), send);
  if (saved.kind !== "saved" || saved.log === undefined) throw new Error("the log was not saved");
  const first = saved.log;
  return {
    plan,
    first,
    send,
    week,
    lose: (...lost: Loss[]) => losses.push(...lost),
    arrive: () => Promise.all(late.splice(0).map((handle) => handle())),
    /** Every log, the first one and then the others, as minutes and whether it is on the plan. */
    logs: async () => {
      const { logged } = await week();
      const own = logged.filter(({ id }) => id === first.id);
      return [...own, ...logged.filter(({ id }) => id !== first.id)].map((log) => [
        log.minutes,
        log.plannedSessionId === plan.id ? "on the plan" : "unplanned",
      ]);
    },
  };
}

const UNTOUCHED = [[10, "on the plan"]];
const DONE = [
  [10, "unplanned"],
  [50, "on the plan"],
];
const UNCONFIRMED = {
  kind: "not-saved",
  text: "The connection failed. The log could not be confirmed.",
};

test("another attempt goes on the plan, and the first one stays as unplanned", async () => {
  const { plan, first, send, week, logs } = await aborted();
  const outcome = await saveAttempt(plan, first, redo(), send);
  expect(outcome).toMatchObject({ kind: "saved", log: { date: WED, minutes: 50, effort: 7 } });
  expect(await logs()).toEqual(DONE);
  expect((await week()).logged[1]).toMatchObject({
    sport: plan.sport,
    sportName: plan.sportName,
    sessionType: plan.sessionType,
    ratings: { legs: 0 },
  });
});

test.each([WED, "2026-12-28"])("a lost answer is settled by the plan, for %s", async (date) => {
  const { plan, first, send, logs, lose } = await aborted();
  lose({ step: "POST", lost: "answer" });
  const outcome = await saveAttempt(plan, first, redo(date), send);
  expect(outcome).toMatchObject({ kind: "saved", log: { date, minutes: 50 } });
  expect(await logs()).toEqual(DONE);
});

test.each([
  { loss: "request", left: UNTOUCHED },
  { loss: "answer", left: DONE },
  { loss: "until later", left: UNTOUCHED },
] as const)(
  "after a connection that is gone ($loss), the next try leaves one copy",
  async (row) => {
    const { plan, first, send, logs, lose, arrive } = await aborted();
    lose({ step: "POST", lost: row.loss }, { step: "GET", lost: "request" });
    expect(await saveAttempt(plan, first, redo(), send)).toEqual(UNCONFIRMED);
    expect(await logs()).toEqual(row.left);

    expect(await saveAttempt(plan, first, redo(), send)).toMatchObject({ kind: "saved" });
    await arrive();
    expect(await logs()).toEqual(DONE);
  },
);

test("a first request that arrives just before the next try is the one that counts", async () => {
  const { plan, first, send, logs, lose, arrive } = await aborted();
  lose({ step: "POST", lost: "until later" });
  expect(await saveAttempt(plan, first, redo(), send)).toEqual(UNCONFIRMED);
  await arrive();
  expect(await saveAttempt(plan, first, redo(), send)).toMatchObject({ kind: "saved" });
  expect(await logs()).toEqual(DONE);
});

test("a rating added before the next try is never dropped in silence", async () => {
  const { plan, first, send, logs, lose } = await aborted();
  lose({ step: "POST", lost: "answer" }, { step: "GET", lost: "request" });
  await saveAttempt(plan, first, redo(), send);

  const more = redo(WED, { breathing: "9" });
  const outcome = await saveAttempt(plan, first, more, send);
  expect(outcome).toMatchObject({
    kind: "not-saved",
    text: "Another log is on the plan now.",
    first: { minutes: 50, ratings: { legs: 0 } },
  });
  expect(await logs()).toEqual(DONE);
});

test("a plan that took another log meanwhile keeps it, and the entry is not called saved", async () => {
  const { plan, first, send, logs, lose } = await aborted();
  const elsewhere = await saveAttempt(plan, first, redo(WED, { minutes: "35" }), send);
  if (elsewhere.kind !== "saved") throw new Error(elsewhere.text);
  const taken = [
    [10, "unplanned"],
    [35, "on the plan"],
  ];

  expect(await saveAttempt(plan, first, redo(), send)).toEqual({
    kind: "not-saved",
    text: "Another log is on the plan now.",
    first: elsewhere.log,
  });
  lose({ step: "POST", lost: "request" });
  expect(await saveAttempt(plan, first, redo(), send)).toEqual({
    ...UNCONFIRMED,
    first: elsewhere.log,
  });
  expect(await logs()).toEqual(taken);

  expect(await saveAttempt(plan, elsewhere.log, redo(), send)).toMatchObject({ kind: "saved" });
  expect(await logs()).toHaveLength(3);
});

test("an attempt just like the first log is saved beside it", async () => {
  const { plan, first, send, logs, lose } = await aborted();
  const alike = card({ date: TUE, minutes: "10", effort: "2" });
  lose({ step: "POST", lost: "request" });
  expect(await saveAttempt(plan, first, alike, send)).toEqual(UNCONFIRMED);
  expect(await saveAttempt(plan, first, alike, send)).toMatchObject({ kind: "saved" });
  expect(await logs()).toEqual([
    [10, "unplanned"],
    [10, "on the plan"],
  ]);
});

test("a blank effort sends nothing", async () => {
  const { plan, first, send, logs } = await aborted();
  const form = card({ date: WED, minutes: "50" });
  expect(await saveAttempt(plan, first, form, send)).toEqual({
    kind: "not-saved",
    text: "Effort was blank.",
  });
  expect(await logs()).toEqual(UNTOUCHED);
});

test("the link moves back to the first log", async () => {
  const { plan, first, send, logs } = await aborted();
  await saveAttempt(plan, first, redo(), send);
  expect(await moveLink(plan, first, send)).toBeUndefined();
  expect(await logs()).toEqual([
    [10, "on the plan"],
    [50, "unplanned"],
  ]);
});

test("a refused move says that the log on the plan was not changed", async () => {
  const { plan, first, send, logs } = await aborted();
  const theirs = await aborted();
  const text = "The log on the plan was not changed.";
  expect(await moveLink(plan, theirs.first, send)).toBe(text);
  expect(await moveLink(theirs.plan, first, send)).toBe(text);
  expect(await logs()).toEqual(UNTOUCHED);
});

test("a failed server leaves the move unconfirmed", async () => {
  const { plan, first } = await aborted();
  const failed = async () => Response.json({ error: "database call failed" }, { status: 500 });
  expect(await moveLink(plan, first, failed)).toBe(
    "The server failed. The move could not be confirmed.",
  );
});
