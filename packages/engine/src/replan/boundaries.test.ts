import { expect, test } from "vitest";
import type { SessionType } from "../record/sport.ts";
import {
  accepted,
  because,
  climb,
  done,
  giveUp,
  gym,
  move,
  type Past,
  propose,
  rejected,
  run,
  session,
  slot,
  unplanned,
  week,
  without,
  withSession,
  withSlot,
} from "../scenarios/build.ts";
import { check, later } from "../testing/check.ts";
import { expectedRating } from "./expected-rating.ts";
import { mentionIn } from "./health-words.ts";
import type { Assumption } from "./proposal.ts";
import type { WeekSession } from "./request.ts";
import type { Slot } from "./slot.ts";

// Every value on both sides of a limit, with the expected answer worked out
// here from docs/RULES.md and not by a second implementation.

function clock(minutes: number): string {
  const text = (part: number) => String(part).padStart(2, "0");
  return `${text(Math.floor(minutes / 60))}:${text(minutes % 60)}`;
}

const rated = (count: number, rating: number) =>
  Array.from({ length: count }, () => ({ legs: rating }));
const hardLongRuns: Past = { type: "long run", sport: run, tier: "key", ratings: rated(3, 9) };
const hardHills: Past = { type: "hill run", sport: run, tier: "supporting", ratings: rated(3, 9) };

test("P1 allows every gap from 180 to 360 minutes and no other", () => {
  for (let gap = 0; gap <= 700; gap += 1) {
    for (const [early, late] of [
      [gym, run],
      [run, gym],
    ] as const) {
      const request = week({
        today: "wed",
        slots: [
          slot("sat-one", "06:00", "07:00", early),
          slot("sat-two", clock(420 + gap), clock(480 + gap), late),
        ],
        plan: [
          session("one", early, "sat-one", 60, "supporting"),
          session("two", late, "sat-two", 60, "supporting"),
        ],
      });
      const isAllowed = gap >= 180 && gap <= 360;
      check(request, propose(`${gap} minutes`, isAllowed ? accepted() : rejected("P1 one two")));
    }
  }
});

test("three ratings are high when they add up to 21 or more, in each body area", () => {
  for (const area of ["breathing", "legs", "upperBody"] as const) {
    const hard: Past = { ...hardLongRuns, ratings: rated(3, 9).map(() => ({ [area]: 7 })) };
    for (let a = 0; a <= 10; a += 1) {
      for (let b = a; b <= 10; b += 1) {
        for (let c = b; c <= 10; c += 1) {
          const request = week({
            today: "wed",
            plan: [
              session("long-run", run, "sat-am", 60, "key"),
              session("hill-run", run, "sun-am", 60, "supporting"),
            ],
            past: [
              hard,
              { ...hardHills, ratings: [a, b, c].map((rating) => ({ [area]: rating })) },
            ],
          });
          const isHigh = a + b + c >= 21;
          const expected = isHigh ? rejected("P2 long-run hill-run") : accepted();
          check(request, propose(`${area} ${a} ${b} ${c}`, expected));
        }
      }
    }
  }
});

test("a rating that the user gave is high from 7 on, whatever was expected", () => {
  for (const usual of [0, 9]) {
    for (let rating = 0; rating <= 10; rating += 1) {
      const request = week({
        today: "thu",
        plan: [session("hill-run", run, "thu-pm", 60, "supporting")],
        logged: [unplanned("long run", run, "wed", 60, { legs: rating })],
        past: [hardHills, { ...hardLongRuns, ratings: rated(30, usual) }],
      });
      check(request, propose(`${rating}`, rating >= 7 ? rejected("P2 hill-run") : accepted()));
    }
  }
});

test("the average counts exactly the sessions that the rules name", () => {
  const counts = [0, 1, 2, 3];
  const tempo = { ...run, sessionType: "tempo" as SessionType, tier: "key" } as const;
  const mean = (parts: [number, number][]) => {
    const count = parts.reduce((sum, [times]) => sum + times, 0);
    const total = parts.reduce((sum, [times, rating]) => sum + times * rating, 0);
    return count >= 3 ? total / count : undefined;
  };
  for (const planned of counts) {
    for (const otherTier of counts) {
      for (const noPlan of counts) {
        for (const otherType of counts) {
          const past: Past[] = [
            { type: "tempo", sport: run, tier: "key", ratings: rated(planned, 8) },
            { type: "tempo", sport: run, tier: "optional", ratings: rated(otherTier, 2) },
            { type: "tempo", sport: run, ratings: rated(noPlan, 4) },
            { type: "race", sport: run, tier: "key", ratings: rated(otherType, 6) },
            { type: "race", sport: run, ratings: rated(3, 10) },
            { type: "race", sport: run, tier: "optional", ratings: rated(3, 10) },
            { type: "tempo", sport: gym, tier: "key", ratings: rated(3, 10) },
            { type: "tempo", sport: run, tier: "key", ratings: [{ breathing: 10 }, {}] },
          ];
          const { logged, earlierPlan } = week({ today: "mon", plan: [], past });
          const history = logged.map((log) => ({
            log,
            tier: earlierPlan.find(({ id }) => id === log.plannedSessionId)?.tier,
          }));
          const byType = mean([
            [planned, 8],
            [otherTier, 2],
            [noPlan, 4],
          ]);
          const byTier = mean([
            [planned, 8],
            [otherType, 6],
          ]);
          const title = [planned, otherTier, noPlan, otherType].join(" ");
          const found = expectedRating(tempo, "legs", history)?.average;
          expect(found, title).toBe(byType ?? byTier);
        }
      }
    }
  }
});

test("two slots clash exactly when they share a minute", () => {
  const times = [0, 1, 2, 3, 4];
  const spans = times.flatMap((from) =>
    times.filter((to) => to > from).map((to) => [from, to] as const),
  );
  for (const base of [0, 8 * 60 + 58, 23 * 60 + 55]) {
    for (const [from, to] of spans) {
      for (const [otherFrom, otherTo] of spans) {
        const request = week({
          today: "wed",
          slots: [
            slot("tue-pm", "18:00", "19:00", climb),
            slot("sat-one", clock(base + from), clock(base + to), run),
            slot("sat-two", clock(base + otherFrom), clock(base + otherTo), climb),
            slot("sun-one", clock(base + from), clock(base + to), climb),
          ],
          plan: [
            session("climb", climb, "tue-pm", 1, "key"),
            session("jog", run, "sat-one", 1, "key"),
          ],
        });
        const isShared = from < otherTo && otherFrom < to;
        check(
          request,
          propose("the same day", isShared ? rejected("L3 climb", "L3 jog") : accepted(), {
            edits: [move("climb", "sat-two")],
          }),
          propose("another day", accepted(), { edits: [move("climb", "sun-one")] }),
        );
      }
    }
  }
});

test("a session fits a slot of its own length and not one a minute shorter", () => {
  for (let start = 0; start < 1439; start += 41) {
    for (let length = 1; length <= 200 && start + length <= 1439; length += 3) {
      const fitting = (minutes: number) =>
        week({
          today: "wed",
          slots: [slot("sat-one", clock(start), clock(start + length), run)],
          plan: [session("jog", run, "sat-one", minutes, "key")],
        });
      check(fitting(length), propose(`${length} from ${clock(start)}`, accepted()));
      check(fitting(length + 1), propose(`a minute more`, rejected("L3 jog")));
    }
  }
});

test("on any date, only the day before and the day after are consecutive", () => {
  const sunday = week({
    today: "mon",
    plan: [session("hill-run", run, "mon-pm", 60, "supporting")],
    logged: [unplanned("race", run, "2026-03-01", 60, { legs: 9 })],
    past: [hardHills],
  });
  const saturday = week({
    today: "mon",
    plan: [session("hill-run", run, "mon-pm", 60, "supporting")],
    logged: [unplanned("race", run, "2026-02-28", 60, { legs: 9 })],
    past: [hardHills],
  });
  const inWeek = week({
    today: "mon",
    plan: [
      session("hill-run", run, "tue-pm", 60, "supporting"),
      session("long-run", run, "wed-am", 60, "key"),
      session("easy-run", run, "sat-am", 60, "optional"),
    ],
    past: [hardHills, hardLongRuns, { ...hardHills, type: "easy run", tier: "optional" }],
  });
  // Every Monday from 1998 to 2104.
  for (let weeks = -1466; weeks <= 4070; weeks += 1) {
    check(later(sunday, weeks * 7), propose(`${weeks} Sunday`, rejected("P2 hill-run")));
    check(later(saturday, weeks * 7), propose(`${weeks} Saturday`, accepted()));
    check(later(inWeek, weeks * 7), propose(`${weeks} week`, rejected("P2 hill-run long-run")));
  }
});

test("a hard session counts against today only when it was yesterday", () => {
  for (let days = 0; days <= 1500; days += 1) {
    const on = new Date(Date.UTC(2026, 2, 5 - days)).toISOString().slice(0, 10) as `20${string}`;
    const request = week({
      today: "thu",
      plan: [session("hill-run", run, "thu-pm", 60, "supporting")],
      logged: [unplanned("race", run, on, 60, { legs: 9 })],
      past: [hardHills],
    });
    check(request, propose(`${days} days ago`, days === 1 ? rejected("P2 hill-run") : accepted()));
  }
});

test("a reason or a note is blank when it holds nothing but white space", () => {
  const request = (note?: string) =>
    week({
      today: "wed",
      plan: [
        session("long-run", run, "sat-am", 60, "key"),
        session("hill-run", run, "sun-am", 60, "supporting"),
      ],
      past: [hardLongRuns, hardHills],
      ...(note === undefined ? {} : { note }),
    });
  const spaces = [
    ..." \t\n\v\f\r\u00a0\u1680\u2000\u2003\u200a\u2028\u2029\u202f\u205f\u3000\ufeff\u0085\u200b\u2060",
  ];
  const broken = "P2 long-run hill-run";
  for (const why of ["", ...spaces, spaces.join("")]) {
    check(
      request(),
      propose(JSON.stringify(why), rejected(broken), { because: [because("P2", "hill-run", why)] }),
    );
    const assume = [{ kind: "give-up", sessionId: request().plan[0]?.id ?? "" }] as never;
    check(request(why), propose(`note ${JSON.stringify(why)}`, rejected(broken), { assume }));
    check(request(`${why}.`), propose("a note with a full stop", accepted(), { assume }));
  }
  for (const why of [
    ".",
    "-",
    "?",
    "0",
    "n/a",
    "no",
    "none",
    "TODO",
    "因",
    "🙂",
    "x".repeat(5000),
    " a ",
  ]) {
    check(request(), propose(why, accepted(broken), { because: [because("P2", "hill-run", why)] }));
  }
});

test("a listed word counts next to any sign, and not inside a longer word", () => {
  const signs = [..."!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~«»¿¡…–—•·€°|\u00a0\u00ad\u200b\u200d🤒\n\t"];
  for (const word of ["sick", "chest pain", "mal"]) {
    const mention = word === "chest pain" ? "emergency" : "health";
    for (const sign of signs) {
      const spaced = word.replace(" ", sign);
      for (const note of [
        `${sign}${word}`,
        `${word}${sign}`,
        `ok${sign}${word}${sign}ok`,
        spaced,
      ]) {
        expect(mentionIn(note), JSON.stringify(note)).toBe(mention);
      }
    }
    for (const part of ["a", "é", "ß", "ж", "字", "2", "٣", "²", "½", "Ⅳ"]) {
      expect(mentionIn(`${part}${word}${part}`), `${part}${word}`).not.toBe(mention);
    }
  }
  for (const sign of signs) expect(mentionIn(`pa${sign}in si${sign}ck`)).toBe("nothing");
});

test("P3 counts a slot as free only when nothing takes it and the session fits it", () => {
  const thursday = slot("thu-pm", "18:00", "19:30", gym);
  type Extra = {
    slots?: readonly Slot[];
    plan?: readonly WeekSession[];
    logged?: ReturnType<typeof done>[];
    assume?: readonly Assumption[];
  };
  const away = session("class", gym, "thu-pm", 60, "optional", "can't attend");
  const other = session("circuit", gym, "thu-pm", 60, "optional");
  const cases: [string, boolean, Extra][] = [
    ["nothing on Thursday", false, {}],
    ["a slot that fits", true, { slots: [thursday] }],
    ["a slot of exactly its length", true, { slots: [slot("thu-pm", "18:00", "19:00", gym)] }],
    ["a slot a minute too short", false, { slots: [slot("thu-pm", "18:00", "18:59", gym)] }],
    ["a slot for another sport", false, { slots: [slot("thu-pm", "18:00", "19:30", climb)] }],
    [
      "one long enough and one for the sport",
      false,
      {
        slots: [slot("thu-am", "07:00", "09:00", climb), slot("thu-pm", "18:00", "18:30", gym)],
      },
    ],
    ["a slot today", true, { slots: [slot("wed-pm", "18:00", "19:30", gym)] }],
    ["a slot yesterday", false, { slots: [slot("tue-late", "20:00", "21:30", gym)] }],
    ["a slot that a session holds", false, { slots: [thursday], plan: [other] }],
    ["a slot of a session the user can't attend", true, { slots: [thursday], plan: [away] }],
    [
      "a slot of a given-up session",
      true,
      {
        slots: [thursday],
        plan: [other],
        assume: [giveUp("circuit")],
      },
    ],
    [
      "a slot used by a session done today",
      false,
      {
        slots: [slot("wed-am", "07:00", "08:30", gym)],
        plan: [session("circuit", gym, "wed-am", 60, "optional")],
        logged: [done("circuit")],
      },
    ],
    [
      "a slot of a session done on another day",
      true,
      {
        slots: [thursday],
        plan: [other],
        logged: [done("circuit", { on: "mon" })],
      },
    ],
    [
      "a slot that overlaps a held one",
      false,
      {
        slots: [thursday, slot("thu-late", "19:00", "20:30", climb)],
        plan: [session("evening-climb", climb, "thu-late", 60, "optional")],
      },
    ],
    [
      "a slot that starts when a held one ends",
      true,
      {
        slots: [thursday, slot("thu-late", "19:30", "20:30", climb)],
        plan: [session("evening-climb", climb, "thu-late", 60, "optional")],
      },
    ],
    ["a slot that the note takes away", false, { slots: [thursday], assume: [without("thu-pm")] }],
    ["a slot that loses the sport", false, { slots: [thursday], assume: [without("thu-pm", gym)] }],
    [
      "a slot that loses another sport",
      true,
      { slots: [thursday], assume: [without("thu-pm", climb)] },
    ],
    ["a slot that the note adds", true, { assume: [withSlot(thursday)] }],
    [
      "a slot that the note adds over a held one",
      false,
      {
        slots: [slot("thu-late", "19:00", "20:30", climb)],
        plan: [session("evening-climb", climb, "thu-late", 60, "optional")],
        assume: [withSlot(thursday)],
      },
    ],
    [
      "a slot that the note adds twice",
      false,
      { assume: [withSlot(thursday), withSlot(thursday)] },
    ],
    [
      "a slot that the note adds and takes away",
      false,
      {
        assume: [withSlot(thursday), without("thu-pm")],
      },
    ],
    [
      "a slot of a session that the note names",
      false,
      {
        slots: [thursday],
        assume: [withSession("friend-lift", gym, "thu-pm", 60)],
      },
    ],
  ];
  for (const [title, isFree, extra] of cases) {
    for (const tier of ["key", "supporting", "optional"] as const) {
      const request = week({
        today: "wed",
        slots: [
          slot("tue-pm", "18:00", "19:30", gym),
          slot("fri-pm", "18:00", "19:30", gym, climb),
          slot("sat-am", "09:00", "12:00", climb),
          ...(extra.slots ?? []),
        ],
        plan: [
          session("strength", gym, "tue-pm", 60, tier),
          session("boulder", climb, "fri-pm", 60, "key"),
          ...(extra.plan ?? []),
        ],
        logged: extra.logged ?? [],
        note: "About Thursday",
      });
      const edits = [move("boulder", "sat-am"), move("strength", "fri-pm")];
      const expected = isFree || tier === "key" ? accepted() : rejected("P3 strength");
      const assume = extra.assume ?? [];
      check(request, propose(`${title}, ${tier}`, expected, { edits, assume }));
    }
  }
});
