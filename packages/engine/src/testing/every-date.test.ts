import { expect, test } from "vitest";
import { type CalendarDate, checkProposal, type Proposal, type ReplanRequest } from "../index.ts";
import {
  accepted,
  DAYS,
  drop,
  first,
  gym,
  move,
  propose,
  run,
  session,
  skip,
  slot,
  unplanned,
  week,
  withSession,
  withSlot,
} from "../scenarios/build.ts";
import { later } from "./check.ts";
import { compare } from "./compare.ts";
import { verdictText } from "./verdict-text.ts";

// One busy week on every kind of date: around each new year and each end of
// February, and on every Monday of 100 years.

const DAY = 86_400_000;
const names = Object.keys(DAYS) as (keyof typeof DAYS)[];
const legs = [{ legs: 9 }, { legs: 9 }, { legs: 9 }];

/** A hard run on each day and on the day before the week, and a gym session on Sunday. */
const busy = (today: keyof typeof DAYS) =>
  week({
    today,
    slots: [
      ...names.map((day) => slot(`${day}-am`, "07:00", "08:00", run)),
      ...names.map((day) => slot(`${day}-pm`, "11:00", "12:00", run, gym)),
    ],
    plan: [
      ...names.map((day) => session(`run-${day}`, run, `${day}-am`, 60, "key")),
      session("lift", gym, "sun-pm", 60, "optional"),
    ],
    logged: [unplanned("race", run, "2026-03-01", 60, { legs: 9 })],
    past: names.map((day) => {
      return { type: `run ${day}`, sport: run, tier: "key", ratings: legs } as const;
    }),
    note: "About this week",
  });

const nextDay = (day: number) => names[(day + 1) % 7] ?? "mon";

/** Every session moved a day on, a day back, or within its day, and every other one dropped. */
const PROPOSALS: Proposal[] = [
  [],
  names.slice(0, 6).map((day, at) => move(`run-${day}`, `${nextDay(at)}-pm`)),
  names.slice(1).map((day, at) => move(`run-${day}`, `${names[at]}-pm`)),
  names.map((day) => move(`run-${day}`, `${day}-pm`)),
  [move("run-sun", "mon-pm"), move("run-mon", "sun-pm")],
  ["tue", "thu", "sat"].map((day) => drop(`run-${day}`)),
].flatMap((edits) =>
  [false, true].map((lighter) => propose("", accepted(), { edits, lighter }).proposal),
);
const added = slot("sun-new", "18:00", "19:00", run);
PROPOSALS.push(
  propose("", accepted(), {
    edits: [move("run-mon", "sun-new")],
    assume: [withSlot(added), first("strength", "sun"), first("endurance", "sat")],
  }).proposal,
);

// Only the session of the day of the request can be skipped.
PROPOSALS.push(
  propose("", accepted(), {
    edits: names.map((day) => drop(`run-${day}`)),
    assume: names.map((day) => skip(`run-${day}`)),
  }).proposal,
  propose("", accepted(), {
    edits: [move("run-sun", "sun-pm")],
    assume: [...names.map((day) => skip(`run-${day}`)), withSession("sam", run, "sun-am", 60)],
  }).proposal,
);

/** The same proposal, some days later. Only what the note says holds a date. */
function moved(proposal: Proposal, date: (own: CalendarDate) => CalendarDate): Proposal {
  return {
    ...proposal,
    assumptions: proposal.assumptions.map((each) => {
      if (each.kind === "order") return { ...each, date: date(each.date) };
      if (each.kind !== "add-slot") return each;
      return { ...each, slot: { ...each.slot, date: date(each.slot.date) } };
    }),
  };
}

/** Monday 5 January 1970 was day 4. */
function mondayOf(text: string): number {
  const day = Date.parse(text) / DAY;
  return day - ((((day - 4) % 7) + 7) % 7);
}

function* mondays(): Generator<number> {
  for (let year = 2; year <= 9999; year += 1) {
    if (year > 210 && year % 25 !== 0 && (year < 1890 || year > 2130)) continue;
    const text = String(year).padStart(4, "0");
    yield mondayOf(`${text}-01-01`);
    yield mondayOf(`${text}-03-01`);
  }
  for (let day = mondayOf("1965-01-01"); day < mondayOf("2065-01-01"); day += 7) yield day;
}

test("a week on any date gets the same verdict", () => {
  const base = Date.parse(DAYS.mon) / DAY;
  const weeks: { request: ReplanRequest; wanted: string[] }[] = names.map((day) => {
    const request = busy(day);
    const wanted = PROPOSALS.map((proposal, index) => {
      compare(request, proposal, () => `on ${day}, proposal ${index}`);
      return verdictText(checkProposal(request, proposal));
    });
    return { request, wanted };
  });
  let turn = 0;
  for (const monday of mondays()) {
    const days = monday - base;
    const date = (own: CalendarDate) =>
      new Date(Date.parse(own) + days * DAY).toISOString().slice(0, 10) as CalendarDate;
    // Each day of the week takes its turn to be the day of the request.
    turn += 1;
    for (const { request, wanted } of [weeks[turn % 7], weeks[(turn * 3) % 7]].flatMap(
      (each, at) => (each && (at === 0 || turn < 2_000) ? [each] : []),
    )) {
      const there = later(request, days);
      for (const [index, proposal] of PROPOSALS.entries()) {
        const said = verdictText(checkProposal(there, moved(proposal, date)));
        if (said !== wanted[index]) {
          expect(said, `the week of ${there.weekStart}, proposal ${index}`).toBe(wanted[index]);
        }
      }
    }
  }
});

test("a slot or an order of the note counts on its own date only", () => {
  const request = week({
    today: "wed",
    slots: [slot("sat-am", "07:00", "08:00", gym), slot("sat-pm", "11:00", "12:00", run)],
    plan: [
      session("lift", gym, "sat-am", 60, "optional"),
      session("jog", run, "sat-pm", 60, "key"),
    ],
    note: "About this week",
  });
  const dates = [...Array(801).keys()].map((index) => index - 400);
  // A century and a month of each length away, where a day or a month has the same number.
  for (const days of [...dates, 36_524, 36_525, -36_524, 1461, -1461, 3653, 146_097]) {
    const at = (day: number) =>
      new Date(Date.parse(DAYS.sat) + day * DAY).toISOString().slice(0, 10) as CalendarDate;
    const { proposal } = propose("", accepted(), {
      assume: [
        withSlot({ ...slot("sun-new", "11:00", "12:00", run), date: at(days) }),
        { kind: "order", date: at(days), first: "strength" },
      ],
    });
    // The lifting session goes to the hour of the run, which clashes only on the same date.
    for (const edits of [[], [move("jog", "sun-new")], [drop("jog")], [move("lift", "sun-new")]]) {
      for (const kind of ["ordinary", "lighter"] as const) {
        const asked = { ...proposal, edits, week: kind };
        compare(request, asked, () => `${days} days from Saturday, ${kind}`);
      }
    }
  }
});
