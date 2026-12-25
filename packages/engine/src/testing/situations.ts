import type { Proposal, ReplanRequest } from "../index.ts";
import {
  accepted,
  because,
  climb,
  done,
  drop,
  first,
  gym,
  move,
  propose,
  run,
  session,
  slot,
  substitute,
  unplanned,
  week,
  without,
  withSession,
  withSlot,
} from "../scenarios/build.ts";
import { SCENARIOS } from "../scenarios/index.ts";

/** A proposal for a week, whose verdict something that has nothing to do with it may not change. */
export type Situation = {
  readonly title: string;
  readonly request: ReplanRequest;
  readonly proposal: Proposal;
};

export const NOTE = "About this week";
const legs = (rating: number) => [{ legs: rating }, { legs: rating }, { legs: rating }];

function situationsOf(
  title: string,
  request: ReplanRequest,
  ...parts: NonNullable<Parameters<typeof propose>[2]>[]
): Situation[] {
  return parts.map((each, index) => {
    return {
      title: `${title}, ${index}`,
      request,
      proposal: propose("", accepted(), each).proposal,
    };
  });
}

/** One gym session and one run on Saturday, so many hours apart, with either one first. */
const sameDay = (["12:00", "13:00", "16:00", "17:00"] as const).flatMap((start) =>
  [true, false].flatMap((isGymFirst) => {
    const [early, late] = isGymFirst ? [gym, run] : [run, gym];
    const request = week({
      today: "fri",
      slots: [
        slot("sat-am", "09:00", "10:00", early),
        slot("sat-pm", start, "18:00", late),
        slot("sun-am", "09:00", "10:00", climb),
      ],
      plan: [
        session("early", early, "sat-am", 60, "optional"),
        session("late", late, "sat-pm", 60, "key"),
      ],
      note: NOTE,
    });
    return situationsOf(
      `gym ${isGymFirst ? "first" : "last"}, until ${start}`,
      request,
      {},
      { assume: [first("strength", "sat")] },
      { assume: [first("endurance", "sat")] },
      { because: [because("P1", "late")] },
    );
  }),
);

/** A missed session that moves to a slot that another session leaves, with no other slot free. */
const fullWeek = (["key", "supporting", "optional"] as const).flatMap((tier) => {
  const request = week({
    today: "fri",
    slots: [
      slot("tue-pm", "18:00", "19:00", gym),
      slot("sat-am", "09:00", "11:00", run, gym),
      slot("sun-am", "09:00", "11:00", run),
    ],
    plan: [
      session("missed", gym, "tue-pm", 60, tier),
      session("held", run, "sat-am", 60, "supporting"),
    ],
    note: NOTE,
  });
  const edits = [move("missed", "sat-am"), move("held", "sun-am")];
  return situationsOf(
    `a full week and a ${tier} session`,
    request,
    { edits },
    { edits, because: [because("P3", "missed")] },
    { edits: [move("missed", "sat-am"), drop("held")] },
    { edits, assume: [withSlot(slot("sun-pm", "15:00", "16:00", gym))] },
  );
});

/** Two hard days, one of them carried out or known only from the history. */
const hardDays = ([undefined, 9, 3] as const).flatMap((rating) => {
  const request = week({
    today: "sat",
    slots: [slot("sat-am", "09:00", "11:00", run), slot("sun-am", "09:00", "11:00", run)],
    plan: [
      session("hill-run", run, "sat-am", 60, "key"),
      session("long-run", run, "sun-am", 60, "optional"),
    ],
    logged: rating === undefined ? [] : [done("hill-run", { legs: rating })],
    past: [
      { type: "hill run", sport: run, tier: "key", ratings: legs(8) },
      { type: "other", sport: run, tier: "optional", ratings: legs(7) },
    ],
    note: NOTE,
  });
  return situationsOf(
    `two days, ${rating ?? "no"} rating`,
    request,
    {},
    { because: [because("P2", "long-run")] },
    { edits: [drop("long-run")] },
  );
});

/** A key session that is dropped while an optional one of the sport stays, or is named by the note. */
const lostKey = ([undefined, "fixed", "can't attend"] as const).flatMap((mark) => {
  const request = week({
    today: "wed",
    slots: [
      slot("fri-am", "09:00", "11:00", run),
      slot("sat-am", "09:00", "11:00", run, gym),
      slot("sun-am", "09:00", "11:00", run),
    ],
    plan: [
      session("long-run", run, "fri-am", 90, "key", mark),
      session("easy-run", run, "sat-am", 45, "optional"),
    ],
    logged: [(plan, id) => unplanned("easy run", run, "tue", 45)(plan, id)],
    note: NOTE,
  });
  return situationsOf(
    `a dropped key session, ${mark ?? "not fixed"}`,
    request,
    { edits: [drop("long-run")] },
    { edits: [drop("long-run"), drop("easy-run")] },
    { edits: [substitute("long-run", "sun-am")] },
    { edits: [move("long-run", "sat-am"), drop("easy-run")] },
    { assume: [withSession("easy-run-2", run, "sun-am", 45, "minutes", "sessionType")] },
  );
});

/** A session that the note names, in a slot longer than it is, hours away from a planned one. */
const joining = ([gym, run] as const).flatMap((sport) => {
  const other = sport === gym ? run : gym;
  const request = week({
    today: "fri",
    slots: [
      slot("sat-am", "08:00", "11:00", sport),
      slot("sat-pm", "13:00", "15:00", other),
      slot("sun-am", "08:00", "11:00", sport),
    ],
    plan: [session("own", other, "sat-pm", 60, "supporting")],
    logged: [unplanned("extra", sport, "tue", 60), unplanned("extra", sport, "wed", 90)],
    note: NOTE,
  });
  const both = ["minutes", "sessionType"] as const;
  return situationsOf(
    `a named ${sport.sport} session`,
    request,
    { assume: [withSession("extra", sport, "sat-am", 60)] },
    { assume: [withSession("extra", sport, "sat-am", 60, ...both)] },
    { assume: [withSession("extra", sport, "sat-am", 90, "minutes"), first("strength", "sat")] },
    {
      assume: [withSession("extra", sport, "sun-am", 60, ...both)],
      because: [because("P1", "own")],
    },
  );
});

/** Three sessions that trade slots in a ring, and a slot that loses one of its sports. */
const trades = ([undefined, "fixed"] as const).flatMap((mark) => {
  const request = week({
    today: "thu",
    slots: [
      slot("fri-am", "09:00", "10:00", run, gym),
      slot("sat-am", "09:00", "10:00", run, gym),
      slot("sun-am", "09:00", "10:00", run, gym, climb),
    ],
    plan: [
      session("one", run, "fri-am", 60, "key"),
      session("two", gym, "sat-am", 60, "supporting"),
      session("three", run, "sun-am", 60, "optional", mark),
    ],
    note: NOTE,
  });
  return situationsOf(
    `three slots in a ring, ${mark ?? "none"} fixed`,
    request,
    { edits: [move("one", "sat-am"), move("two", "sun-am"), move("three", "fri-am")] },
    { edits: [move("one", "sun-am"), move("three", "fri-am")] },
    { edits: [move("one", "sat-am"), drop("two")], assume: [without("sat-am", gym)] },
    { edits: [move("one", "sat-am"), move("two", "fri-am")], assume: [without("fri-am", run)] },
    { assume: [without("sun-am", climb, gym)] },
    { assume: [without("sun-am", run), without("sat-am", run)] },
  );
});

/** Every scenario, and more weeks that P1, P2, P3, or L4 decides. */
export const SITUATIONS: readonly Situation[] = [
  ...SCENARIOS.flatMap(({ id, request, cases }) =>
    cases.map(({ title, proposal }) => ({ title: `${id}, ${title}`, request, proposal })),
  ),
  ...sameDay,
  ...fullWeek,
  ...hardDays,
  ...lostKey,
  ...trades,
  ...joining,
];
