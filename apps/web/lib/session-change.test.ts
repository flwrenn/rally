import {
  newLoggedSessionId,
  newPlannedSessionId,
  saveLoggedSession,
  savePlannedSession,
} from "@rally/db";
import { openTestDatabase, type TestDatabase } from "@rally/db/testing";
import { isUserId, toLoggedSession, toPlannedSession } from "@rally/engine";
import { afterAll, beforeAll, expect, test } from "vitest";
import { listSessions } from "../app/api/sessions/list";
import { writeLoggedSession } from "../app/api/sessions/logged/write";
import { writeSession } from "../app/api/sessions/write";
import type { CurrentUser } from "./current-user";
import { filledLog, filledPlan } from "./editing";
import { saveLog } from "./log-entry";
import { changeLog, changePlan, deleteLog, deletePlan, holdsPlan } from "./session-change";
import { weekResponse } from "./week-record";

let database: TestDatabase;
beforeAll(async () => {
  database = await openTestDatabase();
});
afterAll(async () => {
  await database.close();
});

const MON = "2026-12-21";
const run = { date: MON, sport: "other", sportName: "Hiking", sessionType: "Esy walk" };

/** Whether the request never arrives, its answer is lost or cut, or it arrives late, by `arrive`. */
type Loss = "request" | "answer" | "body" | "until later";

let users = 0;
/** A user with a planned session and its log, and the app's own route handlers. */
async function athlete() {
  const userId = `editor-${++users}`;
  if (!isUserId(userId)) throw new Error("the test made a user id the record refuses");
  const planned = toPlannedSession({
    ...run,
    id: newPlannedSessionId(),
    userId,
    minutes: 40,
    tier: "key",
    confirmation: { kind: "entered" },
  });
  if (!planned.ok) throw new Error("the test built a plan the record refuses");
  await savePlannedSession(database.db, planned.value);
  const logged = toLoggedSession({
    ...run,
    id: newLoggedSessionId(),
    userId,
    minutes: 35,
    effort: 8,
    ratings: { breathing: 2 },
    plannedSessionId: planned.value.id,
  });
  if (!logged.ok) throw new Error("the test built a log the record refuses");
  await saveLoggedSession(database.db, logged.value);

  const currentUser = async (): Promise<CurrentUser> => ({ kind: "signed-in", userId });
  const losses: Loss[] = [];
  const late: (() => Promise<Response>)[] = [];
  const send: typeof fetch = async (url, init) => {
    const request = new Request(new URL(String(url), "http://rally.test"), init);
    const { pathname } = new URL(request.url);
    const route =
      request.method === "GET"
        ? listSessions
        : pathname === "/api/sessions/logged"
          ? writeLoggedSession
          : writeSession;
    const handle = () => route(request, database.db, currentUser);
    const lost = losses.shift();
    if (lost === "until later") late.push(handle);
    if (lost === "request" || lost === "until later") throw new TypeError("fetch failed");
    const response = await handle();
    if (lost === "answer") throw new TypeError("fetch failed");
    if (lost === "body") return new Response("{", { status: response.status });
    return response;
  };
  const week = async () => {
    const response = await send("/api/sessions?from=2026-12-21&to=2027-01-03");
    return weekResponse.parse(await response.json());
  };
  const { planned: plans, logged: logs } = await week();
  const [plan, log] = [plans[0], logs[0]];
  if (plan === undefined || log === undefined) throw new Error("the week was not listed");
  return {
    plan,
    log,
    send,
    week,
    lose: (lost: Loss) => losses.push(lost),
    arrive: () => Promise.all(late.splice(0).map((handle) => handle())),
  };
}

const LOST = "The connection failed. The change could not be confirmed.";

test("a planned session holds its form until one of the entries changes", async () => {
  const { plan } = await athlete();
  const form = (entries: Record<string, string> = {}) => {
    const data = new FormData();
    const typed = { ...run, sessionType: " Esy  walk ", minutes: "40", tier: "key", ...entries };
    for (const [name, value] of Object.entries(typed)) data.set(name, value);
    return data;
  };
  expect(holdsPlan(plan, form())).toBe(true);
  for (const change of [
    { date: "2026-12-22" },
    { sport: "gym" },
    { sportName: "Padel" },
    { sessionType: "Easy walk" },
    { minutes: "45" },
    { tier: "optional" },
  ]) {
    expect(holdsPlan(plan, form(change)), JSON.stringify(change)).toBe(false);
  }
});

test("a log takes the entries of its form, and a blank rating is cleared", async () => {
  const { log, send, week } = await athlete();
  const draft = { ...filledLog(log), date: "2026-12-29", effort: "0", breathing: "", legs: "0" };
  const result = await changeLog(
    log,
    { ...draft, sport: "gym", sessionType: " Core  work " },
    send,
  );
  const changed = {
    ...log,
    date: "2026-12-29",
    effort: 0,
    ratings: { legs: 0 },
    sport: "gym",
    sessionType: "Core work",
    revision: 2,
  };
  const { sportName: _, ...stored } = changed;
  expect(result).toStrictEqual({ kind: "changed", session: stored });
  expect((await week()).logged).toStrictEqual([stored]);
});

test("a planned session takes the entries of its form, and its log takes the new name", async () => {
  const { plan, log, send, week } = await athlete();
  const draft = { ...filledPlan(plan), sessionType: "Easy walk", minutes: "45", tier: "optional" };
  const result = await changePlan(plan, draft, send);
  const session = { ...plan, sessionType: "Easy walk", minutes: 45, tier: "optional", revision: 2 };
  const renamed = { ...log, sessionType: "Easy walk", revision: 2 };
  expect(result).toStrictEqual({ kind: "changed", session, log: renamed });
  expect(await week()).toStrictEqual({ planned: [session], logged: [renamed] });
});

test.each(["request", "answer", "body", "until later"] as const)(
  "after a lost connection (%s), the next try makes the change once",
  async (loss) => {
    const { plan, log, send, week, lose, arrive } = await athlete();
    const faster = { ...filledLog(log), effort: "3" };
    lose(loss);
    expect(await changeLog(log, faster, send)).toMatchObject({ kind: "unconfirmed" });
    expect(await changeLog(log, faster, send)).toMatchObject({
      kind: "changed",
      session: { effort: 3, revision: 2 },
    });
    // Another change follows, and the first request can still be on its way.
    const [now] = (await week()).logged;
    if (now === undefined) throw new Error("the log was not listed");
    await changeLog(now, { ...faster, effort: "4" }, send);
    await arrive();
    expect((await week()).logged).toMatchObject([{ effort: 4, revision: 3 }]);

    lose(loss);
    const shorter = { ...filledPlan(plan), minutes: "20" };
    expect(await changePlan(plan, shorter, send)).toMatchObject({ kind: "unconfirmed" });
    await changePlan(plan, shorter, send);
    await arrive();
    expect((await week()).planned).toMatchObject([{ minutes: 20, revision: 2 }]);
  },
);

test("a change that another one overtook changes nothing, and answers what is stored", async () => {
  const { plan, log, send, week } = await athlete();
  await changeLog(log, { ...filledLog(log), effort: "3" }, send);
  await changePlan(plan, { ...filledPlan(plan), minutes: "50" }, send);
  const now = await week();

  expect(await changeLog(log, { ...filledLog(log), minutes: "5" }, send)).toStrictEqual({
    kind: "overtaken",
    session: now.logged[0],
  });
  expect(await deleteLog(log, send)).toStrictEqual({ kind: "overtaken", session: now.logged[0] });
  expect(await changePlan(plan, { ...filledPlan(plan), tier: "key", minutes: "5" }, send)).toEqual({
    kind: "overtaken",
    session: now.planned[0],
  });
  expect(await deletePlan(plan, send)).toStrictEqual({
    kind: "overtaken",
    session: now.planned[0],
  });
  expect(await week()).toStrictEqual(now);
});

test("a deleted log stays deleted when its first save arrives late", async () => {
  const { plan, log, send, week, lose, arrive } = await athlete();
  await deleteLog(log, send);
  const id = newLoggedSessionId();
  const card = new FormData();
  for (const [name, value] of Object.entries({ date: MON, minutes: "35", effort: "3" })) {
    card.set(name, value);
  }
  lose("until later");
  expect(await saveLog(plan, id, card, send)).toMatchObject({ kind: "not-saved" });
  const saved = await saveLog(plan, id, card, send);
  if (saved.kind !== "saved" || saved.log === undefined) throw new Error("the log was not saved");

  expect(await deleteLog(saved.log, send)).toStrictEqual({ kind: "deleted" });
  await arrive();
  expect(await week()).toStrictEqual({ planned: [plan], logged: [] });
  expect(await saveLog(plan, id, card, send)).toStrictEqual({
    kind: "not-saved",
    text: "This log was deleted.",
    deleted: true,
  });
});

test("a deleted planned session leaves its log, and names it", async () => {
  const { plan, log, send, week } = await athlete();
  const { plannedSessionId: _, ...unlinked } = log;
  const unplanned = { ...unlinked, revision: 2 };
  expect(await deletePlan(plan, send)).toStrictEqual({ kind: "deleted", log: unplanned });
  expect(await week()).toStrictEqual({ planned: [], logged: [unplanned] });
});

test("a delete whose answer was lost can be sent again, and finds nothing", async () => {
  const { plan, log, send, week, lose } = await athlete();
  const text = "The connection failed. The delete could not be confirmed.";
  for (const remove of [() => deleteLog(log, send), () => deletePlan(plan, send)]) {
    lose("answer");
    expect(await remove()).toStrictEqual({ kind: "unconfirmed", text });
    expect(await remove()).toStrictEqual({ kind: "gone" });
  }
  expect(await week()).toStrictEqual({ planned: [], logged: [] });
});

test("another user's sessions are gone for this one", async () => {
  const { send } = await athlete();
  const theirs = await athlete();
  const gone = { kind: "gone" };
  expect(await changeLog(theirs.log, filledLog(theirs.log), send)).toStrictEqual(gone);
  expect(await changePlan(theirs.plan, filledPlan(theirs.plan), send)).toStrictEqual(gone);
  expect(await deleteLog(theirs.log, send)).toStrictEqual(gone);
  expect(await deletePlan(theirs.plan, send)).toStrictEqual(gone);
  expect(await theirs.week()).toStrictEqual({ planned: [theirs.plan], logged: [theirs.log] });
});

test.each([
  [{ minutes: "" }, "The duration was blank."],
  [{ minutes: "0" }, "The duration was outside the range for whole minutes."],
  [{ date: "" }, "The date was blank."],
  [{ sessionType: " " }, "The session type was blank."],
  [{ sportName: "" }, "The sport name was blank."],
  [{ sportName: "Gym" }, "The sport name was blank, invalid, or already listed."],
])("both halves say what was refused, and keep what is stored: %j", async (fields, text) => {
  const { plan, log, send, week } = await athlete();
  const refused = { kind: "refused", text };
  expect(await changeLog(log, { ...filledLog(log), ...fields }, send)).toStrictEqual(refused);
  expect(await changePlan(plan, { ...filledPlan(plan), ...fields }, send)).toStrictEqual(refused);
  expect(await week()).toStrictEqual({ planned: [plan], logged: [log] });
});

test("a failed server leaves a change unconfirmed", async () => {
  const { log, send, lose } = await athlete();
  const failed = async () => Response.json({ error: "database call failed" }, { status: 500 });
  expect(await changeLog(log, filledLog(log), failed)).toStrictEqual({
    kind: "unconfirmed",
    text: "The server failed. The change could not be confirmed.",
  });
  lose("request");
  expect(await changeLog(log, filledLog(log), send)).toStrictEqual({
    kind: "unconfirmed",
    text: LOST,
  });
});
