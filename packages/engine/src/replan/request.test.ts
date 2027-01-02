import { expect, test } from "vitest";
import { blocked, done, gym, run, session, unplanned, week } from "../scenarios/build.ts";
import { generateWeek } from "../testing/generate-week.ts";
import { SITUATIONS } from "../testing/situations.ts";
import { COMMON, LISTED, NEIGHBORS } from "../testing/words.ts";
import { type ReplanRequestInput, toReplanRequest } from "./request.ts";

const strength = session("strength", gym, "tue", 60, "supporting");
const request = week({
  today: "wed",
  plan: [strength, session("long-run", run, "sat 09:00", 120, "key")],
  logged: [done("strength")],
  next: [session("next-run", run, "next-mon", 60, "key")],
});

function problemsOf(change: Partial<Parameters<typeof toReplanRequest>[0]>): string[] {
  const result = toReplanRequest({ ...request, ...change });
  return result.ok ? [] : result.issues.map((issue) => `${issue.field} ${issue.problem}`);
}

test("a week with its blocked times and the plans around it is a request", () => {
  expect(toReplanRequest(request)).toStrictEqual({ ok: true, value: request });
  expect(toReplanRequest({ ...request, note: "no gym" })).toStrictEqual({
    ok: true,
    value: { ...request, note: "no gym" },
  });
});

test("a week starts on a Monday and holds the day of the request", () => {
  expect(problemsOf({ weekStart: "2026-03-03" })).toContain("weekStart must be a Monday");
  expect(problemsOf({ weekStart: "2026-3-2" })).toHaveLength(1);
  expect(problemsOf({ requestedOn: "2026-03-08" })).toEqual([]);
  for (const requestedOn of ["2026-03-01", "2026-03-09"]) {
    expect(problemsOf({ requestedOn })).toContain("requestedOn must be a day of the week");
  }
});

test("a request has a time of day", () => {
  for (const requestedAt of ["00:00", "07:59", "23:59"]) {
    expect(problemsOf({ requestedAt }), requestedAt).toEqual([]);
  }
  for (const requestedAt of ["24:00", "7:59", "", "2026-03-04T10:00"]) {
    expect(problemsOf({ requestedAt }), requestedAt).toEqual([
      "requestedAt must be from 00:00 to 23:59",
    ]);
  }
});

test("a blocked time and a planned session are in the week, and next week's plan is not", () => {
  for (const day of ["last-sun", "next-mon"] as const) {
    expect(problemsOf({ blocked: [blocked(day)] })).toEqual(["blocked must be in the week"]);
    expect(problemsOf({ plan: [session("jog", run, day, 20, "key")], logged: [] })).toEqual([
      "plan must be in the week",
    ]);
  }
  expect(problemsOf({ blocked: [blocked("mon"), blocked("sun")] })).toEqual([]);
  const nextWeek = (at: "sun" | "next-mon") => [session("jog", run, at, 20, "key")];
  expect(problemsOf({ nextPlan: nextWeek("next-mon") })).toEqual([]);
  expect(problemsOf({ nextPlan: nextWeek("sun") })).toEqual(["nextPlan must be in the week after"]);
  const [jog] = nextWeek("next-mon");
  if (jog === undefined) throw new Error("no session");
  const on = (date: string) => [{ ...jog, date: date as typeof jog.date }];
  expect(problemsOf({ nextPlan: on("2026-03-15") })).toEqual([]);
  expect(problemsOf({ nextPlan: on("2026-03-16") })).toEqual([
    "nextPlan must be in the week after",
  ]);
});

test("no two planned sessions share an ID, whichever week they are in", () => {
  expect(problemsOf({ plan: [strength, strength] })).toEqual([
    "plan must not repeat the ID strength",
  ]);
  const earlier = session("strength", run, "last-sun", 60, "key");
  expect(problemsOf({ earlierPlan: [earlier] })).toEqual(["plan must not repeat the ID strength"]);
  const next = { ...session("strength", run, "next-mon", 60, "key") };
  expect(problemsOf({ nextPlan: [next] })).toEqual(["plan must not repeat the ID strength"]);
});

test("an earlier plan is from before the week, which has to end by the last day that rally knows", () => {
  const earlier = (at: "last-sun" | "mon" | "next-mon") => [session("jog", run, at, 20, "key")];
  expect(problemsOf({ earlierPlan: earlier("last-sun") })).toEqual([]);
  for (const at of ["mon", "next-mon"] as const) {
    expect(problemsOf({ earlierPlan: earlier(at) })).toEqual([
      "earlierPlan must be before the week",
    ]);
  }
  const empty = { blocked: [], plan: [], logged: [], earlierPlan: [], nextPlan: [] };
  const week = (weekStart: string) =>
    problemsOf({ ...empty, weekStart, requestedOn: weekStart, requestedAt: "00:00" });
  expect(week("9999-12-20")).toEqual([]);
  expect(week("9999-12-27")).toEqual(["weekStart must start a week that ends by 9999-12-31"]);
});

test("a logged session has happened, and carries out a planned session once", () => {
  expect(problemsOf({ logged: [...request.logged, ...request.logged] })).toEqual([
    "logged must carry out strength at most once",
    ...request.logged.map(({ id }) => `logged must not repeat the ID ${id}`),
  ]);
  const twoUnplanned = week({
    today: "wed",
    plan: [],
    logged: [unplanned("jog", run, "wed", 20), unplanned("jog", run, "wed", 20)],
  });
  expect(problemsOf({ logged: twoUnplanned.logged })).toEqual([]);
  expect(problemsOf({ logged: twoUnplanned.logged, requestedOn: "2026-03-03" })).toEqual([
    "logged must not be after the day of the request",
  ]);
});

/** A request and what it was made from, as text, so that every field and every place counts. */
function same(input: ReplanRequestInput): void {
  const parsed = toReplanRequest(input);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
  const { note, continuesPastEmergency = false, ...rest } = input;
  const wanted = { ...rest, continuesPastEmergency, ...(note === undefined ? {} : { note }) };
  const sorted = (value: object) => JSON.stringify(Object.entries(value).sort());
  if (sorted(parsed.value) !== sorted(wanted)) expect(parsed.value).toEqual(wanted);
}

test("a request holds the week as it was given, in the same order and with nothing left out", () => {
  for (const { request } of SITUATIONS) same(request);
  for (let seed = 7_000_000; seed < 7_004_000; seed += 1) {
    const { request } = generateWeek(seed);
    same(request);
    const [hours, logged] = [[...request.blocked].reverse(), [...request.logged].reverse()];
    same({ ...request, blocked: hours, logged, plan: [...request.plan].reverse() });
  }
  for (const continuesPastEmergency of [true, false]) same({ ...request, continuesPastEmergency });
  for (const word of [...LISTED, ...COMMON, ...NEIGHBORS]) {
    for (const note of [word, ` ${word}\n`, `${word}\n\n> ${word.toUpperCase()}\t.`]) {
      same({ ...request, note });
    }
  }
  for (const note of [
    "",
    " ",
    "\u0000",
    "e\u0301",
    "\u00e9",
    "🤕",
    "<b>x</b>",
    "a".repeat(200_000),
  ]) {
    same({ ...request, note });
  }
  const [log] = request.logged.length > 0 ? request.logged : generateWeek(7).request.logged;
  if (log === undefined) throw new Error("no logged session");
  const { plannedSessionId: _, ...unplanned } = log;
  for (const count of [1, 50, 400, 3_000]) {
    const logged = Array.from({ length: count }, (_unused, index) => ({
      ...unplanned,
      id: `log-${index}` as typeof log.id,
      date: request.weekStart,
      minutes: ((index % 600) + 1) as typeof log.minutes,
    }));
    same({ ...request, logged });
  }
});
