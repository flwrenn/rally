import { openTestDatabase, type TestDatabase } from "@rally/db/testing";
import { isUserId } from "@rally/engine";
import { afterAll, beforeAll, expect, test } from "vitest";
import { listSessions } from "../app/api/sessions/list";
import { readLoggedSession } from "../app/api/sessions/logged/read";
import { writeLoggedSession } from "../app/api/sessions/logged/write";
import type { CurrentUser } from "./current-user";
import { emptySession } from "./ground";
import { findLog, holdsSession, newSessionId, saveUnplanned } from "./log-entry";
import { compareWeek, weekResponse } from "./week-record";

let database: TestDatabase;
beforeAll(async () => {
  database = await openTestDatabase();
});
afterAll(async () => {
  await database.close();
});

const TUE = "2026-12-22";
const climb = {
  sport: "bouldering",
  sessionType: "Limit bouldering",
  date: TUE,
  minutes: "55",
  effort: "8",
  breathing: "",
  legs: "",
  upperBody: "",
};

function form(fields: Record<string, string> = {}) {
  const data = new FormData();
  for (const [name, value] of Object.entries({ ...climb, ...fields })) data.set(name, value);
  return data;
}

/** Whether the request never arrives, its answer is lost or cut, or it arrives late, by `arrive`. */
type Loss = "request" | "answer" | "body" | "until later";

let users = 0;
/** A user with an empty week, and the app's own route handlers. */
function athlete() {
  const userId = `climber-${++users}`;
  if (!isUserId(userId)) throw new Error("the test made a user id the record refuses");
  const currentUser = async (): Promise<CurrentUser> => ({ kind: "signed-in", userId });
  const losses: Loss[] = [];
  const late: (() => Promise<Response>)[] = [];
  let sent = 0;
  const send: typeof fetch = async (url, init) => {
    sent += 1;
    const request = new Request(new URL(String(url), "http://rally.test"), init);
    const lost = losses.shift();
    const handle = () =>
      (request.method === "GET" ? readLoggedSession : writeLoggedSession)(
        request,
        database.db,
        currentUser,
      );
    if (lost === "until later") late.push(handle);
    if (lost === "request" || lost === "until later") throw new TypeError("fetch failed");
    const response = await handle();
    if (lost === "answer") throw new TypeError("fetch failed");
    if (lost === "body") return new Response("{", { status: response.status });
    return response;
  };
  return {
    id: newSessionId(),
    send,
    sent: () => sent,
    lose: (lost: Loss) => losses.push(lost),
    arrive: () => Promise.all(late.splice(0).map((handle) => handle())),
    logged: async () => {
      const url = new URL("http://rally.test/api/sessions?from=2026-12-21&to=2026-12-27");
      const response = await listSessions(new Request(url), database.db, currentUser);
      return weekResponse.parse(await response.json()).logged;
    },
  };
}

const UNCONFIRMED = {
  kind: "not-saved",
  text: "The connection failed. The log could not be confirmed.",
  refused: false,
};

test("a session with no plan is read back on its day as unplanned", async () => {
  const { id, send, logged } = athlete();
  const outcome = await saveUnplanned(id, form({ upperBody: "0" }), send);
  expect(outcome).toMatchObject({ kind: "saved", log: { id } });

  const days = compareWeek({ planned: [], logged: await logged() });
  expect([...days.keys()]).toEqual([TUE]);
  expect(days.get(TUE)).toMatchObject([
    {
      kind: "unplanned",
      log: {
        id,
        sport: "bouldering",
        sessionType: "Limit bouldering",
        minutes: 55,
        effort: 8,
        ratings: { upperBody: 0 },
      },
    },
  ]);
});

test("another sport is logged under its own name", async () => {
  const { id, send, logged } = athlete();
  await saveUnplanned(id, form({ sport: "other", sportName: " Padel " }), send);
  expect(await logged()).toMatchObject([{ sport: "other", sportName: "Padel" }]);
});

test.each(["request", "answer", "until later"] as const)(
  "after a lost try (%s), a second one leaves one log",
  async (lost) => {
    const { id, send, logged, lose, arrive } = athlete();
    lose(lost);
    expect(await saveUnplanned(id, form(), send)).toEqual(UNCONFIRMED);
    expect(await logged()).toHaveLength(lost === "answer" ? 1 : 0);

    expect(await saveUnplanned(id, form(), send)).toMatchObject({ kind: "saved", log: { id } });
    // The first request can also arrive after the second one was answered.
    await arrive();
    expect((await logged()).map((log) => log.id)).toEqual([id]);
  },
);

test("two like sessions from two forms are both logged", async () => {
  const { send, logged } = athlete();
  for (const { id } of [emptySession(TUE, TUE), emptySession(TUE, TUE)]) {
    await saveUnplanned(id, form(), send);
  }
  expect(await logged()).toHaveLength(2);
});

test("a second try answers with the log that the first one saved, and its day", async () => {
  const { id, send, logged, lose } = athlete();
  lose("answer");
  await saveUnplanned(id, form(), send);
  const changed = form({ date: "2026-12-23", minutes: "60" });
  const outcome = await saveUnplanned(id, changed, send);
  expect(outcome).toMatchObject({ kind: "saved", log: { date: TUE, minutes: 55 } });
  expect(await logged()).toMatchObject([{ date: TUE, minutes: 55 }]);
});

test("an answer that cannot be read settles nothing", async () => {
  const { id, send, logged, lose } = athlete();
  lose("body");
  expect(await saveUnplanned(id, form(), send)).toEqual({
    kind: "not-saved",
    text: "The log could not be confirmed.",
    refused: false,
  });
  expect(await logged()).toHaveLength(1);
});

test("a log is found by its id on any day, and a deleted one is not called unsaved", async () => {
  const { id, send, lose } = athlete();
  expect(await findLog(id, send)).toBe("not-saved");
  const outcome = await saveUnplanned(id, form(), send);
  if (outcome.kind !== "saved") throw new Error(outcome.text);
  expect(await findLog(id, send)).toEqual(outcome.log);

  // Another client moves it far from the day it was sent for.
  const { log } = outcome;
  const url = "/api/sessions/logged";
  const headers = { "content-type": "application/json" };
  const body = JSON.stringify({ ...log, date: "2027-03-01" });
  await send(url, { method: "PUT", headers, body });
  expect(await findLog(id, send)).toEqual({ ...log, date: "2027-03-01", revision: 2 });

  for (const lost of ["request", "answer", "body"] as const) {
    lose(lost);
    expect(await findLog(id, send)).toBe("unknown");
  }
  await send(`${url}?id=${id}&revision=2`, { method: "DELETE" });
  expect(await findLog(id, send)).toBe("deleted");
});

test("a saved log holds the form only when every field is the same", async () => {
  const { id, send, logged } = athlete();
  await saveUnplanned(id, form({ legs: "0" }), send);
  const [log] = await logged();
  if (log === undefined) throw new Error("the log was not saved");
  expect(holdsSession(log, form({ legs: "0", sessionType: " Limit  bouldering " }))).toBe(true);
  for (const change of [
    { legs: "" },
    { legs: "0", upperBody: "0" },
    { legs: "0", minutes: "60" },
    { legs: "0", effort: "7" },
    { legs: "0", date: "2026-12-23" },
    { legs: "0", sessionType: "Technique" },
    { legs: "0", sport: "gym" },
  ]) {
    expect(holdsSession(log, form(change))).toBe(false);
  }
});

test.each([
  [{ sport: "" }, "The sport was blank."],
  [{ sessionType: " " }, "The session type was blank."],
  [{ sport: "other", sportName: "" }, "The sport name was blank."],
  [{ minutes: "" }, "The duration was blank."],
  [{ effort: "" }, "Effort was blank."],
  [{ date: "" }, "The date was blank."],
])("%j sends nothing", async (fields, text) => {
  const { id, send, sent } = athlete();
  expect(await saveUnplanned(id, form(fields), send)).toEqual({
    kind: "not-saved",
    text,
    refused: true,
  });
  expect(sent()).toBe(0);
});

test("a refused sport name is named", async () => {
  const { id, send } = athlete();
  expect(await saveUnplanned(id, form({ sport: "other", sportName: "Gym" }), send)).toEqual({
    kind: "not-saved",
    text: "The sport name was blank, invalid, or already listed.",
    refused: true,
  });
});
