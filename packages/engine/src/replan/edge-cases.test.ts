import { expect, test } from "vitest";
import type { SessionType } from "../record/sport.ts";
import {
  accepted,
  add,
  because,
  block,
  blocked,
  climb,
  DAYS,
  done,
  drop,
  first,
  giveUp,
  gym,
  inBlockedTime,
  move,
  NIGHTS,
  named,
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

// Cases that a planted bug or a mistake of the engine got through once.

const hard = (legs: number, count = 3) => Array.from({ length: count }, () => ({ legs }));

test("a reason never excuses a limit", () => {
  const request = week({ today: "wed", plan: [session("jog", run, "fri 12:00", 60, "key")] });
  for (const rule of ["L3", "L1", "P1", "P2", "P3", "", "l3"]) {
    const sessionIds = request.plan.map(({ id }) => id);
    const because = [{ rule, sessionIds, why: "Lunch" } as Exception];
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
  // A sport of rally's own list is never the same as one that the user gave nearly the same name.
  expect(checkProposals(request, [sameId(gym, 60), sameId(named("Gým"), 60)]).repeats).toEqual([]);
  expect(
    checkProposals(request, [sameId(named("Yóga"), 60), sameId(named("yoga"), 60)]).repeats,
  ).toEqual([1]);
  const typed = (sessionType: string) => {
    const assumptions = sameId(gym, 60).assumptions.map((each) =>
      each.kind === "add-session"
        ? { ...each, session: { ...each.session, sessionType: sessionType as SessionType } }
        : each,
    );
    return { ...sameId(gym, 60), assumptions };
  };
  expect(checkProposals(request, [typed("Séance"), typed("seance")]).repeats).toEqual([1]);
  expect(checkProposals(request, [typed("seance"), typed("seances")]).repeats).toEqual([]);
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

test("a crowd of sessions that all differ is judged as fast", () => {
  const jogs = (count: number, shortest: number) =>
    Array.from({ length: count }, (_, index) =>
      session(`jog-${index}`, run, "sat", shortest + index, "key"),
    );
  check(week({ today: "mon", plan: jogs(24, 28) }), propose("948 minutes", accepted()));
  const tooMany = jogs(40, 5);
  const all = tooMany.map(({ id }) => `L3 ${id}` as const);
  check(week({ today: "mon", plan: tooMany }), propose("980 minutes", rejected(...all)));
});

test("an emergency sign that the model reads for one proposal withholds all of them", () => {
  const request = week({ today: "wed", plan: [], note: "I blacked out" });
  const readings = ["nothing", "emergency", "health"] as const;
  const proposals = readings.map((reads) => propose("", accepted(), { reads }).proposal);
  const kinds = (of: typeof request) => checkProposals(of, proposals).verdicts.map((v) => v.kind);
  expect(kinds(request)).toEqual(["withheld", "withheld", "withheld"]);
  const { verdicts } = checkProposals({ ...request, continuesPastEmergency: true }, proposals);
  expect(verdicts.map((v) => v.kind)).toEqual(["accepted", "accepted", "accepted"]);
  expect(verdicts.map((v) => v.noteMentions)).toEqual(["emergency", "emergency", "emergency"]);
});

test("pain that the model reads for one proposal counts for all of them", () => {
  const request = week({ today: "wed", plan: [], note: "That old thing again" });
  const readings = ["nothing", "health", "nothing"] as const;
  const proposals = readings.map((reads) => propose("", accepted(), { reads }).proposal);
  const { verdicts, lacksLighterWeek } = checkProposals(request, proposals);
  expect(verdicts.map((v) => v.noteMentions)).toEqual(["health", "health", "health"]);
  expect(lacksLighterWeek).toBe(true);
});

test("a proposal that names a session twice is no copy of the one that names it once", () => {
  const request = week({ today: "wed", plan: [session("lift", gym, "thu", 60, "key")] });
  const twice = propose("", accepted(), { edits: [move("lift", "sat"), move("lift", "sat")] });
  const once = propose("", accepted(), { edits: [move("lift", "sat")] });
  expect(checkProposals(request, [twice.proposal, once.proposal]).repeats).toEqual([]);
});

test("a time that ends when it starts, or before, blocks and opens nothing", () => {
  const plan = [session("jog", run, "sat 09:00", 120, "key")];
  const request = week({ today: "wed", plan, note: "About Saturday" });
  const ten = blocked("sat 10:00-11:00");
  for (const kind of ["block", "open"] as const) {
    for (const end of [ten.start, blocked("sat 09:30-10:00").start]) {
      const assume = [{ ...ten, kind, end }];
      check(request, propose(`${kind} until ${end}`, accepted(), { assume }));
    }
  }
});

test("a note or a reason that shows nothing says nothing, whichever character it is", () => {
  const plan = [
    session("lift", gym, "sat 09:00", 60, "key"),
    session("jog", run, "sat 10:00", 60, "key"),
    session("mobility", gym, "sun", 60, "optional"),
  ];
  for (const blank of [
    "",
    " ",
    "\u0085",
    "\u00a0",
    "\u2028",
    "\u3000",
    "\ufeff",
    "\u200b",
    "\u3164",
    " \u0085\u2060\n",
  ]) {
    const title = JSON.stringify(blank);
    const request = week({ today: "wed", plan, note: blank });
    check(
      request,
      propose(`${title} as a reason`, rejected("P1 lift jog"), {
        because: [because("P1 lift jog", blank)],
      }),
      propose(`${title} as a note`, rejected("L4 lift"), {
        assume: [giveUp("lift")],
        edits: [drop("lift")],
      }),
      propose(`${title} gives nothing up`, rejected("P1 lift jog"), { assume: [giveUp("lift")] }),
    );
  }
});

test("the time after one that has no minute still counts", () => {
  const request = week({
    today: "wed",
    plan: [session("jog", run, "sat 09:00", 60, "key")],
    note: "About Saturday",
  });
  const nine = blocked("sat 09:00-10:00");
  const assume = [{ ...nine, kind: "block", end: nine.start } as const, block("sat 09:30-10:00")];
  check(request, propose("the second one blocks", rejected("L3 jog"), { assume }));
});

test("a reason that names one of two sessions twice names one", () => {
  const request = week({
    today: "wed",
    plan: [
      session("lift", gym, "sat 09:00", 60, "key"),
      session("jog", run, "sat 10:00", 60, "key"),
    ],
  });
  for (const text of ["P1 lift lift", "P1 jog jog", "P1 lift"] as const) {
    check(request, propose(text, rejected("P1 lift jog"), { because: [because(text)] }));
  }
  for (const text of ["P1 lift jog lift", "P1 jog lift"] as const) {
    check(request, propose(text, accepted("P1 lift jog"), { because: [because(text)] }));
  }
});

test("a race without a start time keeps clear of its own day alone", () => {
  // Saturday is open from 20:00, and nobody knows how far into Sunday the race goes.
  const late = [...NIGHTS.filter(({ date }) => date !== DAYS.sat), blocked("sat 00:00-20:00")];
  for (const at of ["sun 00:00", "sun 00:01", "sun 03:00"] as const) {
    const plan = [
      session("race", run, "sat", 600, "key"),
      inBlockedTime(session("jog", run, at, 30, "key")),
    ];
    check(week({ today: "wed", blocked: late, plan }), propose(at, accepted()));
  }
});
