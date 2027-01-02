import { expect, test } from "vitest";
import {
  type CalendarDate,
  checkProposal,
  type Proposal,
  type ReplanRequest,
  toReplanRequest,
} from "../index.ts";
import {
  accepted,
  add,
  block,
  DAYS,
  drop,
  first,
  gym,
  move,
  propose,
  put,
  run,
  session,
  USUAL,
  unplanned,
  value,
  week,
} from "../scenarios/build.ts";
import { compare } from "./compare.ts";
import { legs } from "./compare-text.ts";
import { verdictText } from "./verdict-text.ts";

// The same week on other dates. Nothing in the rules knows a month or a year.

const DAY = 86_400_000;

/** Changes every date in a value, wherever it stands. */
function onDates<T>(value: T, to: (date: CalendarDate) => CalendarDate): T {
  if (Array.isArray(value)) return value.map((each) => onDates(each, to)) as T;
  if (typeof value !== "object" || value === null) return value;
  const entries = Object.entries(value).map(([key, each]) => {
    const isDate = ["date", "weekStart", "requestedOn"].includes(key);
    return [key, isDate ? to(each) : onDates(each, to)];
  });
  return Object.fromEntries(entries) as T;
}

const REQUESTS: readonly ReplanRequest[] = (["mon", "wed", "sun"] as const).map((today) =>
  week({
    today,
    blocked: USUAL,
    plan: [
      session("lift", gym, "mon", 60, "supporting"),
      session("tempo", run, "wed 07:00", 60, "key"),
      session("jog", run, "fri", 45, "optional"),
      session("long", run, "sun", 120, "key"),
    ],
    logged: [unplanned("race", run, "last-sun", 90, { legs: 9 })],
    past: [
      { type: "tempo", sport: run, tier: "key", ratings: legs(8) },
      { type: "long", sport: run, tier: "key", ratings: legs(7) },
      { type: "lift", sport: gym, tier: "supporting", ratings: legs(9) },
    ],
    next: [session("tempo-2", run, "next-mon", 60, "key")],
    note: "About this week",
  }),
);
/** A hard run on every day, so that each two days in a row are a break of P2. */
const EVERY_DAY = week({
  today: "mon",
  blocked: [],
  plan: (["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const).map((day) =>
    session(`run-${day}`, run, day, 60, "key"),
  ),
  logged: [unplanned("race", run, "last-sun", 90, { legs: 9 })],
  past: [{ type: "race", sport: run, tier: "key", ratings: legs(9) }],
  next: [session("run-next", run, "next-mon", 60, "key")],
});
const PROPOSALS: readonly Proposal[] = [
  propose("", accepted()),
  propose("", accepted(), { edits: [move("long", "sat"), move("lift", "thu")] }),
  propose("", accepted(), { edits: [move("tempo", "mon")] }),
  propose("", accepted(), { edits: [drop("long")], assume: [block("sat"), block("sun")] }),
  propose("", accepted(), { idea: "lighter-week", edits: [move("jog", "thu")] }),
  propose("", accepted(), {
    assume: [put("long", "sat 13:00"), add("gym", gym, "sat 09:00", 60), first("endurance", "sat")],
  }),
].map(({ proposal }) => proposal);

/** Monday 5 January 1970 was day 4. */
function mondayOf(text: string): number {
  const day = Date.parse(text) / DAY;
  return day - ((((day - 4) % 7) + 7) % 7);
}

function* mondays(): Generator<number> {
  for (let year = 2; year <= 9998; year += 1) {
    if (year > 210 && year % 25 !== 0 && (year < 1890 || year > 2130)) continue;
    const text = String(year).padStart(4, "0");
    yield mondayOf(`${text}-01-01`);
    yield mondayOf(`${text}-03-01`);
  }
  for (let day = mondayOf("1965-01-01"); day < mondayOf("2065-01-01"); day += 7) yield day;
}

test("a week on any date gets the same verdict", () => {
  const base = Date.parse(DAYS.mon) / DAY;
  const weeks = [...REQUESTS, EVERY_DAY].map((request) => ({
    request,
    wanted: PROPOSALS.map((proposal, index) => {
      compare(request, proposal, () => `on ${request.requestedOn}, proposal ${index}`);
      return verdictText(checkProposal(request, proposal));
    }),
  }));
  for (const [turn, monday] of [...mondays()].entries()) {
    const to = (own: CalendarDate) =>
      new Date(Date.parse(own) + (monday - base) * DAY).toISOString().slice(0, 10) as CalendarDate;
    const { request, wanted } = weeks[turn % weeks.length] ?? {};
    if (request === undefined || wanted === undefined) continue;
    const there = value(toReplanRequest(onDates(request, to)));
    for (const [index, proposal] of PROPOSALS.entries()) {
      const said = verdictText(checkProposal(there, onDates(proposal, to)));
      if (said !== wanted[index]) {
        expect(said, `the week of ${there.weekStart}, proposal ${index}`).toBe(wanted[index]);
      }
    }
  }
});

test("a blocked time, an order, and a session of the note count on their own date only", () => {
  const request = week({
    today: "wed",
    blocked: [],
    plan: [
      session("lift", gym, "sat 07:00", 60, "optional"),
      session("jog", run, "sat 11:00", 60, "key"),
    ],
    note: "About this week",
  });
  const near = [...Array(801).keys()].map((index) => index - 400);
  // A century and a month of each length away, where a day or a month has the same number.
  for (const days of [...near, 36_524, 36_525, -36_524, 1461, -1461, 3653, 146_097]) {
    const date = new Date(Date.parse(DAYS.sat) + days * DAY)
      .toISOString()
      .slice(0, 10) as CalendarDate;
    for (const each of [
      block("sat 11:00-12:00"),
      first("strength", "sat"),
      add("new", run, "sat 11:30", 60),
      put("lift", "sat 09:00"),
    ]) {
      const { proposal } = propose("", accepted(), { assume: [onDates(each, () => date)] });
      for (const edits of [[], [drop("jog")], [move("lift", "sat 15:00")]]) {
        compare(request, { ...proposal, edits }, () => `${each.kind}, ${days} days from Saturday`);
      }
    }
  }
});
