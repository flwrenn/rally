import { expect, test } from "vitest";
import { done, gym, run, session, slot, unplanned, week } from "../scenarios/build.ts";
import { generateWeek } from "../testing/generate-week.ts";
import { SITUATIONS } from "../testing/situations.ts";
import { COMMON, LISTED, NEIGHBORS } from "../testing/words.ts";
import { type ReplanRequestInput, toReplanRequest } from "./request.ts";

const strength = session("strength", gym, "tue-pm", 60, "supporting");
const request = week({
  today: "wed",
  plan: [strength, session("long-run", run, "sat-am", 120, "key")],
  logged: [done("strength")],
});

function problemsOf(change: Partial<Parameters<typeof toReplanRequest>[0]>): string[] {
  const result = toReplanRequest({ ...request, ...change });
  return result.ok ? [] : result.issues.map((issue) => `${issue.field} ${issue.problem}`);
}

test("a week whose sessions each sit in a slot of the week is a request", () => {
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

test("a slot is in the week, and no two slots share an ID", () => {
  const nextWeek = { ...slot("mon-pm", "18:00", "19:00", gym), id: "x", date: "2026-03-09" };
  // @ts-expect-error a slot is made by toSlot, which brands its ID and its date
  expect(problemsOf({ slots: [...request.slots, nextWeek] })).toEqual([
    "slots must be in the week, and x is not",
  ]);
  expect(problemsOf({ slots: [...request.slots, ...request.slots.slice(0, 1)] })).toEqual([
    "slots must not repeat the ID mon-pm",
  ]);
});

test("a session of the week sits in a slot on its own day, under its own ID", () => {
  expect(problemsOf({ slots: request.slots.filter((each) => each.id !== "tue-pm") })).toEqual([
    "plan must give strength a slot on its own day",
  ]);
  const elsewhere = { ...strength, slotId: slot("wed-pm", "18:00", "20:00", gym).id };
  expect(problemsOf({ plan: [elsewhere] })).toEqual([
    "plan must give strength a slot on its own day",
  ]);
  expect(problemsOf({ plan: [strength, strength] })).toEqual([
    "plan must not repeat the ID strength",
  ]);
  expect(problemsOf({ earlierPlan: [strength] })).toEqual(["plan must not repeat the ID strength"]);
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
    const [slots, logged] = [[...request.slots].reverse(), [...request.logged].reverse()];
    same({ ...request, slots, logged, plan: [...request.plan].reverse() });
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
