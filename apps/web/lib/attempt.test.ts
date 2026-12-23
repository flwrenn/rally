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
const redo = () => card({ date: WED, minutes: "50", effort: "7", legs: "0" });

type Step = "GET" | "POST" | "PATCH";
/** Whether a request reaches the server, or only its answer is lost on the way back. */
type Loss = { step: Step; lost: "request" | "answer" };

let users = 0;
/** A user whose Tuesday run was stopped after ten minutes, and the app's own route handlers. */
async function aborted() {
  const userId = `athlete-${++users}`;
  if (!isUserId(userId)) throw new Error("the test made a user id the record refuses");
  const currentUser = async (): Promise<CurrentUser> => ({ kind: "signed-in", userId });
  const losses: Loss[] = [];
  const send: typeof fetch = async (url, init) => {
    const request = new Request(new URL(String(url), "http://rally.test"), init);
    const at = losses.findIndex(({ step }) => step === request.method);
    const [loss] = at === -1 ? [] : losses.splice(at, 1);
    if (loss?.lost === "request") throw new TypeError("fetch failed");
    const handle = request.method === "GET" ? listSessions : writeLoggedSession;
    const response = await handle(request, database.db, currentUser);
    if (loss?.lost === "answer") throw new TypeError("fetch failed");
    return response;
  };
  const week = async () => {
    const response = await send("/api/sessions?from=2026-12-21&to=2026-12-27");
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
  /** The logs of the week as minutes, and whether each is on the plan. */
  const logs = async () =>
    (await week()).logged.map(({ minutes, plannedSessionId }) => [
      minutes,
      plannedSessionId === plan.id ? "on the plan" : "unplanned",
    ]);
  return { plan, first: saved.log, send, week, logs, lose: (loss: Loss) => losses.push(loss) };
}

const DONE = [
  [10, "unplanned"],
  [50, "on the plan"],
];
const UNTOUCHED = [[10, "on the plan"]];
const HALFWAY = [
  [10, "on the plan"],
  [50, "unplanned"],
];

test("another attempt goes on the plan, and the first one stays as unplanned", async () => {
  const { plan, first, send, week, logs } = await aborted();
  const outcome = await saveAttempt({ plan, first, form: redo(), retry: false }, send);
  expect(outcome).toMatchObject({ kind: "saved", log: { date: WED, minutes: 50, effort: 7 } });
  expect(await logs()).toEqual(DONE);
  expect((await week()).logged[1]).toMatchObject({
    sport: plan.sport,
    sportName: plan.sportName,
    sessionType: plan.sessionType,
    ratings: { legs: 0 },
  });
});

const connection = "The connection failed.";
test.each([
  {
    loss: { step: "POST", lost: "request" },
    left: UNTOUCHED,
    text: `${connection} The log could not be confirmed.`,
  },
  {
    loss: { step: "POST", lost: "answer" },
    left: HALFWAY,
    text: `${connection} The log could not be confirmed.`,
  },
  {
    loss: { step: "PATCH", lost: "request" },
    left: HALFWAY,
    text: `The session was logged as unplanned. ${connection} The move could not be confirmed.`,
  },
  {
    loss: { step: "PATCH", lost: "answer" },
    left: DONE,
    text: `The session was logged as unplanned. ${connection} The move could not be confirmed.`,
  },
] as const)(
  "after a lost $loss.step $loss.lost, a second try ends with one copy of the attempt",
  async ({ loss, left, text }) => {
    const { plan, first, send, logs, lose } = await aborted();
    lose(loss);
    const outcome = await saveAttempt({ plan, first, form: redo(), retry: false }, send);
    expect(outcome).toEqual({ kind: "not-saved", text });
    expect(await logs()).toEqual(left);

    const second = await saveAttempt({ plan, first, form: redo(), retry: true }, send);
    expect(second).toMatchObject({ kind: "saved", log: { minutes: 50 } });
    expect(await logs()).toEqual(DONE);
  },
);

test("a second try that cannot look for the first one saves nothing", async () => {
  const { plan, first, send, logs, lose } = await aborted();
  lose({ step: "GET", lost: "request" });
  const outcome = await saveAttempt({ plan, first, form: redo(), retry: true }, send);
  expect(outcome).toMatchObject({ kind: "not-saved" });
  expect(await logs()).toEqual(UNTOUCHED);
});

test("a second try does not take the first log for the attempt when the two are alike", async () => {
  const { plan, first, send, logs } = await aborted();
  const alike = card({ date: TUE, minutes: "10", effort: "2" });
  await saveAttempt({ plan, first, form: alike, retry: true }, send);
  expect(await logs()).toEqual([
    [10, "unplanned"],
    [10, "on the plan"],
  ]);
});

test("a blank effort sends nothing", async () => {
  const { plan, first, send, logs } = await aborted();
  const form = card({ date: WED, minutes: "50" });
  expect(await saveAttempt({ plan, first, form, retry: false }, send)).toEqual({
    kind: "not-saved",
    text: "Effort was blank.",
  });
  expect(await logs()).toEqual(UNTOUCHED);
});

test("the link moves back to the first log", async () => {
  const { plan, first, send, logs } = await aborted();
  await saveAttempt({ plan, first, form: redo(), retry: false }, send);
  expect(await moveLink(plan, first, send)).toBeUndefined();
  expect(await logs()).toEqual(HALFWAY);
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
