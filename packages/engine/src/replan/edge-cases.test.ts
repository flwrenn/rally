import { expect, test } from "vitest";
import {
  accepted,
  add,
  climb,
  done,
  first,
  gym,
  move,
  propose,
  rejected,
  run,
  session,
  unplanned,
  week,
} from "../scenarios/build.ts";
import { check } from "../testing/check.ts";
import { checkProposals } from "./check-proposal.ts";
import type { Exception } from "./proposal.ts";
import type { ReplanRequest } from "./request.ts";

// Cases that a planted bug got through once.

const hard = (legs: number, count = 3) => Array.from({ length: count }, () => ({ legs }));

test("a reason never excuses a limit", () => {
  const request = week({ today: "wed", plan: [session("jog", run, "fri 12:00", 60, "key")] });
  for (const rule of ["L3", "L1", "P1", "P2", "P3", "", "l3"]) {
    const because = [{ rule, sessionId: request.plan[0]?.id, why: "Lunch" } as Exception];
    check(request, propose(`a reason for ${rule}`, rejected("L3 jog"), { because }));
  }
});

test("every order that the note asks for counts, however many there are", () => {
  const request = week({
    today: "thu",
    plan: [
      session("lift", gym, "sat 09:00", 60, "key"),
      session("jog", run, "sat 14:00", 60, "key"),
    ],
    note: "Gym first on Saturday",
  });
  const strength = first("strength", "sat");
  for (let count = 1; count <= 5; count += 1) {
    const orders = Array.from({ length: count }, () => strength);
    check(request, propose(`${count} orders`, accepted(), { assume: orders }));
    for (let at = 0; at <= count; at += 1) {
      const assume = [...orders.slice(0, at), first("endurance", "sat"), ...orders.slice(at)];
      check(request, propose(`one against ${count}`, rejected("P1 lift jog"), { assume }));
    }
  }
});

/** The same week, with the first logged session carrying out another planned one. */
function carriesOut(request: ReplanRequest, id: string): ReplanRequest {
  const logged = request.logged.map((log, index) =>
    index === 0
      ? { ...log, plannedSessionId: id as NonNullable<typeof log.plannedSessionId> }
      : log,
  );
  return { ...request, logged };
}

test("a session of next week that was done early leaves its day to the note", () => {
  const request = week({
    today: "thu",
    plan: [session("lift", gym, "fri", 60, "key")],
    logged: [unplanned("boulder", climb, "thu", 60)],
    next: [session("boulder", climb, "next-mon", 60, "key")],
    note: "Climbing on Thursday",
  });
  const assume = [add("climbing", climb, "thu", 60)];
  const early = carriesOut(request, "boulder");
  check(early, propose("it was planned for next week", accepted(), { assume }));
  check(
    carriesOut(request, "nobody"),
    propose("it was planned for no week", accepted(), { assume }),
  );
});

test("a logged session has a tier only from this week's plan or an earlier one", () => {
  const request = week({
    today: "wed",
    plan: [session("new-run", run, "sat", 60, "optional"), session("race", run, "sun", 60, "key")],
    logged: [unplanned("hills", run, "mon", 60, { legs: 9 })],
    past: [
      { type: "hills", sport: run, tier: "optional", ratings: hard(9, 2) },
      { type: "race", sport: run, tier: "key", ratings: hard(9) },
    ],
    next: [session("early-run", run, "next-tue", 60, "optional")],
    note: "A run on Friday",
  });
  const assume = [add("added-run", climb, "fri", 60)];
  for (const id of ["added-run", "early-run", "nobody"]) {
    check(carriesOut(request, id), propose(`the log names ${id}`, accepted(), { assume }));
  }
});

test("two logged sessions that look the same are two", () => {
  const plan = [
    session("hills", run, "sat", 60, "optional"),
    session("race", run, "sun", 60, "key"),
  ];
  const past = [{ type: "race", sport: run, tier: "key", ratings: hard(9) }] as const;
  const twin = unplanned("hills", run, "mon", 60, { legs: 8 });
  for (const count of [2, 3, 4]) {
    const logged = Array.from({ length: count }, () => twin);
    const expected = count < 3 ? accepted() : rejected("P2 hills race");
    check(week({ today: "wed", plan, past, logged }), propose(`${count} twins`, expected));
  }
});

test("two weeks are the same only when each session is the same in everything", () => {
  const plan = [session("lift", gym, "sat", 60, "key"), session("jog", run, "fri", 60, "key")];
  const request = week({ today: "wed", plan, note: "Gym on Saturday" });
  const sameId = (sport: typeof gym, minutes: number, isExtra = true) =>
    propose("", accepted(), {
      edits: [{ kind: "drop", sessionId: request.plan[0]?.id ?? ("x" as never), reason: "" }],
      assume: [add("lift", sport, "sat", minutes, { isExtra })],
    }).proposal;
  const usual = propose("", accepted()).proposal;
  // The added session has the ID, day, and length of the planned one, and another tier.
  expect(checkProposals(request, [usual, sameId(gym, 60)]).repeats).toEqual([]);
  expect(checkProposals(request, [sameId(gym, 60), sameId(gym, 90)]).repeats).toEqual([]);
  expect(checkProposals(request, [sameId(gym, 60), sameId(climb, 60)]).repeats).toEqual([]);
  expect(checkProposals(request, [sameId(gym, 60), sameId(gym, 60, false)]).repeats).toEqual([1]);
});

test("a done session of today keeps its place in the lists of the rules", () => {
  const request = week({
    today: "sat",
    plan: [
      session("lift", gym, "sat 09:00", 60, "key"),
      session("jog", run, "fri", 60, "optional"),
    ],
    logged: [done("lift")],
  });
  check(
    request,
    propose("three hours later", accepted(), { edits: [move("jog", "sat 13:00")] }),
    propose("a minute less", rejected("P1 jog"), { edits: [move("jog", "sat 12:59")] }),
  );
});

test("a crowd of sessions on one day is judged as fast as a few", () => {
  // Saturday is open from 06:00 to 22:00, which is 96 times ten minutes.
  const jogs = (count: number, minutes: number) =>
    Array.from({ length: count }, (_, index) =>
      session(`jog-${index}`, run, "sat", minutes, "key"),
    );
  const lift = session("lift", gym, "sat", 200, "key");
  const all = [lift, ...jogs(77, 10)].map(({ id }) => `L3 ${id}` as const);
  check(week({ today: "mon", plan: jogs(96, 10) }), propose("a full day", accepted()));
  check(
    week({ today: "mon", plan: [lift, ...jogs(76, 10)] }),
    propose("a full day of two kinds", accepted()),
  );
  check(
    week({ today: "mon", plan: [lift, ...jogs(77, 10)] }),
    propose("ten minutes too many", rejected(...all)),
  );
});
