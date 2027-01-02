import { test } from "vitest";
import {
  type Assumption,
  checkProposal,
  type Edit,
  type NamedSession,
  TIERS,
  type WeekSession,
} from "../index.ts";
import {
  accepted,
  because,
  bringing,
  climb,
  done,
  drop,
  first,
  giveUp,
  gym,
  move,
  named,
  type Past,
  propose,
  run,
  session,
  sessionId,
  skip,
  slot,
  substitute,
  unplanned,
  week,
  without,
  withSession,
  withSlot,
} from "../scenarios/build.ts";
import { compare } from "./compare.ts";

// Small worlds for the rules that a random week seldom reaches, tried in full.

type Parts = NonNullable<Parameters<typeof propose>[2]>;
type Log = ReturnType<typeof done>;

function judge(request: ReturnType<typeof week>, parts: Parts, of: unknown): void {
  compare(request, propose("", accepted(), parts).proposal, () => JSON.stringify({ of, parts }));
}

const ratings = (area: "legs" | "breathing" | "upperBody", ...numbers: number[]) =>
  numbers.map((rating) => ({ [area]: rating }));

test("P2: three days in a row, with any history, state, and edit", () => {
  const past = [
    { type: "hard", sport: run, tier: "key", ratings: ratings("legs", 9, 9, 9) },
    { type: "just", sport: run, tier: "supporting", ratings: ratings("legs", 7, 7, 7) },
    { type: "almost", sport: run, tier: "supporting", ratings: ratings("legs", 7, 7, 6) },
    { type: "winded", sport: run, tier: "optional", ratings: ratings("breathing", 8, 8, 8) },
    { type: "rare", sport: run, tier: "optional", ratings: ratings("legs", 10, 10) },
  ] as const;
  const kinds = [
    ["hard", "optional"],
    ["just", "supporting"],
    ["almost", "supporting"],
    ["winded", "key"],
    ["rare", "key"],
    ["unknown", "supporting"],
  ] as const;
  const logs: ((name: string) => Log[])[] = [
    () => [],
    (name) => [done(name)],
    (name) => [done(name, { legs: 8 })],
    (name) => [done(name, { legs: 2, breathing: 9 })],
    (name) => [done(name, { on: "thu", legs: 9 })],
  ];
  const edits: ((name: string) => Edit[])[] = [
    () => [],
    (name) => [drop(name)],
    (name) => [move(name, "wed-free")],
  ];
  const slots = [
    slot("wed-free", "18:00", "20:00", run),
    slot("fri-one", "09:00", "11:00", run),
    slot("sat-two", "09:00", "11:00", run),
    slot("sun-three", "09:00", "11:00", run),
  ];
  for (const today of ["wed", "fri", "sat"] as const) {
    for (const one of kinds) {
      for (const two of kinds) {
        for (const three of kinds) {
          const plan = (
            [
              ["one", "fri-one", one],
              ["two", "sat-two", two],
              ["three", "sun-three", three],
            ] as const
          ).map(([name, at, [type, tier]]) => ({
            ...session(name, run, at, 60, tier),
            sessionType: session(type, run, at, 60, tier).sessionType,
          }));
          for (const log of today === "wed" ? logs.slice(0, 1) : logs) {
            const request = week({ today, slots, plan, logged: log("one").slice(0, 1), past });
            for (const edit of edits) {
              for (const name of ["one", "two", "three"]) {
                for (const reason of [[], ["one"], ["two"], ["one", "three"]]) {
                  const reasons = reason.map((each) => because("P2", each));
                  judge(
                    request,
                    { edits: edit(name), because: reasons },
                    { today, one, two, three },
                  );
                }
              }
            }
          }
        }
      }
    }
  }
});

test("P3: a missed session in a week that is full but for one slot", () => {
  const base = [
    slot("mon-own", "18:00", "20:00", run, gym),
    slot("sat-held", "09:00", "11:00", run, gym),
    slot("sun-run", "09:00", "11:00", run),
  ];
  const spares = [
    [],
    [slot("fri-spare", "09:00", "10:00", gym)],
    [slot("fri-spare", "09:00", "09:59", gym)],
    [slot("fri-spare", "09:00", "10:00", climb)],
    [slot("fri-spare", "09:00", "10:00", run)],
    [slot("tue-spare", "09:00", "11:00", gym)],
    [slot("wed-spare", "09:00", "11:00", gym)],
    [slot("sat-spare", "10:59", "12:00", gym)],
    [slot("sat-spare", "11:00", "12:00", gym)],
    [slot("sat-spare", "08:00", "09:00", gym)],
    [slot("sat-spare", "08:00", "12:00", gym)],
    [slot("sun-spare", "10:30", "12:00", gym)],
    [slot("sun-spare", "09:00", "11:00", gym)],
    [slot("fri-spare", "09:00", "09:30", gym), slot("fri-other", "09:00", "10:30", gym)],
  ];
  const spareSlots = spares.flat();
  const notes: Assumption[][] = [
    [],
    ...spareSlots.slice(0, 7).map((added) => [withSlot(added)]),
    ...spareSlots.slice(0, 3).map((added) => [withSlot(added), withSlot(added)]),
    [without("fri-spare")],
    [without("fri-spare", gym)],
    [without("fri-spare", run)],
    [without("sat-spare")],
    [without("sun-spare", gym)],
    [without("sat-held")],
    [giveUp("held")],
    [giveUp("missed")],
    [skip("held")],
    [bringing(slot("fri-new", "09:00", "10:00", gym), withSession("extra", gym, "fri-new", 60))],
    [withSession("extra", gym, "fri-spare", 45)],
    [withSession("extra", run, "sun-run", 45)],
    [first("strength", "sat")],
  ];
  for (const spare of spares) {
    for (const [tier, heldTier] of TIERS.flatMap((a) => TIERS.map((b) => [a, b] as const))) {
      for (const mark of [undefined, "fixed", "can't attend"] as const) {
        for (const isDone of [false, true]) {
          const request = week({
            today: "wed",
            slots: [...base, ...spare],
            plan: [
              session("missed", gym, "mon-own", 60, tier),
              session("held", run, "sat-held", 60, heldTier, mark),
            ],
            logged: isDone ? [done("held", { on: "tue" })] : [],
            note: "About this week",
          });
          for (const assume of notes) {
            const place = move("missed", "sat-held");
            const editLists = [
              [place, mark ? substitute("held", "sun-run") : move("held", "sun-run")],
              [place],
              [place, drop("held")],
              [move("missed", "fri-spare")],
              [],
            ];
            for (const edits of editLists) {
              for (const reasons of [[], [because("P3", "missed")], [because("P3", "held")]]) {
                judge(
                  request,
                  { edits, assume, because: reasons },
                  { spare, tier, heldTier, mark },
                );
              }
            }
          }
        }
      }
    }
  }
});

test("L4: a dropped key session, with every session that could be kept in its place", () => {
  const slots = [
    slot("mon-am", "09:00", "11:00", run, gym),
    slot("tue-am", "09:00", "11:00", run, gym),
    slot("fri-am", "09:00", "11:00", run, gym),
    slot("sat-am", "09:00", "11:00", run, gym),
    slot("sun-am", "09:00", "11:00", gym),
  ];
  const main = [
    session("main", run, "fri-am", 90, "key"),
    session("main", run, "fri-am", 90, "key", "fixed"),
    session("main", run, "fri-am", 90, "key", "can't attend"),
    session("main", run, "mon-am", 90, "key"),
    session("main", run, "fri-am", 90, "supporting"),
    session("main", run, "fri-am", 30, "key"),
  ];
  const others: WeekSession[] = TIERS.flatMap((tier) =>
    ([undefined, "fixed", "can't attend"] as const).flatMap((mark) => [
      session("other", run, "sat-am", 60, tier, mark),
      session("other", gym, "sat-am", 60, tier, mark),
      session("other", run, "tue-am", 60, tier, mark),
    ]),
  );
  const notes: Assumption[][] = [
    [],
    [giveUp("main")],
    [skip("main")],
    [giveUp("other")],
    [without("fri-am")],
    [without("fri-am"), without("sat-am")],
    [without("fri-am", run), without("sat-am", run)],
    [without("fri-am"), without("sat-am"), withSlot(slot("sun-new", "15:00", "17:00", run))],
    [without("fri-am"), without("sat-am"), withSlot(slot("sun-new", "15:00", "16:00", run))],
    [withSession("extra", run, "sun-am", 60)],
    [withSession("extra", run, "sat-am", 60)],
    [withSession("extra", gym, "sun-am", 60)],
  ];
  const asked = main.flatMap((key) =>
    others.flatMap((other) =>
      (["wed", "fri", "sat"] as const).map((today) => ({ key, other, today })),
    ),
  );
  for (const { key, other, today } of asked) {
    for (const logged of [[], [done("main", { on: "tue" })], [done("other", { on: "tue" })]]) {
      const plan = [key, other];
      const request = week({ today, slots, plan, logged, note: "About this week" });
      for (const assume of notes) {
        for (const edits of [
          [drop("main")],
          [drop("main"), drop("other")],
          [drop("main"), move("other", "fri-am")],
          [drop("main"), substitute("other", "fri-am")],
          [move("main", "sat-am"), drop("other")],
          [drop("main"), drop("main")],
        ]) {
          for (const lighter of [false, true]) {
            judge(request, { edits, assume, lighter }, { key, other });
          }
        }
      }
    }
  }
});

test("L1: what a note leaves out comes from any logged session of the sport", () => {
  const entries = [
    ["long", run, 60],
    ["Long", run, 45],
    ["easy", run, 60],
    ["easy", run, 45],
    ["long", gym, 60],
    ["easy", climb, 45],
  ] as const;
  const slots = [slot("sat-am", "09:00", "11:00", run, gym, climb, named("padel"))];
  const fields: NamedSession["fromLogs"][] = [
    [],
    ["minutes"],
    ["sessionType"],
    ["minutes", "sessionType"],
    ["sessionType", "minutes"],
  ];
  for (let chosen = 0; chosen < 2 ** entries.length; chosen += 1) {
    const kept = entries.filter((_, index) => (chosen >> index) % 2 === 1);
    for (const on of ["tue", "2026-01-15", "2024-11-02", "2009-03-04"] as const) {
      const request = week({
        today: "wed",
        slots,
        // Another sport, because the note adds no second session of one to a day.
        plan: [session("planned", named("padel"), "sat-am", 60, "key")],
        logged: kept.map(([type, sport, minutes]) => unplanned(type, sport, on, minutes)),
        note: "About this week",
      });
      for (const sport of [run, gym, climb]) {
        for (const minutes of [45, 60, 75]) {
          for (const from of fields) {
            for (const name of on === "tue" ? ["long", "easy", "planned"] : ["long", "easy"]) {
              const extra = withSession(name, sport, "sat-am", minutes, ...from);
              judge(request, { assume: [extra], edits: [drop("planned")] }, { kept });
              judge(request, { assume: [extra, extra] }, { kept });
            }
          }
        }
      }
    }
  }
});

test("a reason counts only for a rule that is named exactly", () => {
  const request = week({
    today: "wed",
    slots: [slot("sat-am", "09:00", "10:00", gym), slot("sat-pm", "10:00", "11:00", run)],
    plan: [session("lift", gym, "sat-am", 60, "key"), session("jog", run, "sat-pm", 60, "key")],
  });
  const names = [
    "P1",
    "p1",
    " P1",
    "P1 ",
    "P01",
    "P",
    "1",
    "P1,P2",
    "P11",
    "Р1",
    "*",
    "all",
    "",
    "L1",
  ];
  for (const name of names) {
    const rule = name as "P1";
    const { proposal } = propose("", accepted(), { because: [{ ...because("P1", "jog"), rule }] });
    const { kind } = checkProposal(request, proposal);
    if (kind !== (name === "P1" ? "accepted" : "rejected")) throw new Error(`"${name}": ${kind}`);
  }
});

test("a logged session has a tier only from a planned one, and a start only as that one", () => {
  const optional = { type: "other", sport: run, tier: "optional", ratings: ratings("legs", 9, 9) };
  const slots = [
    slot("wed-am", "07:00", "08:00", run),
    slot("wed-pm", "12:00", "13:00", gym),
    slot("thu-am", "07:00", "08:00", run),
  ];
  const ids = ["planned", "extra", "gone", "race", "lift"] as const;
  for (const points of [undefined, ...ids]) {
    for (const own of ["log-x", "log-0", "log-1", ...ids]) {
      const base = week({
        today: "wed",
        slots,
        plan: [
          session("race", run, "wed-am", 60, "key"),
          session("lift", gym, "wed-pm", 60, "key"),
          session("planned", run, "thu-am", 60, "optional"),
        ],
        logged: [done("race", { legs: 9 }), unplanned("jog", run, "wed", 60, { legs: 9 })],
        past: [optional as never],
        note: "About this week",
      });
      const logged = base.logged.map((log, index) => {
        if (index !== 1) return log;
        const named = points === undefined ? {} : { plannedSessionId: sessionId(points) };
        return { ...log, ...named, id: own as string as typeof log.id };
      });
      if (points === "race") logged.shift();
      for (const list of [logged, [...logged].reverse()]) {
        const request = { ...base, logged: list };
        const extra = withSession("extra", run, "thu-am", 60);
        const of = { points, own };
        judge(request, {}, of);
        judge(request, { assume: [extra] }, of);
        judge(request, { assume: [extra], edits: [drop("planned")] }, of);
        judge(request, { assume: [extra, giveUp("planned")] }, of);
        judge(request, { assume: [first("endurance", "wed")] }, of);
      }
    }
  }
});

test("a session that the note names, however much the logs supply, next to one other session", () => {
  const fields: NamedSession["fromLogs"][] = [
    [],
    ["minutes"],
    ["sessionType"],
    ["minutes", "sessionType"],
  ];
  const past = [
    { type: "lift", sport: gym, tier: "optional", ratings: ratings("legs", 9, 9, 9) },
    { type: "jog", sport: run, tier: "optional", ratings: ratings("legs", 9, 9, 9) },
  ] as const;
  for (const [mine, other] of [
    [gym, run],
    [run, gym],
    [run, run],
  ] as const) {
    const [name, otherName] = [mine === gym ? "lift" : "jog", other === gym ? "lift-2" : "jog-2"];
    for (const start of ["12:00", "13:00", "14:00", "16:00", "17:00"] as const) {
      for (const isEarly of [true, false]) {
        for (const tier of TIERS) {
          for (const state of ["ahead", "done", "dropped"] as const) {
            const [early, late] = isEarly ? [mine, other] : [other, mine];
            const request = week({
              today: "sat",
              slots: [
                slot("sat-early", "09:00", "11:30", early),
                slot("sat-late", start, "19:00", late),
                slot("sun-am", "09:00", "11:30", run, gym),
              ],
              plan: [session(otherName, other, isEarly ? "sat-late" : "sat-early", 60, tier)],
              logged: state === "done" ? [done(otherName, { minutes: 90 })] : [],
              past,
              note: "About this weekend",
            });
            for (const from of fields) {
              for (const at of [isEarly ? "sat-early" : "sat-late", "sun-am"]) {
                for (const order of [[], [first("strength", "sat")], [first("endurance", "sat")]]) {
                  // Every logged session of the past lasted 60 minutes, and one of today 90.
                  for (const minutes of [60, 90]) {
                    const assume = [withSession(name, mine, at, minutes, ...from), ...order];
                    const edits = state === "dropped" ? [drop(otherName)] : [];
                    const of = { name, start, isEarly, tier, state };
                    judge(request, { assume, edits }, of);
                    judge(request, { assume, edits, because: [because("P1", name)] }, of);
                    judge(request, { assume, edits, because: [because("P2", otherName)] }, of);
                  }
                }
              }
            }
          }
        }
      }
    }
  }
});

test("L1: the note adds a session to a day, whatever the week has there", () => {
  const slots = [
    slot("tue-own", "09:00", "10:00", run, gym),
    slot("fri-own", "09:00", "10:00", run, gym),
    slot("fri-late", "12:00", "13:00", run, gym),
    slot("fri-short", "15:00", "15:30", run, gym),
    slot("sat-am", "09:00", "10:00", run, gym),
  ];
  const plans: { at: "tue-own" | "fri-own" | "fri-short"; minutes: number }[] = [
    { at: "tue-own", minutes: 60 },
    { at: "fri-own", minutes: 60 },
    { at: "fri-own", minutes: 61 },
    { at: "fri-short", minutes: 60 },
  ];
  const logs: Log[][] = [
    [],
    [done("own", { on: "tue" })],
    [done("own", { on: "wed" })],
    [done("own", { on: "fri" })],
    [unplanned("own", run, "fri", 60)],
  ];
  const notes: Assumption[][] = [
    [],
    [giveUp("own")],
    [skip("own")],
    [without("fri-own")],
    [without("fri-own", run)],
    [without("fri-own"), without("fri-late"), without("sat-am")],
    [without("sat-am"), without("tue-own")],
    [withSession("too", run, "sat-am", 60)],
    [withSession("too", gym, "fri-short", 30)],
    [withSession("too", run, "fri-short", 30)],
    [bringing(slot("fri-new", "18:00", "19:00", run), withSession("too", run, "fri-new", 60))],
    [bringing(slot("fri-new", "18:00", "20:00", gym, run), withSession("too", gym, "fri-new", 60))],
  ];
  const editLists: Edit[][] = [[], [drop("own")], [move("own", "sat-am")]];
  for (const { at, minutes } of plans) {
    for (const mark of [undefined, "fixed", "can't attend"] as const) {
      for (const planned of [run, gym]) {
        for (const logged of logs) {
          for (const today of ["wed", "fri"] as const) {
            // Nothing is logged after the day of the request.
            if (today === "wed" && logged.length > 0 && logs.indexOf(logged) > 2) continue;
            const plan = [session("own", planned, at, minutes, "supporting", mark)];
            const request = week({ today, slots, plan, logged, note: "About Friday" });
            for (const target of ["fri-late", "fri-own", "sat-am", "tue-own", "nowhere"]) {
              for (const sport of [run, gym]) {
                const extra = withSession("extra", sport, target, 60);
                for (const note of notes) {
                  for (const edits of editLists) {
                    judge(request, { assume: [extra, ...note], edits }, { plan, today });
                  }
                }
              }
            }
          }
        }
      }
    }
  }
});

test("L1: a session logged today counts only when it carries out a plan that is known", () => {
  const slots = [slot("wed-am", "09:00", "10:00", run), slot("wed-pm", "18:00", "19:00", run, gym)];
  const past = [run, gym].map(
    (sport): Past => ({ type: "old", sport, tier: "key", ratings: [{ legs: 5 }] }),
  );
  const base = week({ today: "wed", slots, plan: [], past, note: "Again tonight" });
  const known = base.earlierPlan.map(({ id }) => id);
  for (const points of [undefined, ...known, sessionId("gone"), sessionId("extra")]) {
    for (const date of [base.requestedOn, ...base.logged.map((log) => log.date)]) {
      const logged = base.logged.slice(0, 1).map(({ plannedSessionId: _, ...log }) => {
        return points === undefined ? { ...log, date } : { ...log, date, plannedSessionId: points };
      });
      for (const sport of [run, gym]) {
        const assume = [withSession("extra", sport, "wed-pm", 60)];
        judge({ ...base, logged }, { assume }, { points, date });
      }
    }
  }
});
