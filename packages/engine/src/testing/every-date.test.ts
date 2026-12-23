import { expect, test } from "vitest";
import { type Assumption, type CalendarDate, checkProposal, type ReplanRequest } from "../index.ts";
import {
  accepted,
  done,
  gym,
  move,
  propose,
  rejected,
  run,
  type ScenarioCase,
  session,
  slot,
  unplanned,
  week,
} from "../scenarios/build.ts";
import { check, later } from "./check.ts";
import { verdictText } from "./verdict-text.ts";

const legs = [{ legs: 9 }, { legs: 9 }, { legs: 9 }];
const past = [
  { type: "long", sport: run, tier: "key", ratings: legs },
  { type: "hill", sport: run, tier: "key", ratings: legs },
] as const;
const slots = [
  slot("mon-am", "07:00", "09:00", run),
  slot("wed-am", "07:00", "09:00", run),
  slot("sun-am", "07:00", "08:00", run, gym),
  slot("sun-pm", "12:00", "14:00", gym),
];
const plan = [
  session("long", run, "mon-am", 60, "key"),
  session("hill", run, "sun-am", 60, "key"),
  session("lift", gym, "sun-pm", 60, "supporting"),
];
const yesterday = unplanned("race", run, "2026-03-01", 60, { legs: 9 });
const dayBefore = unplanned("race", run, "2026-02-28", 60, { legs: 9 });

type Week = {
  request: ReplanRequest;
  cases: (sunday: CalendarDate) => ScenarioCase[];
};

const order = (date: CalendarDate, first: "strength" | "endurance"): Assumption => {
  return { kind: "order", date, first };
};
const note = "About this week";

const WEEKS: Week[] = [
  {
    request: week({ today: "mon", slots, plan, past, logged: [yesterday], note }),
    cases: (sunday) => [
      propose("a hard Sunday before", rejected("P2 long")),
      propose("strength first", rejected("P1 lift hill", "P2 long"), {
        assume: [order(sunday, "strength")],
      }),
      propose("moved away", accepted(), { edits: [move("long", "wed-am")], lighter: true }),
    ],
  },
  {
    request: week({ today: "mon", slots, plan, past, logged: [dayBefore], note }),
    cases: (sunday) => [
      propose("a hard Saturday before", accepted()),
      propose("endurance first", accepted(), { assume: [order(sunday, "endurance")] }),
    ],
  },
  {
    request: week({ today: "sun", slots, plan, past, logged: [done("long", { legs: 9 })], note }),
    cases: () => [
      propose("only Sunday is left", accepted()),
      propose("back to Wednesday", rejected("L5 hill"), {
        edits: [move("hill", "wed-am")],
        lighter: true,
      }),
      propose("to a day that has passed", rejected("L3 hill"), { edits: [move("hill", "wed-am")] }),
    ],
  },
];

test("a week on any date from 1970 to 2199 gets the same verdict", () => {
  const sundayOf = ({ weekStart }: ReplanRequest) =>
    new Date(Date.parse(weekStart) + 6 * 86_400_000).toISOString().slice(0, 10);
  for (const { request, cases } of WEEKS) {
    const here = cases(sundayOf(request) as CalendarDate);
    check(request, ...here);
    // Monday 5 January 1970 is 20,510 days before the Monday of these weeks.
    for (let days = -20_510; days < 63_400; days += 7) {
      const moved = later(request, days);
      const there = cases(sundayOf(moved) as CalendarDate);
      for (const [index, { proposal, expected }] of there.entries()) {
        const said = verdictText(checkProposal(moved, proposal));
        const wanted = verdictText(expected);
        if (said !== wanted) expect(said, `${moved.weekStart}, case ${index}`).toBe(wanted);
      }
    }
  }
}, 300_000);
