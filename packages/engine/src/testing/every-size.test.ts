import { expect, test } from "vitest";
import {
  type BlockedTime,
  type LoggedSession,
  type SessionSport,
  TIERS,
  type TimeOfDay,
} from "../index.ts";
import {
  type At,
  accepted,
  add,
  because,
  blocked,
  climb,
  done,
  giveUp,
  gym,
  move,
  propose,
  put,
  rejected,
  run,
  session,
  unplanned,
  week,
} from "../scenarios/build.ts";
import { check } from "./check.ts";
import { compare } from "./compare.ts";
import { legs } from "./compare-text.ts";

// Every length, start time, and gap, and lists that are longer than any week needs.

const WHOLE_DAY = 1440;

function clock(minute: number): string {
  const [hours, minutes] = [Math.floor(minute / 60), minute % 60];
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/** Saturday is open from one minute to another, and closed at every other time. */
function openSaturday(from: number, to: number): BlockedTime[] {
  return [
    ...(from > 0 ? [blocked(`sat 00:00-${clock(from)}`)] : []),
    ...(to < WHOLE_DAY ? [blocked(`sat ${clock(to)}-24:00`)] : []),
  ];
}

test("a session of any length fits open hours of that length and not a minute less", () => {
  for (let length = 1; length <= WHOLE_DAY; length += 1) {
    for (const from of new Set([0, (WHOLE_DAY - length) >> 1, WHOLE_DAY - length])) {
      const hours = openSaturday(from, from + length);
      const places: At[] = ["sat", ...(from < WHOLE_DAY ? [`sat ${clock(from)}` as const] : [])];
      for (const at of places) {
        const request = (minutes: number, on: At) =>
          week({ today: "wed", blocked: hours, plan: [session("jog", run, on, minutes, "key")] });
        const title = `${length} minutes from ${clock(from)}`;
        const edits = [move("jog", at)];
        check(request(length, at), propose(title, accepted()));
        check(request(length, "sun"), propose(`${title}, moved`, accepted(), { edits }));
        const tooLong = propose(`${title}, one more, moved`, rejected("L3 jog"), { edits });
        check(request(length + 1, "sun"), tooLong);
        // The user's own plan may run past midnight (D92).
        const mayStay = from + length === WHOLE_DAY;
        const own = mayStay ? accepted() : rejected("L3 jog");
        check(request(length + 1, at), propose(`${title}, one more`, own));
      }
    }
  }
});

test("P1 asks for 180 minutes from any minute of the day, after a session of any length", () => {
  const pair = (early: SessionSport, start: number, minutes: number, next: number) =>
    week({
      today: "sat",
      blocked: [],
      plan: [
        session("early", early, `sat ${clock(start)}`, 1, "key"),
        session("late", early === gym ? run : gym, `sat ${clock(next)}`, 1, "key"),
      ],
      logged: minutes === 1 ? [] : [done("early", { minutes })],
    });
  for (const early of [gym, run]) {
    const judge = (start: number, minutes: number) => {
      for (const gap of [0, 1, 179, 180, 181, 360, 361, 720]) {
        const next = start + minutes + gap;
        if (next >= WHOLE_DAY) continue;
        const names = minutes === 1 ? (["P1 early late"] as const) : (["P1 late"] as const);
        const title = `${minutes} minutes from ${clock(start)}, then ${gap}`;
        const expected = gap >= 180 ? accepted() : rejected(...names);
        check(pair(early, start, minutes, next), propose(title, expected));
      }
    };
    for (let start = 0; start < WHOLE_DAY - 1; start += 1) judge(start, 1);
    for (let minutes = 2; minutes < WHOLE_DAY; minutes += 1) judge(0, minutes);
  }
});

test("up to four sessions of any lengths, in one or two parts of a day, with a closed gym", () => {
  const lengths = [30, 60, 90];
  const parts = [
    [blocked("sat 00:00-08:00"), blocked("sat 11:00-24:00")],
    [blocked("sat 00:00-08:00"), blocked("sat 09:30-10:00"), blocked("sat 11:30-24:00")],
    [blocked("sat 00:00-08:00"), blocked("sat 09:00-10:00"), blocked("sat 12:00-24:00")],
  ];
  const closed = [[], [blocked("sat 08:00-09:00", gym)], [blocked("sat 08:30-10:30", gym, climb)]];
  const sports = [gym, run, climb];
  const kinds = lengths.flatMap((minutes) => sports.map((sport) => ({ minutes, sport })));
  const times: At[] = ["sat", "sat 08:00", "sat 08:30", "sat 10:00", "sat 10:30"];
  for (const hours of parts) {
    for (const shut of closed) {
      for (const [a, first] of kinds.entries()) {
        for (const [b, second] of kinds.entries()) {
          for (const third of b < a ? [] : kinds.slice(b)) {
            for (const at of times) {
              const plan = [first, second, third].map(({ minutes, sport }, index) => {
                return session(`s-${index}`, sport, index === 0 ? at : "sat", minutes, "key");
              });
              const request = week({
                today: "fri",
                blocked: [...hours, ...shut],
                plan,
                note: "About Saturday",
              });
              const said = () => `${at} ${JSON.stringify([first, second, third])}`;
              compare(request, propose("", accepted()).proposal, said);
              const assume = [put("s-1", "sat"), add("new", run, "sat", 30, { isExtra: true })];
              compare(request, propose("", accepted(), { assume }).proposal, said);
            }
          }
        }
      }
    }
  }
});

test("a crowded day, whatever the order of the plan", () => {
  for (let count = 1; count <= 9; count += 1) {
    for (const spare of [-1, 0, 1]) {
      const lengths = Array.from({ length: count }, (_, index) => 20 + 7 * index);
      const total = lengths.reduce((sum, each) => sum + each, 0);
      const plan = lengths.map((minutes, index) =>
        session(`s-${index}`, [run, gym, climb][index % 3] ?? run, "sat", minutes, "key"),
      );
      const hours = openSaturday(300, 300 + total + spare);
      const expected =
        spare < 0 ? rejected(...lengths.map((_, index) => `L3 s-${index}` as const)) : accepted();
      for (const each of [plan, [...plan].reverse()]) {
        const request = week({ today: "wed", blocked: hours, plan: each });
        check(request, propose(`${count} sessions, ${spare}`, expected));
      }
    }
  }
});

test("the usual length is the average plus 10%, rounded up to 5 minutes", () => {
  for (const lengths of [
    [1],
    [45],
    [50],
    [90, 60, 150],
    [100, 100, 101],
    [2, 3],
    [50, 50, 50, 50],
  ]) {
    const average = lengths.reduce((sum, each) => sum + each, 0) / lengths.length;
    const usual = Math.ceil(Number((average * 1.1).toFixed(6)) / 5) * 5;
    for (let minutes = 1; minutes <= usual + 12; minutes += 1) {
      const request = week({
        today: "wed",
        plan: [],
        logged: lengths.map((each) => unplanned("bouldering", climb, "mon", each)),
        note: "Climbing on Friday",
      });
      const assume = [add("bouldering", climb, "fri", minutes, { fromLogs: ["minutes"] })];
      const expected = minutes === usual ? accepted() : rejected("L1 bouldering");
      check(request, propose(`${minutes} after ${lengths}`, expected, { assume }));
    }
  }
});

test("an average over any number of ratings", () => {
  for (let count = 0; count <= 40; count += 1) {
    for (const odd of [[], [0], [6], [8], [6, 8], [10, 4], [10, 3], [9, 4]]) {
      const numbers = [...Array<number>(Math.max(0, count - odd.length)).fill(7), ...odd];
      const orders = [
        numbers,
        [...numbers].reverse(),
        [...numbers].sort((a, b) => b - a),
        numbers.map((_, index) => Math.max(0, 10 - index)),
        numbers.map((_, index) => Math.min(10, 4 + index)),
      ];
      for (const [turn, ratings] of orders.entries()) {
        const tier = TIERS[(count + turn) % TIERS.length] ?? "key";
        const request = week({
          today: "mon",
          plan: [session("hill-run", run, "tue", 60, tier), session("race", run, "wed", 60, "key")],
          past: [
            {
              type: "hill run",
              sport: run,
              tier,
              ratings: ratings.map((each) => ({ legs: each })),
            },
            { type: "race", sport: run, tier: "key", ratings: legs(9) },
          ],
        });
        compare(request, propose("", accepted()).proposal, () => `${ratings} for ${tier}`);
      }
    }
  }
});

test("an average a hair under 7 is not high, however many ratings it takes", () => {
  for (const count of [19, 20, 21, 100, 199, 200, 201, 400]) {
    for (const odd of [6, 7]) {
      const ratings = Array.from({ length: count }, (_, index) => (index === 0 ? odd : 7));
      const request = week({
        today: "tue",
        plan: [session("hill-run", run, "wed", 60, "key")],
        logged: [
          unplanned("race", run, "tue", 60, { legs: 9 }),
          ...ratings.map((each) => unplanned("hill run", run, "2026-01-07", 60, { legs: each })),
        ],
      });
      const expected = odd === 7 ? rejected("P2 hill-run") : accepted();
      check(request, propose(`${count} ratings, one of them ${odd}`, expected));
    }
  }
});

test("any list can be long, wherever the part that matters stands in it", () => {
  const plan = [
    session("lift", gym, "sat 09:00", 60, "key"),
    session("jog", run, "sat 10:00", 60, "key"),
  ];
  for (const count of [31, 32, 33, 64, 100, 400]) {
    const many = <T>(make: (index: number) => T): T[] =>
      Array.from({ length: count }, (_, index) => make(index));
    const both = <T>(filler: readonly T[], part: T): T[][] => [
      [...filler, part],
      [part, ...filler],
    ];
    for (const reasons of both(
      many(() => because("P2 lift jog")),
      because("P1 lift jog"),
    )) {
      const request = week({ today: "wed", plan, note: "About this week" });
      check(request, propose(`${count} reasons`, accepted("P1 lift jog"), { because: reasons }));
    }
    for (const assume of both(
      many((index) => giveUp(`x-${index}`)),
      giveUp("lift"),
    )) {
      const request = week({ today: "wed", plan, note: "About this week" });
      check(request, propose(`${count} assumptions`, accepted(), { assume }));
    }
    for (const hours of both(
      many(() => blocked("sun 06:00-07:00")),
      blocked("sat 09:59-10:00"),
    )) {
      const request = week({ today: "wed", blocked: hours, plan });
      check(request, propose(`${count} blocked times`, rejected("L3 lift")));
    }
    const [hard] = week({
      today: "wed",
      plan: [],
      logged: [unplanned("race", run, "tue", 60, { legs: 9 })],
    }).logged;
    const [easy] = week({
      today: "wed",
      plan: [],
      logged: [unplanned("jog", run, "mon", 60, { legs: 1 })],
    }).logged;
    if (hard === undefined || easy === undefined) throw new Error("no logged session");
    const easyOnes = many((index) => ({ ...easy, id: `log-${index}` as LoggedSession["id"] }));
    for (const logged of both(easyOnes, hard)) {
      const past = [{ type: "tempo", sport: run, tier: "key", ratings: legs(8) }] as const;
      const request = week({ today: "wed", plan: [session("tempo", run, "wed", 60, "key")], past });
      const asked = { ...request, logged: [...request.logged, ...logged] };
      check(asked, propose(`${count} logged sessions`, rejected("P2 tempo")));
    }
  }
});

test("the time of the request closes every minute before it, and none after it", () => {
  const plan = [
    session("boulder", climb, "fri", 30, "supporting"),
    session("jog", run, "sat 12:00", 60, "key"),
    session("mobility", gym, "sat", 1, "optional"),
  ];
  for (let minute = 0; minute < WHOLE_DAY; minute += 1) {
    const at = clock(minute);
    const request = week({ today: "sat", at, blocked: [], plan, note: "Today" });
    const place = (start: number) => `sat ${clock(start)}` as const;
    const boulder = (start: number) => ({ edits: [move("boulder", place(start))] });
    // The jog holds its hours whether it may be over or not.
    const isFree = (from: number) => (from + 30 <= 720 || from >= 780) && from + 30 <= WHOLE_DAY;
    const isInTheWay = (from: number) => from + 30 > 720 && from < 780 && minute <= 720;
    /** The mobility session of today still needs a minute of the evening (D99). */
    const isLastOne = (from: number) => from + 30 >= WHOLE_DAY;
    const verdict = (from: number, fits: boolean) => {
      const broken = [
        ...(fits ? [] : (["L3 boulder"] as const)),
        ...(isInTheWay(from) ? (["L3 jog"] as const) : []),
        ...(isLastOne(from) ? (["L3 mobility"] as const) : []),
      ];
      return broken.length === 0 ? accepted() : rejected(...broken);
    };
    check(request, propose(`${at}, now`, verdict(minute, isFree(minute)), boulder(minute)));
    if (minute > 0) {
      const late = verdict(minute - 1, false);
      check(request, propose(`${at}, a minute ago`, late, boulder(minute - 1)));
    }
    const hasStarted = minute > 720;
    const edits = [move("jog", "sun")];
    check(
      request,
      propose(`${at}, the jog`, hasStarted ? rejected("L1 jog") : accepted(), { edits }),
    );
    check(request, propose(`${at}, nothing changes`, accepted()));
  }
});

test("only the user's own plan and note may run past midnight", () => {
  for (const [start, minutes] of [
    [1_380, 60],
    [1_380, 61],
    [1_439, 1],
    [1_439, 600],
    [0, 1_440],
    [0, 1_441],
  ] as const) {
    const at = `sat ${clock(start)}` as const;
    const title = `${minutes} minutes from ${clock(start)}`;
    const own = week({
      today: "wed",
      blocked: [],
      plan: [session("race", run, at, minutes, "key")],
    });
    check(own, propose(`${title}, as planned`, accepted()));
    const other = week({
      today: "wed",
      blocked: [],
      plan: [session("race", run, "fri", minutes, "key")],
      note: "Race on Saturday",
    });
    const fits = start + minutes <= WHOLE_DAY;
    check(
      other,
      propose(`${title}, by an edit`, fits ? accepted() : rejected("L3 race"), {
        edits: [move("race", at)],
      }),
      propose(`${title}, by the note`, accepted(), { assume: [put("race", at)] }),
    );
  }
});

test("a start time says the minute it says", () => {
  for (let minute = 0; minute < WHOLE_DAY; minute += 1) {
    const start = clock(minute) as TimeOfDay;
    const request = week({
      today: "wed",
      blocked: [blocked("sat 11:11-13:13")],
      plan: [session("jog", run, "fri", 30, "key")],
    });
    const fits = (minute + 30 <= 671 || minute >= 793) && minute + 30 <= WHOLE_DAY;
    const edits = [move("jog", `sat ${start}`)];
    check(request, propose(start, fits ? accepted() : rejected("L3 jog"), { edits }));
  }
  expect(clock(1439)).toBe("23:59");
});
