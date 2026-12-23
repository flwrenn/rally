import { expect, test } from "vitest";
import {
  type Assumption,
  type CalendarDate,
  checkProposal,
  type LoggedSession,
  type PlannedSession,
  type Proposal,
  type ReplanRequest,
  type SessionSport,
  type Slot,
  TIERS,
  type WeekSession,
} from "../index.ts";
import {
  accepted,
  because,
  bringing,
  done,
  drop,
  giveUp,
  gym,
  move,
  named,
  propose,
  rejected,
  run,
  session,
  sessionId,
  skip,
  slot,
  unplanned,
  week,
  without,
  withSession,
  withSlot,
} from "../scenarios/build.ts";
import { check } from "./check.ts";
import { compare } from "./compare.ts";
import { NOTE, SITUATIONS } from "./situations.ts";
import { verdictText } from "./verdict-text.ts";

// Every length and start of a slot, and lists that are longer than any week needs.

const LAST_MINUTE = 1439;

function clock(minute: number): string {
  const [hours, minutes] = [Math.floor(minute / 60), minute % 60];
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

test("a session of any length fits a slot of that length and not one a minute shorter", () => {
  for (let length = 1; length <= LAST_MINUTE; length += 1) {
    for (const start of new Set([0, (LAST_MINUTE - length) >> 1, LAST_MINUTE - length])) {
      const fitting = (minutes: number) =>
        week({
          today: "wed",
          slots: [slot("sat-one", clock(start), clock(start + length), run)],
          plan: [session("jog", run, "sat-one", minutes, "key")],
        });
      const title = `${length} minutes from ${clock(start)}`;
      check(fitting(length), propose(title, accepted()));
      check(fitting(length + 1), propose(`${title}, a minute more`, rejected("L3 jog")));
    }
  }
  for (const minutes of [1440, 1441, 10_000, 2_147_483_647]) {
    const slots = [slot("sat-one", "00:00", "23:59", run)];
    const plan = [session("ultra", run, "sat-one", minutes, "key")];
    check(week({ today: "wed", slots, plan }), propose(`${minutes}`, rejected("L3 ultra")));
  }
});

test("P1 allows 3 to 6 hours from any minute of the day, after a session of any length", () => {
  const pair = (early: SessionSport, start: number, minutes: number, next: number) => {
    const late = early === gym ? run : gym;
    return week({
      today: "sat",
      slots: [
        slot("sat-one", clock(start), clock(start + 1), early),
        slot("sat-two", clock(next), clock(next + 1), late),
      ],
      plan: [
        session("early", early, "sat-one", 1, "key"),
        session("late", late, "sat-two", 1, "key"),
      ],
      logged: minutes === 1 ? [] : [done("early", { minutes })],
    });
  };
  for (const early of [gym, run]) {
    const broken = rejected(early === gym ? "P1 early late" : "P1 late early");
    const brokenLate = rejected("P1 late");
    const judge = (start: number, minutes: number) => {
      for (const gap of [0, 1, 179, 180, 181, 359, 360, 361, 719, 720]) {
        const next = start + minutes + gap;
        if (next >= LAST_MINUTE) continue;
        const wrong = minutes === 1 ? broken : brokenLate;
        const expected = gap >= 180 && gap <= 360 ? accepted() : wrong;
        const title = `${minutes} minutes from ${clock(start)}, then ${gap}`;
        check(pair(early, start, minutes, next), propose(title, expected));
      }
    };
    // A session that ran past midnight leaves no gap at all.
    for (const minutes of [1_440, 1_441, 1_620, 2_880, 10_000, 1_000_000, 2_147_483_647]) {
      check(pair(early, 0, minutes, 720), propose(`${minutes} minutes`, brokenLate));
    }
    for (let start = 0; start < LAST_MINUTE - 1; start += 1) judge(start, 1);
    for (let minutes = 2; minutes < LAST_MINUTE; minutes += 1) judge(0, minutes);
  }
});

test("an average over any number of ratings", () => {
  for (let count = 0; count <= 70; count += 1) {
    for (const odd of [[], [0], [6], [8], [6, 8], [10, 4], [10, 3], [9, 4]]) {
      const numbers = [...Array<number>(Math.max(0, count - odd.length)).fill(7), ...odd];
      for (const all of [numbers, [...numbers].reverse()]) {
        for (const type of ["hill run", "other run"]) {
          const ratings = all.map((legs) => ({ legs }));
          const request = week({
            today: "mon",
            plan: [session("hill-run", run, "tue-pm", 60, "key")],
            logged: [unplanned("race", run, "mon", 60, { legs: 9 })],
            past: [{ type, sport: run, tier: "key", ratings }],
          });
          const sum = all.reduce((total, each) => total + each, 0);
          const isHigh = all.length >= 3 && sum >= 7 * all.length;
          const title = `${type}, ${all.join(" ")}`;
          check(request, propose(title, isHigh ? rejected("P2 hill-run") : accepted()));
        }
      }
    }
  }
});

test("an average a hair under 7 is not high, however many ratings it takes", () => {
  for (const count of [19, 20, 21, 100, 199, 200, 201, 400]) {
    for (const [odd, isHigh] of [
      [6, false],
      [7, true],
    ] as const) {
      const ratings = Array.from({ length: count }, (_, index) => ({
        legs: index === 0 ? odd : 7,
      }));
      const [first] = week({
        today: "mon",
        plan: [],
        past: [{ type: "hill run", sport: run, ratings: ratings.slice(0, 1) }],
      }).logged;
      const request = week({
        today: "mon",
        plan: [session("hill-run", run, "tue-pm", 60, "key")],
        logged: [unplanned("race", run, "mon", 60, { legs: 9 })],
      });
      if (first === undefined) throw new Error("no logged session");
      const history = ratings.map((each, index) => {
        return {
          ...first,
          id: `past-${index}` as typeof first.id,
          ratings: { legs: each.legs as 7 },
        };
      });
      const logged = [...request.logged, ...(history as unknown as typeof request.logged)];
      const title = `${count} ratings, one of them ${odd}`;
      const expected = isHigh ? rejected("P2 hill-run") : accepted();
      check({ ...request, logged }, propose(title, expected));
    }
  }
});

type Asked = { request: ReplanRequest; proposal: Proposal };
type Put = <T>(own: readonly T[], added: readonly T[]) => T[];

/** A sport that no scenario has. */
const quidditch = named("quidditch");

/** Makes `count` of something, each with its own number. */
function many<T>(count: number, make: (index: number) => T): T[] {
  return Array.from({ length: count }, (_, index) => make(index));
}

/** A slot of a minute, at an hour of the night that no scenario uses. */
const nightSlot = (index: number): Slot =>
  slot(`sun-n${index}`, clock(120 + index), clock(121 + index), quidditch);
const nightSession = (index: number): WeekSession =>
  session(`x-${index}`, quidditch, `sun-n${index}`, 1, TIERS[index % 3] ?? "key");
const oldLog = (index: number): LoggedSession => {
  const date = new Date(Date.UTC(2025, 10, 30 - index)).toISOString().slice(0, 10);
  return unplanned("match", quidditch, date as "2025-11-30", 60)([], `old-${index}`);
};
const oldPlan = (index: number): PlannedSession => {
  const { slotId: _slot, fixed: _fixed, ...plan } = nightSession(index);
  return { ...plan, id: sessionId(`old-plan-${index}`) };
};

function assuming({ request, proposal }: Asked, put: Put, added: readonly Assumption[]): Asked {
  return { request, proposal: { ...proposal, assumptions: put(proposal.assumptions, added) } };
}

function withNights({ request, proposal }: Asked, put: Put, count: number): Asked {
  const slots = put(request.slots, many(count, nightSlot));
  return { request: { ...request, slots }, proposal };
}

function withPlan(asked: Asked, put: Put, count: number): Asked {
  const { request, proposal } = withNights(asked, put, count);
  return { request: { ...request, plan: put(request.plan, many(count, nightSession)) }, proposal };
}

const LONGER: Record<string, (asked: Asked, put: Put, count: number) => Asked> = {
  slots: withNights,
  removedSlots: (asked, put, count) =>
    assuming(
      withNights(asked, put, count),
      put,
      many(count, (index) => without(`sun-n${index}`)),
    ),
  plan: withPlan,
  dropped: (asked, put, count) => {
    const { request, proposal } = withPlan(asked, put, count);
    const drops = many(count, (index) => drop(`x-${index}`));
    return { request, proposal: { ...proposal, edits: put(proposal.edits, drops) } };
  },
  moved: (asked, put, count) => {
    const { request, proposal } = withPlan(asked, put, count);
    const moves = many(count, (index) => move(`x-${index}`, `sun-n${index}`));
    return { request, proposal: { ...proposal, edits: put(proposal.edits, moves) } };
  },
  givenUp: (asked, put, count) =>
    assuming(
      withPlan(asked, put, count),
      put,
      many(count, (index) => giveUp(`x-${index}`)),
    ),
  carriedOut: (asked, put, count) => {
    const { request, proposal } = withPlan(asked, put, count);
    const logs = many(count, (index) =>
      done(`x-${index}`, { on: "mon" })([nightSession(index)], `x-log-${index}`),
    );
    return { request: { ...request, logged: put(request.logged, logs) }, proposal };
  },
  logged: ({ request, proposal }, put, count) => ({
    request: { ...request, logged: put(request.logged, many(count, oldLog)) },
    proposal,
  }),
  earlierPlan: ({ request, proposal }, put, count) => ({
    request: { ...request, earlierPlan: put(request.earlierPlan, many(count, oldPlan)) },
    proposal,
  }),
  unknownNames: (asked, put, count) =>
    assuming(
      asked,
      put,
      many(count, (index) => {
        const name = `no-${index}`;
        return [giveUp(name), without(name), skip(name)][index % 3] ?? giveUp(name);
      }),
    ),
  orders: (asked, put, count) =>
    assuming(
      asked,
      put,
      many(count, (index) => {
        const date = new Date(Date.UTC(2026, 3, 1 + index)).toISOString().slice(0, 10);
        const first = index % 2 ? "strength" : "endurance";
        return { kind: "order", date: date as CalendarDate, first };
      }),
    ),
  addedSlots: (asked, put, count) =>
    assuming(
      asked,
      put,
      many(count, (index) => withSlot(nightSlot(index))),
    ),
  addedSessions: (asked, put, count) =>
    assuming(
      asked,
      put,
      many(count, (index) => {
        // One sport each, because the note adds no second session of a sport to a day.
        const sport = named(`sport ${index}`);
        const own = { ...nightSlot(index), sports: [sport] };
        return bringing(own, withSession(`n-${index}`, sport, `sun-n${index}`, 1));
      }),
    ),
  addedToOneDay: (asked, put, count) =>
    assuming(
      withNights(asked, put, count),
      put,
      many(count, (index) => withSession(`n-${index}`, quidditch, `sun-n${index}`, 1)),
    ),
  skipped: (asked, put, count) =>
    assuming(
      withPlan(asked, put, count),
      put,
      many(count, (index) => skip(`x-${index}`)),
    ),
  reasons: ({ request, proposal }, put, count) => {
    const reasons = many(count, (index) =>
      because((["P1", "P2", "P3"] as const)[index % 3] ?? "P1", `no-${index}`),
    );
    return { request, proposal: { ...proposal, exceptions: put(proposal.exceptions, reasons) } };
  },
  sports: ({ request, proposal }, put, count) => {
    const more = many(count, (index) => named(`sport ${index}`));
    const slots = request.slots.map((each) => ({ ...each, sports: put(each.sports, more) }));
    return { request: { ...request, slots }, proposal };
  },
  removedSports: ({ request, proposal }, put, count) => {
    const more = many(count, (index) => named(`sport ${index}`));
    const assumptions = proposal.assumptions.map(
      (each): Assumption =>
        each.kind === "remove-slot" && each.sports
          ? { ...each, sports: put(each.sports, more) }
          : each,
    );
    return { request, proposal: { ...proposal, assumptions } };
  },
};

/** Where the added ones go. Between two of its own, they end up a round number apart. */
const PLACES: Record<string, Put> = {
  before: (own, added) => [...added, ...own],
  "after the first": (own, added) => [...own.slice(0, 1), ...added, ...own.slice(1)],
  "in the middle": (own, added) => {
    const middle = own.length >> 1;
    return [...own.slice(0, middle), ...added, ...own.slice(middle)];
  },
  "before the last": (own, added) => [...own.slice(0, -1), ...added, ...own.slice(-1)],
  after: (own, added) => [...own, ...added],
};

/** Lists that a rule reads, however little they have to do with the rest of the week. */
const JUDGED = ["dropped", "moved", "addedSessions", "addedToOneDay", "skipped"];

test("any list can be long, wherever the parts that matter stand in it", () => {
  for (const [index, { title, request, proposal }] of SITUATIONS.entries()) {
    const asked = { request: { ...request, note: request.note ?? NOTE }, proposal };
    compare(asked.request, proposal, () => title);
    const wanted = verdictText(checkProposal(asked.request, proposal));
    for (const [at, [list, lengthen]] of Object.entries(LONGER).entries()) {
      for (const [turn, [place, put]] of Object.entries(PLACES).entries()) {
        // Each week tries the longest lists in one place only, because they take the most time.
        const isLongest = (index + turn) % 5 === 0;
        if (!isLongest && (index + turn + at) % 2 === 0) continue;
        const counts = isLongest ? [9, 31, 63, ...((index + at) % 3 === 0 ? [255] : [])] : [31];
        for (const count of counts) {
          const long = lengthen(asked, put, count);
          const name = `${title}, ${count} ${list} ${place}`;
          if (JUDGED.includes(list)) {
            if (count < 63) compare(long.request, long.proposal, () => name);
            continue;
          }
          const said = verdictText(checkProposal(long.request, long.proposal));
          if (said !== wanted) expect(said, name).toBe(wanted);
        }
      }
    }
  }
});

test("a crowd of sessions, edits, orders, and reasons that all matter", () => {
  const crowd = (count: number) => {
    const names = many(count, (index) => `s-${index}`);
    const slots = [
      slot("fri-one", "09:00", "10:00", run, gym),
      slot("fri-late", "20:00", "21:00", run, gym),
      slot("sat-one", "09:00", "10:00", run, gym),
      slot("sat-late", "14:00", "15:00", run, gym),
      ...many(count, (index) => {
        return slot(`sun-${index}`, clock(index * 30), clock(index * 30 + 30), run, gym);
      }),
    ];
    const places = ["fri-one", "fri-late", "sat-one", "sat-late"] as const;
    const plan = names.map((name, index) => {
      const at = places[index % 4] ?? "fri-one";
      return session(name, index % 3 === 0 ? gym : run, at, 30, TIERS[index % 3] ?? "key");
    });
    const high = { legs: 9 };
    const past = names.map((name) => {
      const type = session(name, run, "fri-one", 1, "key").sessionType;
      return { type, sport: run, tier: "key", ratings: [high, high, high] } as const;
    });
    return { names, request: week({ today: "thu", slots, plan, past, note: NOTE }) };
  };
  for (let count = 1; count <= 40; count += 1) {
    const { names, request } = crowd(count);
    const alone = names.map((name, index) => move(name, `sun-${index}`));
    const reasons = (["P1", "P2", "P3"] as const).flatMap((rule) =>
      names.map((name) => because(rule, name)),
    );
    const orders = many(count, (index): Assumption => {
      const date = (index % 2 ? "2026-03-06" : "2026-03-07") as CalendarDate;
      return { kind: "order", date, first: index % 5 === 4 ? "endurance" : "strength" };
    });
    const added = names.map((_, index) => withSession(`n-${index}`, run, `sun-${index}`, 30));
    const parts: NonNullable<Parameters<typeof propose>[2]>[] = [
      {},
      { because: reasons },
      { because: reasons.slice(0, -1) },
      { edits: alone },
      { edits: alone, because: reasons },
      { edits: alone, lighter: true },
      { edits: alone.slice(1), because: reasons },
      { edits: names.map((name) => drop(name)) },
      { edits: names.slice(0, -1).map((name) => drop(name)) },
      { edits: names.map((name) => move(name, "sat-one")) },
      { edits: [...names.slice(1).map((name) => drop(name)), move("s-0", "sat-one")] },
      { assume: orders },
      { assume: added },
      { assume: [...added, ...names.map((name) => giveUp(name))] },
      { assume: names.map((name) => giveUp(name)), edits: [drop("s-0")] },
      { assume: names.map((name) => skip(name)), edits: alone },
    ];
    for (const [index, each] of parts.entries()) {
      const { proposal } = propose("", accepted(), each);
      compare(request, proposal, () => `${count} sessions, proposal ${index}`);
    }
  }
});
