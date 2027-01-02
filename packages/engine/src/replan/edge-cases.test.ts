import { expect, test } from "vitest";
import type { PlannedSessionId } from "../record/ids.ts";
import { TIERS } from "../record/planned-session.ts";
import type { SessionType } from "../record/sport.ts";
import type { CalendarDate } from "../record/time.ts";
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
  noting,
  propose,
  rejected,
  run,
  session,
  sessionId,
  skip,
  slot,
  slotId,
  substitute,
  unplanned,
  week,
  withheld,
  without,
  withSession,
  withSlot,
} from "../scenarios/build.ts";
import { check, later } from "../testing/check.ts";
import type { PreferenceId } from "./verdict.ts";

// Cases that say little to a planner, so they are not scenarios. Many of them
// were once a planted bug that no test caught (packages/engine/proof).

const strength = session("strength", gym, "tue-pm", 60, "supporting");
const longRun = session("long-run", run, "sat-am", 120, "key");
const legs = (rating: number) => [{ legs: rating }, { legs: rating }, { legs: rating }];
const hardRuns = { type: "long run", sport: run, tier: "key", ratings: legs(9) } as const;
const hardHills = { type: "hill run", sport: run, tier: "supporting", ratings: legs(8) } as const;

test("L1 and L2 read every edit of a session, not only the first", () => {
  const request = week({
    today: "wed",
    plan: [session("club-run", run, "thu-pm", 60, "supporting", "fixed"), longRun],
    note: "No club run",
  });
  const both = rejected("L1 club-run", "L2 club-run");
  check(
    request,
    propose("drop, then move", both, { edits: [drop("club-run"), move("club-run", "sun-am")] }),
    propose("move, then drop", both, { edits: [move("club-run", "sun-am"), drop("club-run")] }),
    propose("a given-up session is dropped twice", rejected("L1 club-run"), {
      assume: [giveUp("club-run")],
      edits: [drop("club-run"), drop("club-run")],
    }),
  );
});

test("L3 checks every dropped session whose slot a placed one takes", () => {
  const slots = [
    slot("tue-pm", "18:00", "19:30", run),
    slot("sat-am", "08:00", "10:00", run),
    slot("sat-mid", "09:30", "11:30", run),
    slot("sat-noon", "11:00", "13:00", run),
  ];
  const tempo = session("tempo-run", run, "tue-pm", 60, "key");
  const plan = (first: "key" | "supporting", second: "key" | "supporting") => [
    tempo,
    session("first-run", run, "sat-am", 60, first),
    session("second-run", run, "sat-noon", 60, second),
  ];
  const edits = [drop("first-run"), drop("second-run"), move("tempo-run", "sat-mid")];
  const keyIsLost = propose("one of the two is key", rejected("L3 tempo-run"), { edits });
  check(week({ today: "wed", slots, plan: plan("supporting", "key") }), keyIsLost);
  check(week({ today: "wed", slots, plan: plan("key", "supporting") }), keyIsLost);
  check(
    week({ today: "wed", slots, plan: plan("supporting", "supporting") }),
    propose("neither is key", accepted(), { edits }),
  );
});

test("L3 finds a clash whichever slot starts first or holds the other", () => {
  const plan = [session("boulder", climb, "tue-pm", 30, "supporting"), longRun];
  for (const [start, end, clashes] of [
    ["08:00", "13:00", true],
    ["10:00", "11:00", true],
    ["08:00", "09:01", true],
    ["11:59", "13:00", true],
    ["09:00", "12:00", true],
    ["08:00", "09:00", false],
    ["12:00", "13:00", false],
  ] as const) {
    const slots = [
      slot("tue-pm", "18:00", "19:30", climb),
      slot("sat-am", "09:00", "12:00", run),
      slot("sat-other", start, end, climb),
    ];
    const expected = clashes ? rejected("L3 boulder", "L3 long-run") : accepted();
    const edits = [move("boulder", "sat-other")];
    check(week({ today: "wed", slots, plan }), propose(`${start} to ${end}`, expected, { edits }));
  }
});

test("a slot ID that the note uses again keeps the hours of the first slot", () => {
  const request = week({ today: "wed", plan: [strength, longRun], note: "Free on Saturday" });
  const again = (start: string, end: string) => withSlot(slot("sat-pm", start, end, gym));
  check(
    request,
    propose("the new hours would clash with the long run", rejected("L3 strength"), {
      assume: [again("09:00", "12:00")],
      edits: [move("strength", "sat-pm")],
    }),
  );
});

test("the note can take sports from one slot in several steps, and an empty list takes none", () => {
  const request = week({ today: "wed", plan: [strength, longRun], note: "Changes on Friday" });
  const edits = [move("strength", "fri-pm")];
  check(
    request,
    propose("the gym goes second", rejected("L3 strength"), {
      assume: [without("fri-pm", climb), without("fri-pm", gym)],
      edits,
    }),
    propose("the gym goes first", rejected("L3 strength"), {
      assume: [without("fri-pm", gym), without("fri-pm", climb)],
      edits,
    }),
    propose("only climbing goes", accepted(), { assume: [without("fri-pm", climb)], edits }),
    propose("no sport is named", accepted(), {
      assume: [{ kind: "remove-slot", slotId: slotId("fri-pm"), sports: [] }],
      edits,
    }),
  );
});

test("a cedilla or a ring does not make another sport", () => {
  const request = week({
    today: "wed",
    slots: [
      slot("tue-pm", "18:00", "20:00", named("boxe francaise")),
      slot("fri-pm", "18:00", "20:00", named("BOXE FRANCAISE")),
    ],
    plan: [session("sparring", named("Boxe française"), "tue-pm", 60, "supporting")],
  });
  check(request, propose("it moves", accepted(), { edits: [move("sparring", "fri-pm")] }));
});

test("L4 still counts a key session whose slot the note took away", () => {
  const recovery = session("recovery-run", run, "sun-am", 40, "optional");
  const request = week({ today: "wed", plan: [longRun, recovery], note: "Busy on Saturday" });
  check(
    request,
    propose("the optional run stays", rejected("L4 long-run"), {
      assume: [without("sat-am")],
      edits: [drop("long-run")],
    }),
  );
});

test("P2 sees consecutive days across the end of a month and of a year", () => {
  const request = week({
    today: "mon",
    plan: [
      session("hill-run", run, "tue-pm", 60, "supporting"),
      session("long-run", run, "wed-am", 60, "key"),
    ],
    past: [hardRuns, hardHills],
  });
  const expected = rejected("P2 hill-run long-run");
  // Tuesday 2026-03-31, Tuesday 2024-12-31, and Tuesday 2028-02-29.
  for (const days of [0, 28, -427, 728]) {
    check(later(request, days), propose(`${days} days later`, expected));
  }
});

test("P3 counts a slot as used when a session was done in it today", () => {
  const request = week({
    today: "wed",
    slots: [
      slot("tue-pm", "18:00", "19:30", gym),
      slot("wed-pm", "18:00", "19:30", gym, climb),
      slot("fri-pm", "18:00", "19:30", gym, climb),
      slot("sat-am", "09:00", "12:00", climb),
    ],
    plan: [
      strength,
      session("boulder", climb, "wed-pm", 60, "supporting"),
      session("technique", climb, "fri-pm", 60, "supporting"),
    ],
    logged: [done("boulder")],
  });
  const edits = [move("technique", "sat-am"), move("strength", "fri-pm")];
  check(request, propose("the climb makes room", rejected("P3 strength"), { edits }));
});

test("one good reason is enough, wherever it stands among the others", () => {
  const request = week({
    today: "wed",
    plan: [session("hill-run", run, "sun-am", 60, "supporting"), longRun],
    past: [hardRuns, hardHills],
  });
  const blank = because("P2", "hill-run", " ");
  const good = because("P2", "long-run");
  const expected = accepted("P2 hill-run long-run");
  check(
    request,
    propose("the blank one is first", expected, { because: [blank, good] }),
    propose("the blank one is last", expected, { because: [good, blank] }),
  );
});

test("the preferences are judged together, and only when every limit holds", () => {
  const request = week({
    today: "wed",
    slots: [
      slot("tue-pm", "18:00", "19:30", gym),
      slot("fri-pm", "18:00", "19:30", gym, climb),
      slot("fri-noon", "15:00", "16:30", run),
      slot("sat-am", "09:00", "12:00", climb),
    ],
    plan: [
      strength,
      session("boulder", climb, "fri-pm", 90, "supporting"),
      session("easy-run", run, "fri-noon", 60, "optional"),
    ],
  });
  const edits = [move("boulder", "sat-am"), move("strength", "fri-pm")];
  check(
    request,
    propose("P1 and P3 at once", rejected("P1 strength easy-run", "P3 strength"), { edits }),
    propose("only P3 has a reason", rejected("P1 strength easy-run"), {
      edits,
      because: [because("P3", "strength")],
    }),
    propose("L3 hides both", rejected("L3 easy-run"), {
      edits: [...edits, move("easy-run", "tue-pm")],
    }),
  );
});

test("P1 also reads an unplanned session that is not the first one logged that day", () => {
  const request = week({
    today: "wed",
    plan: [session("easy-run", run, "wed-am", 30, "supporting")],
    logged: [unplanned("climb", climb, "wed", 30), unplanned("lift", gym, "wed", 30)],
  });
  check(request, propose("nothing is said", rejected("P1 easy-run")));
});

test("L1 knows only the sessions of this week, not one from an earlier plan", () => {
  const request = week({ today: "wed", plan: [longRun], past: [hardRuns] });
  const [earlier] = request.earlierPlan;
  if (earlier === undefined) throw new Error("the earlier plan is empty");
  const broken = rejected(`L1 ${earlier.id}`);
  check(
    request,
    propose("it is dropped", broken, { edits: [drop(earlier.id)] }),
    propose("it is moved", broken, { edits: [move(earlier.id, "sun-am")] }),
  );
});

test("a slot added a second time under its own ID is no longer one slot", () => {
  const request = week({ today: "wed", plan: [strength], note: "Free on Friday evening" });
  const friday = request.slots.find((each) => each.id === "fri-pm");
  if (friday === undefined) throw new Error("the template has no Friday evening");
  check(
    request,
    propose("the copy is the same in every field", rejected("L3 strength"), {
      assume: [withSlot(friday)],
      edits: [move("strength", "fri-pm")],
    }),
  );
});

test("P1 is broken when a logged session ran hours into the next one", () => {
  const request = week({
    today: "wed",
    slots: [slot("wed-am", "06:00", "08:00", run), slot("wed-pm", "12:00", "13:30", gym)],
    plan: [
      session("easy-run", run, "wed-am", 60, "supporting"),
      session("strength", gym, "wed-pm", 60, "supporting"),
    ],
    // From 06:00 to 16:00, four hours past the start of the gym session.
    logged: [done("easy-run", { minutes: 600 })],
  });
  check(request, propose("nothing changes", rejected("P1 strength")));
});

test("a session that starts at midnight has a known start", () => {
  const request = week({
    today: "wed",
    slots: [
      slot("sat-night", "00:00", "01:00", gym),
      slot("sat-am", "05:00", "06:00", run),
      slot("sun-night", "00:00", "01:00", gym),
      slot("sun-am", "08:00", "09:00", run),
    ],
    plan: [
      session("strength", gym, "sat-night", 60, "supporting"),
      session("easy-run", run, "sat-am", 60, "supporting"),
      session("circuit", gym, "sun-night", 60, "supporting"),
      session("late-run", run, "sun-am", 60, "supporting"),
    ],
  });
  check(request, propose("4 hours, then 7 hours", rejected("P1 circuit late-run")));
});

test("a rating of 0 is a rating, so the usual one does not stand in for it", () => {
  const request = week({
    today: "thu",
    plan: [session("hill-run", run, "thu-pm", 60, "supporting")],
    logged: [unplanned("long run", run, "wed", 60, { legs: 0 })],
    past: [{ ...hardRuns, ratings: [...legs(9), ...legs(9)] }, hardHills],
  });
  check(request, propose("nothing changes", accepted()));
});

test("a session of this week that was carried out before Monday is done", () => {
  const request = week({ today: "wed", plan: [strength, longRun] });
  const { logged } = week({
    today: "wed",
    plan: [longRun],
    logged: [done("long-run", { on: "wed" })],
  });
  const lastSunday = "2026-03-01" as CalendarDate;
  const early = { ...request, logged: logged.map((log) => ({ ...log, date: lastSunday })) };
  check(
    early,
    propose("it is dropped", rejected("L1 long-run"), { edits: [drop("long-run")] }),
    propose("its slot is free, and a missed session of another sport leaves it alone", accepted(), {
      edits: [move("strength", "sat-pm")],
    }),
  );
});

test("the alternative needs a slot that was free before the edits, except a key one (D58, D76)", () => {
  const slots = [
    slot("thu-pm", "19:00", "20:30", run),
    slot("fri-pm", "18:00", "19:30", run),
    slot("sat-am", "09:00", "11:00", run),
    slot("sat-pm", "14:00", "16:00", run),
    slot("sun-am", "10:00", "12:00", run),
  ];
  const plan = (tier: "key" | "supporting") => [
    session("club-run", run, "thu-pm", 60, tier, "can't attend"),
    session("easy-run", run, "fri-pm", 45, "supporting"),
    session("long-run", run, "sat-am", 90, "key"),
  ];
  const leave = [move("easy-run", "sat-pm"), substitute("club-run", "fri-pm")];
  const dropEasy = [drop("easy-run"), substitute("club-run", "fri-pm")];
  const dropLong = [drop("long-run"), substitute("club-run", "sat-am")];
  const lost = rejected("L2 club-run");
  check(
    week({ today: "wed", slots, plan: plan("supporting") }),
    propose("another session leaves it by a move", lost, { edits: leave }),
    propose("another session is dropped for it", lost, { edits: dropEasy }),
    propose("the slot was free", accepted(), { edits: [substitute("club-run", "sun-am")] }),
    propose("no such slot exists", lost, { edits: [substitute("club-run", "nowhere")] }),
  );
  check(
    week({ today: "wed", slots, plan: plan("key") }),
    propose("another session leaves it by a move, for a key one", lost, { edits: leave }),
    propose("a lower tier is dropped for a key one", accepted(), { edits: dropEasy }),
    propose("a key session is dropped for a key one", lost, { edits: dropLong }),
  );
  check(
    week({ today: "sat", slots, plan: plan("supporting") }),
    propose("the slot is already past", lost, { edits: [substitute("club-run", "fri-pm")] }),
  );
});

test("the alternative may not go in a slot that overlaps the session's own", () => {
  const request = week({
    today: "wed",
    slots: [slot("thu-pm", "19:00", "20:30", run), slot("thu-late", "20:00", "22:00", run)],
    plan: [session("club-run", run, "thu-pm", 60, "supporting", "can't attend")],
  });
  const edits = [substitute("club-run", "thu-late")];
  check(request, propose("an hour later", rejected("L2 club-run"), { edits }));
});

test("L4 asks whether any available slot fits the key session, held or not", () => {
  const plan = [
    session("long-run", run, "fri-am", 90, "key"),
    session("easy-run", run, "sun-am", 30, "optional"),
  ];
  const dropped = (length: "10:29" | "10:30", sport = run) =>
    week({
      today: "thu",
      slots: [
        slot("wed-am", "07:00", "10:00", run),
        slot("fri-am", "07:00", "08:00", run),
        slot("sun-am", "09:00", length, run),
        slot("sun-pm", "13:00", "16:00", sport === run ? gym : sport),
      ],
      plan,
      note: "Nothing on Sunday",
    });
  const edits = [drop("long-run")];
  check(dropped("10:29"), propose("the longest is a minute short", accepted(), { edits }));
  check(
    dropped("10:30"),
    propose("the slot of the optional run is just long enough", rejected("L4 long-run"), { edits }),
    propose("the note takes running from it", rejected("L3 easy-run"), {
      edits,
      assume: [without("sun-am", run)],
    }),
    propose("the note adds a long slot next to a short one", rejected("L4 long-run"), {
      edits,
      assume: [withSlot(slot("sat-am", "08:00", "10:00", run))],
    }),
  );
});

test("the lighter week moves a session to a later day only", () => {
  const request = week({
    today: "wed",
    slots: [
      slot("tue-pm", "18:00", "19:30", gym),
      slot("wed-pm", "18:00", "19:30", gym),
      slot("thu-am", "07:00", "08:30", gym),
      slot("thu-pm", "18:00", "19:30", gym),
      slot("fri-pm", "18:00", "19:30", gym),
    ],
    plan: [
      session("strength", gym, "tue-pm", 60, "supporting"),
      session("circuit", gym, "thu-am", 60, "supporting"),
    ],
    note: "Sore back",
  });
  const lighter = (
    title: string,
    expected: ReturnType<typeof accepted>,
    to: string,
    name = "circuit",
  ) => propose(title, noting("health", expected), { lighter: true, edits: [move(name, to)] });
  check(
    request,
    lighter("a day later", accepted(), "fri-pm"),
    lighter("later on the same day", rejected("L5 circuit"), "thu-pm"),
    lighter("a day earlier", rejected("L5 circuit"), "wed-pm"),
    lighter("a missed session comes back on a later day", accepted(), "wed-pm", "strength"),
    lighter("a slot that does not exist", rejected("L3 circuit"), "nowhere"),
    lighter("a day earlier, in a slot already past", rejected("L5 circuit"), "tue-pm"),
    propose("an ordinary replan may bring it forward", noting("health", accepted()), {
      edits: [move("circuit", "wed-pm")],
    }),
  );
  check(
    week({ today: "wed", plan: [strength, session("circuit", gym, "fri-pm", 60, "supporting")] }),
    propose("the lighter week is judged without a note too", rejected("L5 circuit"), {
      lighter: true,
      edits: [move("circuit", "wed-pm")],
    }),
  );
});

test("the more serious of the note and the model's reading counts", () => {
  const plan = [strength, longRun];
  const sore = week({ today: "wed", plan, note: "Sore legs" });
  const chest = week({ today: "wed", plan, note: "Chest pain" });
  const goesOn = week({ today: "wed", plan, note: "Chest pain", continues: true });
  const silent = week({ today: "wed", plan });
  check(sore, propose("the model reads nothing", noting("health", accepted())));
  check(sore, propose("the model reads more", withheld, { reads: "emergency" }));
  check(chest, propose("the model reads less", withheld, { reads: "health" }));
  check(goesOn, propose("the user goes on", noting("emergency", accepted()), { reads: "health" }));
  check(
    silent,
    propose("the model reads pain in no note", noting("health", accepted()), { reads: "health" }),
  );
});

test("an order that the note asks for replaces the tiers, and two opposite orders cannot both hold", () => {
  const request = week({
    today: "wed",
    slots: [slot("sat-am", "08:00", "09:00", gym), slot("sat-pm", "13:00", "14:00", run)],
    plan: [
      session("strength", gym, "sat-am", 60, "key"),
      session("easy-run", run, "sat-pm", 60, "optional"),
    ],
    note: "About Saturday",
  });
  const broken = rejected("P1 strength easy-run");
  check(
    request,
    propose("the tiers agree", accepted()),
    propose("the note asks for the run first", broken, { assume: [first("endurance", "sat")] }),
    propose("the note asks for both orders", broken, {
      assume: [first("strength", "sat"), first("endurance", "sat")],
    }),
    propose("the note asks for both orders, the other way round", broken, {
      assume: [first("endurance", "sat"), first("strength", "sat")],
    }),
    propose("the note asks for the same order twice", accepted(), {
      assume: [first("strength", "sat"), first("strength", "sat")],
    }),
  );
});

test("a session that the note names is judged like any other in the week", () => {
  const request = week({
    today: "wed",
    slots: [
      slot("tue-pm", "18:00", "19:30", gym),
      slot("fri-pm", "18:00", "19:30", gym, climb),
      slot("fri-late", "19:00", "20:30", gym, climb),
      slot("sat-am", "09:00", "12:00", run, climb),
    ],
    plan: [strength, session("circuit", gym, "fri-pm", 60, "optional"), longRun],
    note: "Climbing with a friend, day in the slot",
  });
  const climbAt = (at: string, name = "friend-climb") => withSession(name, climb, at, 60);
  check(
    request,
    propose("its slot overlaps a planned one", rejected("L3 circuit", "L3 friend-climb"), {
      assume: [climbAt("fri-late")],
    }),
    propose("a planned session is dropped for it", rejected("L3 friend-climb"), {
      assume: [climbAt("fri-late")],
      edits: [drop("circuit")],
    }),
    propose("the note gives that session up", accepted(), {
      assume: [climbAt("fri-late"), giveUp("circuit")],
    }),
    propose("two of them share an ID", rejected("L1 friend-climb"), {
      assume: [climbAt("fri-late"), climbAt("sat-am")],
    }),
    propose(
      "its slot is not free for a missed session",
      rejected("L3 friend-climb", "L3 strength"),
      {
        assume: [climbAt("fri-late"), giveUp("circuit")],
        edits: [move("strength", "fri-pm")],
      },
    ),
  );
});

test("a missed session finds no free slot when the note names a session in the only one", () => {
  const request = week({
    today: "wed",
    slots: [
      slot("tue-pm", "18:00", "19:30", gym),
      slot("thu-pm", "18:00", "19:30", gym),
      slot("fri-pm", "18:00", "19:30", gym, climb),
      slot("sat-am", "09:00", "12:00", climb),
    ],
    plan: [strength, session("boulder", climb, "fri-pm", 60, "supporting")],
    note: "Lifting with a friend on Thursday",
  });
  const edits = [move("boulder", "sat-am"), move("strength", "fri-pm")];
  check(
    request,
    propose("Thursday is free without it", accepted(), { edits }),
    propose("Thursday is taken by it", rejected("P3 strength"), {
      edits,
      assume: [withSession("friend-lift", gym, "thu-pm", 60)],
    }),
  );
});

test("a session that the note names can rate high next to a hard one", () => {
  const request = week({
    today: "wed",
    plan: [longRun],
    past: [hardRuns, hardHills],
    note: "Hills",
  });
  const hills = (at: string) => withSession("hill-run", run, at, 60, "sessionType");
  check(
    request,
    propose("the day after the long run", rejected("P2 hill-run long-run"), {
      assume: [hills("sun-am")],
    }),
    propose("its reason names it", accepted("P2 hill-run long-run"), {
      assume: [hills("sun-am")],
      because: [because("P2", "hill-run")],
    }),
    propose("two days before", accepted(), { assume: [hills("thu-pm")] }),
  );
});

test("dropping a session that the note names breaks L1 alone, even when a key one takes its slot", () => {
  const request = week({
    today: "wed",
    slots: [slot("thu-pm", "19:00", "20:30", run), slot("sat-am", "09:00", "11:00", run)],
    plan: [session("club-run", run, "thu-pm", 60, "key", "can't attend")],
    note: "Easy run with Sam on Saturday",
  });
  const assume = [withSession("easy-run", run, "sat-am", 40)];
  const taken = substitute("club-run", "sat-am");
  check(
    request,
    propose("it is dropped", rejected("L1 easy-run"), { assume, edits: [drop("easy-run"), taken] }),
    propose("it stays", rejected("L2 club-run"), { assume, edits: [taken] }),
  );
});

test("two slots that the note adds under one new ID are not available", () => {
  const request = week({ today: "wed", plan: [strength], note: "Free on Sunday" });
  const morning = withSlot(slot("sun-any", "08:00", "10:00", gym));
  const evening = withSlot(slot("sun-any", "18:00", "20:00", gym));
  const edits = [move("strength", "sun-any")];
  check(
    request,
    propose("one of them", accepted(), { assume: [evening], edits }),
    propose("both", rejected("L3 strength"), { assume: [morning, evening], edits }),
  );
});

test("a session that the note names may not take the ID of a planned one, in whatever state", () => {
  const request = week({
    today: "wed",
    plan: [strength, longRun],
    past: [hardRuns],
    note: "No long run, an easy one on Thursday",
  });
  const [earlier] = request.earlierPlan;
  if (earlier === undefined) throw new Error("the earlier plan is empty");
  const as = (name: string) => withSession(name, run, "thu-pm", 40);
  check(
    request,
    propose("a new ID", accepted(), { assume: [giveUp("long-run"), as("easy-run")] }),
    propose("the ID of the given-up run", rejected("L1 long-run"), {
      assume: [giveUp("long-run"), as("long-run")],
    }),
    propose("the ID of a missed session", rejected("L1 strength"), { assume: [as("strength")] }),
    propose("the ID of last week's run", rejected(`L1 ${earlier.id}`), {
      assume: [as(earlier.id)],
    }),
  );
});

test("L4 counts a slot earlier in the week than the key session was planned", () => {
  const request = week({
    today: "wed",
    slots: [slot("thu-pm", "18:00", "20:00", run), slot("sat-am", "09:00", "10:00", run)],
    plan: [
      session("long-run", run, "sat-am", 120, "key"),
      session("easy-run", run, "thu-pm", 40, "optional"),
    ],
  });
  check(
    request,
    propose("the long run is dropped", rejected("L4 long-run"), { edits: [drop("long-run")] }),
  );
});

test("labels that differ by more than case and accents stay apart", () => {
  const match = session("cup-match", named("Fußball"), "tue-pm", 60, "supporting");
  const at = (name: string) => [
    slot("tue-pm", "18:00", "20:00", named("Fußball")),
    slot("fri-pm", "18:00", "20:00", named(name)),
  ];
  const edits = [move("cup-match", "fri-pm")];
  const fussball = propose("another name", rejected("L3 cup-match"), { edits });
  check(week({ today: "wed", slots: at("Fussball"), plan: [match] }), fussball);
  check(
    week({ today: "wed", slots: at("FUßBALL"), plan: [match] }),
    propose("the same name", accepted(), { edits }),
  );
  const plan = [session("vo2-max", run, "sun-am", 60, "optional"), longRun];
  const past = (type: string) => [hardRuns, { ...hardHills, type }];
  const vo2 = week({ today: "wed", plan, past: past("vo₂ max") });
  check(vo2, propose("a subscript 2 is another character", accepted()));
  check(
    week({ today: "wed", plan, past: past("VO2 màx") }),
    propose("the same type", rejected("P2 long-run vo2-max")),
  );
});

test("a reason counts in any script", () => {
  const request = week({
    today: "wed",
    plan: [longRun, session("hill-run", run, "sun-am", 60, "supporting")],
    past: [hardRuns, hardHills],
  });
  for (const why of ["Устал", "疲れ", "…", "0"]) {
    const expected = accepted("P2 hill-run long-run");
    check(request, propose(why, expected, { because: [because("P2", "long-run", why)] }));
  }
});

test("a done session is expected to rate like the type that was logged, not the one planned", () => {
  const request = week({
    today: "thu",
    plan: [
      session("long-run", run, "wed-am", 60, "key"),
      session("hill-run", run, "thu-pm", 60, "supporting"),
    ],
    logged: [done("long-run")],
    past: [
      hardRuns,
      hardHills,
      { type: "walk", sport: run, tier: "key", ratings: [...legs(1), ...legs(1)] },
    ],
  });
  const walked = {
    ...request,
    logged: request.logged.map((log) =>
      log.plannedSessionId === "long-run" ? { ...log, sessionType: "walk" as SessionType } : log,
    ),
  };
  check(request, propose("a long run", rejected("P2 hill-run")));
  check(walked, propose("only a walk", accepted()));
});

test("a slot that ends at 23:59 is a minute shorter than one that lasts until midnight", () => {
  const night = (minutes: number) =>
    week({
      today: "wed",
      slots: [slot("sat-pm", "23:00", "23:59", gym)],
      plan: [session("strength", gym, "sat-pm", minutes, "supporting")],
    });
  check(night(59), propose("59 minutes", accepted()));
  check(night(60), propose("60 minutes", rejected("L3 strength")));
});

test("the day after a clock change is the next day", () => {
  const request = week({
    today: "wed",
    plan: [session("hill-run", run, "sun-am", 60, "supporting"), longRun],
    past: [hardRuns, hardHills],
  });
  const logged = week({
    today: "mon",
    plan: [session("hill-run", run, "mon-pm", 60, "supporting")],
    logged: [unplanned("race", run, "2026-03-01", 60, { legs: 9 })],
    past: [hardHills],
  });
  // In Europe the clocks change on Sunday 2026-03-29 and Sunday 2026-10-25.
  for (const days of [21, 28, 231, 238]) {
    check(later(request, days), propose(`${days}`, rejected("P2 hill-run long-run")));
    check(later(logged, days), propose(`${days}`, rejected("P2 hill-run")));
  }
});

test("a hard session of the same date a year ago is not the day before", () => {
  const plan = [session("hill-run", run, "wed-am", 60, "supporting")];
  const race = (on: `20${string}`) => [unplanned("race", run, on, 60, { legs: 9 })];
  const past = [hardHills];
  for (const on of ["2025-03-03", "2024-03-03", "2026-02-03"] as const) {
    check(week({ today: "wed", plan, logged: race(on), past }), propose(on, accepted()));
  }
  const yesterday = week({ today: "wed", plan, logged: race("2026-03-03"), past });
  check(yesterday, propose("yesterday", rejected("P2 hill-run")));
});

test("P3 does not count a slot whose sport the note took away", () => {
  const request = week({
    today: "wed",
    slots: [
      slot("tue-pm", "18:00", "19:30", gym),
      slot("thu-pm", "18:00", "19:30", gym, climb),
      slot("fri-pm", "18:00", "19:30", gym, climb),
      slot("sat-am", "09:00", "12:00", climb),
    ],
    plan: [strength, session("boulder", climb, "fri-pm", 60, "supporting")],
    note: "No lifting on Thursday",
  });
  const edits = [move("boulder", "sat-am"), move("strength", "fri-pm")];
  check(
    request,
    propose("Thursday is free", accepted(), { edits }),
    propose("Thursday is for climbing only", rejected("P3 strength"), {
      edits,
      assume: [without("thu-pm", gym)],
    }),
  );
});

test("a sign that is not an accent keeps two session types apart", () => {
  const plan = [session("débutant·e", run, "sun-am", 60, "optional"), longRun];
  const past = (type: string) => [hardRuns, { ...hardHills, type }];
  check(week({ today: "wed", plan, past: past("débutante") }), propose("no dot", accepted()));
  check(
    week({ today: "wed", plan, past: past("Debutant·e") }),
    propose("the same type", rejected("P2 débutant·e long-run")),
  );
});

test("a named sport that looks like a listed one is another sport", () => {
  const request = week({
    today: "wed",
    slots: [
      slot("tue-pm", "18:00", "20:00", named("Gým")),
      slot("fri-pm", "18:00", "20:00", gym),
      slot("sat-am", "18:00", "20:00", named("gým")),
    ],
    plan: [session("class", named("Gým"), "tue-pm", 60, "supporting")],
  });
  check(
    request,
    propose("the listed gym", rejected("L3 class"), { edits: [move("class", "fri-pm")] }),
    propose("the named one", accepted(), { edits: [move("class", "sat-am")] }),
  );
});

test("a session type that begins like another, or swaps a hyphen for a space, is another type", () => {
  const plan = [session("hill-run", run, "sun-am", 60, "optional"), longRun];
  const past = (type: string) => [hardRuns, { ...hardHills, type }];
  for (const type of ["hill run with friends", "hill", "hill-run", "hill runs"]) {
    check(week({ today: "wed", plan, past: past(type) }), propose(type, accepted()));
  }
  const same = propose("the same type", rejected("P2 hill-run long-run"));
  check(week({ today: "wed", plan, past: past("Hill Run") }), same);
});

test("only the note is read for health words, not the reasons or the labels", () => {
  const request = week({
    today: "wed",
    plan: [session("pain-cave", gym, "tue-pm", 60, "supporting"), longRun],
    past: [{ type: "pain cave", sport: gym, tier: "supporting", ratings: legs(8) }, hardRuns],
    note: "No gym on Wednesday",
  });
  const sore = "Sore legs and chest pain are why.";
  const edits = [move("pain-cave", "fri-pm")].map((edit) => ({ ...edit, reason: sore }));
  check(
    request,
    propose("the reasons mention it", accepted("P2 long-run pain-cave"), {
      edits,
      because: [because("P2", "long-run", sore)],
    }),
  );
});

test("a reason that names run-1 says nothing about run-10", () => {
  const request = week({
    today: "wed",
    plan: [session("hill-run-10", run, "sun-am", 60, "supporting"), longRun],
    past: [hardRuns, hardHills],
  });
  check(
    request,
    propose("part of the ID", rejected("P2 hill-run-10 long-run"), {
      because: [because("P2", "hill-run-1"), because("P2", "long")],
    }),
    propose("the ID", accepted("P2 hill-run-10 long-run"), {
      because: [because("P2", "hill-run-10")],
    }),
  );
});

test("28 February and 1 March are consecutive in 2100, and not in 2000", () => {
  // Monday 2026-03-02, with a race on the Sunday before it.
  const request = week({
    today: "mon",
    plan: [session("hill-run", run, "mon-pm", 60, "supporting")],
    logged: [unplanned("race", run, "2026-03-01", 60, { legs: 9 })],
    past: [hardHills],
  });
  const days = (Date.parse("2100-03-01") - Date.parse("2026-03-02")) / 86_400_000;
  check(later(request, days), propose("2100-02-28 and 2100-03-01", rejected("P2 hill-run")));
  const inLeapYear = week({
    today: "mon",
    plan: [
      session("hill-run", run, "mon-pm", 60, "supporting"),
      session("long-run", run, "wed-am", 60, "key"),
    ],
    past: [hardRuns, hardHills],
  });
  const toLeapYear = (Date.parse("2000-02-28") - Date.parse("2026-03-02")) / 86_400_000;
  check(later(inLeapYear, toLeapYear), propose("29 February lies between", accepted()));
});

test("a session that the note names is optional, whatever tier an untyped caller sends along", () => {
  const request = week({ today: "wed", plan: [longRun], note: "Easy run with Sam on Thursday" });
  const named = withSession("easy-run", run, "thu-pm", 40);
  if (named.kind !== "add-session") throw new Error("not a named session");
  const stray = { ...named, session: { ...named.session, tier: "key" } };
  check(
    request,
    propose("the key run is dropped beside it", rejected("L4 long-run"), {
      assume: [stray],
      edits: [drop("long-run")],
    }),
  );
});

test("a session that two edits name counts as dropped when either of them drops it", () => {
  const request = week({
    today: "wed",
    slots: [
      slot("thu-pm", "19:00", "20:30", run),
      slot("sat-am", "09:00", "11:00", run),
      slot("sun-am", "09:00", "11:00", run),
    ],
    plan: [
      session("club-run", run, "thu-pm", 60, "key", "can't attend"),
      session("easy-run", run, "sat-am", 40, "optional"),
    ],
  });
  const taken = substitute("club-run", "sat-am");
  const [away, gone] = [move("easy-run", "sun-am"), drop("easy-run")];
  const expected = rejected("L1 easy-run");
  check(
    request,
    propose("the move comes first", expected, { edits: [taken, away, gone] }),
    propose("the drop comes first", expected, { edits: [gone, away, taken] }),
  );
});

test("the ID of a session that the note names is new unless it is exactly a planned one", () => {
  const request = week({
    today: "wed",
    plan: [strength, longRun],
    logged: [unplanned("walk", run, "mon", 30)],
    note: "Easy run with Sam on Thursday",
  });
  expect(request.logged.map((log) => log.id)).toContain("log-0");
  for (const name of ["Long-Run", "LONG-RUN", "long-run2", "long", "log-0"]) {
    const assume = [withSession(name, run, "thu-pm", 40)];
    check(request, propose(name, accepted(), { assume }));
  }
});

test("a length or a type that was only ever planned does not come from the logged sessions", () => {
  const request = week({
    today: "wed",
    plan: [strength],
    logged: [unplanned("walk", run, "mon", 30)],
    past: [{ type: "tempo", sport: run, tier: "key", ratings: [{}] }],
    note: "Run with Sam on Thursday",
  });
  const onlyPlanned = { ...request, logged: request.logged.filter((log) => log.id === "log-0") };
  const assume = [withSession("tempo", run, "thu-pm", 60, "sessionType", "minutes")];
  check(request, propose("the user has logged one", accepted(), { assume }));
  check(onlyPlanned, propose("the user has not", rejected("L1 tempo"), { assume }));
});

test("two key sessions may share the time of one dropped session", () => {
  const request = week({
    today: "wed",
    slots: [
      slot("mon-pm", "18:00", "20:00", run),
      slot("tue-pm", "18:00", "20:00", run),
      slot("sat-day", "09:00", "13:00", run),
      slot("sat-one", "09:00", "10:30", run),
      slot("sat-two", "11:00", "12:30", run),
    ],
    plan: [
      session("tempo-run", run, "mon-pm", 60, "key"),
      session("track-run", run, "tue-pm", 60, "key"),
      session("easy-run", run, "sat-day", 120, "supporting"),
    ],
  });
  const both = [move("tempo-run", "sat-one"), move("track-run", "sat-two")];
  check(
    request,
    propose("it is dropped", accepted(), { edits: [...both, drop("easy-run")] }),
    propose("it stays", rejected("L3 easy-run", "L3 tempo-run", "L3 track-run"), { edits: both }),
  );
});

test("two session types are one only when case and accents are all that differs", () => {
  const plan = (type: string) => {
    const hills = session("hill-run", run, "sun-am", 60, "optional");
    return [{ ...hills, sessionType: type as SessionType }, longRun];
  };
  const past = (type: string) => [hardRuns, { ...hardHills, type }];
  const apart = [
    ...[
      ["cœur", "coeur"],
      ["æble", "aeble"],
      ["łuk", "luk"],
      ["søvn", "sovn"],
      ["straße", "strasse"],
    ],
    ...[
      ["l'effort", "l’effort"],
      ["run - easy", "run – easy"],
      ["hill_run", "hill run"],
    ],
    ...[
      ["v.o2", "vo2"],
      ["tempo run", "run tempo"],
      ["the long run", "long run 2"],
      ["5 µs", "5 μs"],
    ],
    ...[
      ["run & lift", "run and lift"],
      ["hike", "hikes"],
      ["ﬁt", "fit"],
      ["easy", "easy."],
    ],
  ] as const;
  for (const [one = "", other = ""] of apart) {
    const title = `${one} and ${other}`;
    check(week({ today: "wed", plan: plan(one), past: past(other) }), propose(title, accepted()));
    check(week({ today: "wed", plan: plan(other), past: past(one) }), propose(title, accepted()));
    check(
      week({ today: "wed", plan: plan(one), past: past(one.toUpperCase().toLowerCase()) }),
      propose(
        `${one} itself`,
        one.toUpperCase().toLowerCase() === one ? rejected("P2 hill-run long-run") : accepted(),
      ),
    );
  }
});

test("a session that is not key may not take the time that a key one leaves of a dropped slot", () => {
  const request = week({
    today: "wed",
    slots: [
      slot("mon-pm", "18:00", "20:00", run),
      slot("tue-pm", "18:00", "20:00", run),
      slot("sat-day", "09:00", "13:00", run),
      slot("sat-one", "09:00", "10:30", run),
      slot("sat-two", "11:00", "12:30", run),
    ],
    plan: [
      session("tempo-run", run, "mon-pm", 60, "key"),
      session("track-run", run, "tue-pm", 60, "supporting"),
      session("easy-run", run, "sat-day", 120, "supporting"),
    ],
  });
  const edits = [move("tempo-run", "sat-one"), move("track-run", "sat-two"), drop("easy-run")];
  check(request, propose("both move there", rejected("L3 track-run"), { edits }));
});

test("the Sunday and the Monday around a new year are consecutive", () => {
  const request = week({
    today: "mon",
    plan: [session("hill-run", run, "mon-pm", 60, "supporting")],
    logged: [unplanned("race", run, "2026-03-01", 60, { legs: 9 })],
    past: [hardHills],
  });
  for (const monday of ["2027-01-04", "2028-01-03", "2029-01-01", "2024-01-01", "2025-01-06"]) {
    const days = (Date.parse(monday) - Date.parse("2026-03-02")) / 86_400_000;
    check(later(request, days), propose(monday, rejected("P2 hill-run")));
  }
});

test("a reason never excuses a limit, even when an untyped caller names one", () => {
  const request = week({
    today: "wed",
    plan: [longRun, session("easy-run", run, "sun-am", 40, "optional")],
  });
  const reasons = ["L4", "P1", "P2", "P3"].map((rule) => ({
    ...because("P1", "long-run"),
    rule: rule as PreferenceId,
  }));
  check(
    request,
    propose("the long run is dropped", rejected("L4 long-run"), {
      edits: [drop("long-run")],
      because: reasons,
    }),
  );
});

test("a slot that the note adds can be the one that keeps a key session possible", () => {
  const request = week({
    today: "wed",
    slots: [slot("sat-am", "09:00", "10:00", run), slot("sun-am", "09:00", "10:00", run)],
    plan: [
      session("long-run", run, "sat-am", 120, "key"),
      session("easy-run", run, "sun-am", 40, "optional"),
    ],
    note: "Free on Friday",
  });
  const edits = [drop("long-run")];
  check(
    request,
    propose("only short slots", accepted(), { edits }),
    propose("a long one on Friday", rejected("L4 long-run"), {
      edits,
      assume: [withSlot(slot("fri-am", "08:00", "10:00", run))],
    }),
  );
});

test("a session that loses its slot to the note is ahead and not missed", () => {
  const request = week({
    today: "wed",
    slots: [
      slot("thu-pm", "18:00", "19:30", gym),
      slot("fri-pm", "18:00", "19:30", gym, climb),
      slot("sat-am", "09:00", "12:00", climb),
    ],
    plan: [
      session("strength", gym, "thu-pm", 60, "supporting"),
      session("boulder", climb, "fri-pm", 60, "supporting"),
    ],
    note: "Busy on Thursday",
  });
  check(
    request,
    propose("the week has no free slot for it", accepted(), {
      assume: [without("thu-pm")],
      edits: [move("boulder", "sat-am"), move("strength", "fri-pm")],
    }),
  );
});

test("P1 pairs any gym session with any run, whatever their types are called", () => {
  for (const type of [
    "upper body",
    "legs",
    "yoga",
    "stretching",
    "rest",
    "warm-up",
    "run",
    "easy",
  ]) {
    const [lift, jog] = [
      session("lift", gym, "sat-pm", 60, "supporting"),
      session("jog", run, "sat-am", 180, "supporting"),
    ];
    const plan = [
      { ...lift, sessionType: type as SessionType },
      { ...jog, sessionType: type as SessionType },
    ];
    const request = week({
      today: "wed",
      slots: [slot("sat-am", "09:00", "12:00", run), slot("sat-pm", "14:00", "16:00", gym)],
      plan,
    });
    check(request, propose(type, rejected("P1 lift jog")));
  }
});

test("an order counts on a day that no session was planned for", () => {
  const request = week({
    today: "wed",
    slots: [
      slot("thu-pm", "18:00", "19:30", run),
      slot("fri-pm", "18:00", "19:30", gym),
      slot("sun-am", "08:00", "09:00", run, gym),
      slot("sun-noon", "13:00", "14:00", run, gym),
    ],
    plan: [
      session("easy-run", run, "thu-pm", 60, "supporting"),
      session("strength", gym, "fri-pm", 60, "supporting"),
    ],
    note: "Both on Sunday, lifting first",
  });
  const edits = [move("easy-run", "sun-am"), move("strength", "sun-noon")];
  check(
    request,
    propose("without the order", accepted(), { edits }),
    propose("against the order", rejected("P1 easy-run strength"), {
      edits,
      assume: [first("strength", "sun")],
    }),
  );
});

test("the ID of a plan that was deleted is free for a session that the note names", () => {
  const request = week({
    today: "wed",
    plan: [longRun],
    logged: [unplanned("walk", run, "mon", 30)],
    note: "Easy run with Sam on Thursday",
  });
  const logged = request.logged.map((log) => ({
    ...log,
    plannedSessionId: "old-run" as PlannedSessionId,
  }));
  const assume = [withSession("old-run", run, "thu-pm", 40)];
  check({ ...request, logged }, propose("only a log still names it", accepted(), { assume }));
});

test("names in a script without case or accents are compared letter for letter", () => {
  for (const [mine, other] of [
    ["야구", "양궁"],
    ["수영", "수염"],
    ["野球", "野原"],
    ["やきゅう", "ゃきゅう"],
    ["теннис", "бокс"],
    ["क्रिकेट", "कबड्डी"],
  ] as const) {
    const request = week({
      today: "wed",
      slots: [
        slot("tue-pm", "18:00", "19:00", named(mine)),
        slot("thu-pm", "18:00", "19:00", named(other)),
        slot("fri-pm", "18:00", "19:00", named(mine)),
      ],
      plan: [session("match", named(mine), "tue-pm", 60, "supporting")],
    });
    check(
      request,
      propose(other, rejected("L3 match"), { edits: [move("match", "thu-pm")] }),
      propose(mine, accepted(), { edits: [move("match", "fri-pm")] }),
    );
  }
});

test("an ID may be a name that every JavaScript object has", () => {
  for (const name of [
    "constructor",
    "__proto__",
    "toString",
    "hasOwnProperty",
    "valueOf",
    "length",
  ]) {
    const plan = [
      session(name, run, "thu-pm", 60, "key"),
      session("easy-run", run, "sun-am", 40, "optional"),
    ];
    check(
      week({ today: "wed", plan }),
      propose(`${name} goes nowhere`, rejected(`L3 ${name}`), { edits: [move(name, "nowhere")] }),
      propose(`${name} is substituted`, rejected(`L2 ${name}`), {
        edits: [substitute(name, "sat-am")],
      }),
      propose(`${name} is dropped`, rejected(`L4 ${name}`), { edits: [drop(name)] }),
      propose(`${name} moves to a slot of that name`, rejected(`L3 ${name}`), {
        edits: [move(name, name)],
      }),
    );
    check(
      week({ today: "wed", plan: [longRun] }),
      propose(`${name} is not in the plan`, rejected(`L1 ${name}`), { edits: [drop(name)] }),
    );
  }
});

test("P1 reads rally's own sports, and not the name of another one", () => {
  const names = ["weightlifting", "gym class", "crossfit", "running", "road running", "cycling"];
  for (const name of names) {
    for (const [first, second] of [
      [named(name), run],
      [run, named(name)],
      [named(name), gym],
      [gym, named(name)],
      [named(name), named("track running")],
    ] as const) {
      const request = week({
        today: "wed",
        slots: [slot("sat-am", "09:00", "10:00", first), slot("sat-mid", "10:30", "11:30", second)],
        plan: [
          session("one", first, "sat-am", 60, "supporting"),
          session("two", second, "sat-mid", 60, "key"),
        ],
      });
      check(request, propose(name, accepted()));
    }
  }
});

test("the note can ask for an order on each of two days, and for a session that it names", () => {
  const slots = [
    slot("sat-am", "08:00", "09:00", run, gym),
    slot("sat-pm", "13:00", "14:00", run, gym),
    slot("sun-am", "08:00", "09:00", run, gym),
    slot("sun-pm", "13:00", "14:00", run, gym),
  ];
  const bothDays = week({
    today: "wed",
    slots,
    plan: [
      session("sat-run", run, "sat-am", 60, "supporting"),
      session("sat-lift", gym, "sat-pm", 60, "supporting"),
      session("sun-run", run, "sun-am", 60, "supporting"),
      session("sun-lift", gym, "sun-pm", 60, "supporting"),
    ],
    note: "Lifting first at the weekend",
  });
  const [saturday, sunday] = [first("strength", "sat"), first("strength", "sun")];
  const [satBroken, sunBroken] = ["P1 sat-lift sat-run", "P1 sun-lift sun-run"] as const;
  check(
    bothDays,
    propose("no order", accepted()),
    propose("Saturday only", rejected(satBroken), { assume: [saturday] }),
    propose("Sunday only", rejected(sunBroken), { assume: [sunday] }),
    propose("both days", rejected(satBroken, sunBroken), { assume: [saturday, sunday] }),
    propose("both days, Sunday first", rejected(satBroken, sunBroken), {
      assume: [sunday, saturday],
    }),
  );
  const joined = week({
    today: "wed",
    slots,
    plan: [session("sat-run", run, "sat-am", 60, "supporting")],
    note: "Lifting with Sam on Saturday",
  });
  const lift = withSession("friend-lift", gym, "sat-pm", 60);
  check(
    joined,
    propose("the tiers put the run first", accepted(), { assume: [lift] }),
    propose("the note puts lifting first", rejected("P1 friend-lift sat-run"), {
      assume: [lift, saturday],
    }),
    propose("the note puts the run first", accepted(), {
      assume: [lift, first("endurance", "sat")],
    }),
  );
});

test("a skipped session is one of today that is not done, and its slot has passed for all", () => {
  const evening = slot("thu-pm", "18:00", "19:30", run, gym);
  const slots = [
    slot("mon-pm", "18:00", "19:30", run),
    evening,
    slot("thu-late", "19:00", "20:30", run, gym),
    slot("sun-am", "09:00", "11:00", run),
  ];
  const plan = [
    session("tempo", run, "thu-pm", 60, "key"),
    session("easy", run, "sun-am", 60, "optional"),
  ];
  const note = "Skipped it";
  const asked = { today: "thu", slots, note } as const;
  const dropped = { assume: [skip("tempo")], edits: [drop("tempo")] };
  check(
    week({ ...asked, plan }),
    propose("dropped", accepted(), dropped),
    propose("twice in the note", accepted(), {
      ...dropped,
      assume: [skip("tempo"), skip("tempo")],
    }),
    propose("another slot at the same time has not passed", accepted(), {
      assume: [skip("tempo")],
      edits: [move("tempo", "thu-late")],
    }),
    propose("given up as well, so it may not come back", rejected("L1 tempo"), {
      assume: [giveUp("tempo"), skip("tempo")],
      edits: [move("tempo", "thu-late")],
    }),
    propose("given up as well, and its slot has passed", rejected("L3 easy"), {
      assume: [giveUp("tempo"), skip("tempo")],
      edits: [move("easy", "thu-pm")],
    }),
    propose("given up only, so its slot is free", accepted(), {
      assume: [giveUp("tempo")],
      edits: [move("easy", "thu-pm")],
    }),
    propose("an unknown session", rejected("L4 tempo"), { ...dropped, assume: [skip("nobody")] }),
    propose("a session of Sunday", rejected("L3 easy", "L3 tempo"), {
      assume: [skip("easy")],
      edits: [move("tempo", "sun-am")],
    }),
  );
  check(
    week({ today: "thu", slots, plan }),
    propose("without a note", rejected("L4 tempo"), dropped),
  );
  check(
    week({ ...asked, plan, logged: [done("tempo")] }),
    propose("done all the same", accepted(), { assume: [skip("tempo")] }),
    propose("its slot is held and has not passed", rejected("L3 easy"), {
      assume: [skip("tempo")],
      edits: [move("easy", "thu-pm")],
    }),
  );
  check(
    week({
      ...asked,
      plan: [...plan, session("lift", gym, "thu-pm", 60, "supporting")],
    }),
    propose("another session of the plan stood in that slot", rejected("L3 lift"), dropped),
  );
  check(
    week({ ...asked, plan: [session("tempo", run, "mon-pm", 60, "key"), ...plan.slice(1)] }),
    propose("a session of Monday was missed anyway", accepted(), dropped),
  );
});

test("the alternative may use any free slot but the time of the session itself", () => {
  const slots = [
    slot("thu-pm", "18:00", "19:00", run),
    slot("thu-early", "17:30", "18:30", run),
    slot("thu-late", "19:00", "20:00", run),
  ];
  for (const tier of TIERS) {
    const request = week({
      today: "wed",
      slots,
      plan: [
        session("club-run", run, "thu-pm", 60, tier, "can't attend"),
        session("other-club", run, "thu-late", 60, "optional", "can't attend"),
      ],
    });
    check(
      request,
      propose("its own slot", rejected("L2 club-run"), {
        edits: [substitute("club-run", "thu-pm")],
      }),
      propose("a slot that overlaps it", rejected("L2 club-run"), {
        edits: [substitute("club-run", "thu-early")],
      }),
      propose("the slot of another session that the user can't attend", accepted(), {
        edits: [substitute("club-run", "thu-late")],
      }),
      propose("both trade places", accepted(), {
        edits: [substitute("club-run", "thu-late"), substitute("other-club", "thu-pm")],
      }),
    );
  }
});

test("the mark counts only on a fixed session that is not done", () => {
  const plan = [
    session("club-run", run, "thu-pm", 60, "key", "can't attend"),
    session("easy-run", run, "tue-pm", 40, "supporting"),
  ];
  const alternative = { edits: [substitute("club-run", "sun-am")] };
  check(
    week({ today: "thu", plan, logged: [done("club-run", { on: "wed" })] }),
    propose("done on another day", rejected("L1 club-run", "L2 club-run"), alternative),
    propose("its slot is free", accepted(), { edits: [move("easy-run", "thu-pm")] }),
  );
});

test("the note adds no session to a day that has one of the sport", () => {
  const padel = named("Padel");
  const court = slot("thu-pm", "18:00", "19:00", padel, run);
  const slots = [
    slot("tue-pm", "18:00", "19:00", padel),
    court,
    slot("thu-late", "20:00", "21:00", named("padel"), run),
  ];
  const add = withSession("sam", named("PADEL"), "thu-late", 60);
  const planned = (mark?: "fixed" | "can't attend") =>
    session("match", padel, "thu-pm", 60, "supporting", mark);
  const note = "Padel with Sam on Thursday";
  const broken = rejected("L1 sam");
  check(
    week({ today: "wed", slots, plan: [planned()], note }),
    propose("one that is ahead", broken, { assume: [add] }),
    propose("one that the proposal drops", broken, { assume: [add], edits: [drop("match")] }),
    propose("one that the note gives up", accepted(), { assume: [add, giveUp("match")] }),
    propose("one whose own slot is gone, with another that fits", broken, {
      assume: [add, without("thu-pm")],
    }),
    propose("in a slot that no one knows", rejected("L3 sam"), {
      assume: [withSession("sam", padel, "nowhere", 60)],
    }),
  );
  check(
    week({ today: "wed", slots, plan: [planned("fixed")], note }),
    propose("a fixed one", broken, { assume: [add] }),
    propose("a fixed one whose own slot is gone", rejected("L3 match"), {
      assume: [add, without("thu-pm")],
    }),
  );
  check(
    week({ today: "wed", slots, plan: [planned("can't attend")], note }),
    propose("one that the user can't attend", accepted(), { assume: [add] }),
  );
  check(
    week({ today: "thu", slots, plan: [planned()], note }),
    propose("one that the user skipped today", accepted(), { assume: [add, skip("match")] }),
  );
  const early = session("match", padel, "tue-pm", 60, "supporting");
  check(
    week({ today: "thu", slots, plan: [early], logged: [done("match", { on: "thu" })], note }),
    propose("one of Tuesday that was done today", broken, { assume: [add] }),
  );
  check(
    week({ today: "thu", slots, plan: [early], logged: [done("match")], note }),
    propose("one that was done on Tuesday", accepted(), { assume: [add] }),
  );
  const past = [{ type: "match", sport: padel, tier: "key", ratings: [{}] }] as const;
  const before = week({ today: "thu", slots, plan: [], past, note });
  const onThursday = (plannedSessionId?: string) => ({
    ...before,
    logged: before.logged.map(({ plannedSessionId: own, ...log }) => ({
      ...log,
      date: before.requestedOn,
      ...(plannedSessionId === undefined ? {} : { plannedSessionId: sessionId(plannedSessionId) }),
    })),
  });
  check(
    onThursday(before.earlierPlan[0]?.id),
    propose("one of last week's plan that was done today", broken, { assume: [add] }),
  );
  check(onThursday(), propose("one that nobody planned", accepted(), { assume: [add] }));
  check(
    onThursday("a-plan-that-is-gone"),
    propose("one whose plan is gone", accepted(), { assume: [add] }),
  );
});

test("the slot that an added session brings is a slot like any other", () => {
  const request = week({
    today: "wed",
    slots: [slot("tue-pm", "18:00", "19:00", gym), slot("sat-am", "09:00", "10:00", run)],
    plan: [strength, session("jog", run, "sat-am", 60, "key")],
    note: "Climbing with a friend on Thursday",
  });
  const late = slot("thu-late", "18:00", "20:00", climb, gym);
  const friend = withSession("friend-climb", climb, "thu-late", 60);
  const clash = rejected("L3 friend-climb", "L3 strength");
  check(
    request,
    propose("the session stands in it", accepted(), { assume: [bringing(late, friend)] }),
    propose("another session goes there too", clash, {
      assume: [bringing(late, friend)],
      edits: [move("strength", "thu-late")],
    }),
    propose("the note also takes it away", rejected("L3 friend-climb"), {
      assume: [bringing(late, friend), without("thu-late")],
    }),
    propose("its ID is the one of a slot of the template", rejected("L3 friend-climb", "L3 jog"), {
      assume: [
        bringing(
          slot("sat-am", "18:00", "20:00", climb),
          withSession("friend-climb", climb, "sat-am", 60),
        ),
      ],
    }),
  );
});

test("a field that no type knows changes nothing", () => {
  const logged = (["mon", "tue"] as const).map((on) => unplanned("lift", gym, on, 60, { legs: 9 }));
  const request = week({ today: "wed", plan: [], logged });
  const named = request.logged.map((log) => ({ ...log, aheadId: "x", start: 540 }));
  check({ ...request, logged: named }, propose("two hard days that are done", accepted()));
});
