import { expect, test } from "vitest";
import { checkProposal, checkProposals, type Proposal } from "../index.ts";
import {
  accepted,
  add,
  blocked,
  climb,
  done,
  drop,
  giveUp,
  gym,
  move,
  propose,
  run,
  session,
  unplanned,
  week,
} from "../scenarios/build.ts";
import { bruteForceReview } from "./brute-force-checker.ts";
import { generateReplan, generateWeek } from "./generate-week.ts";
import { verdictText } from "./verdict-text.ts";

// All proposals of one replan together, and weeks told in another order.

test("the engine and the checker judge the proposals of one replan alike", () => {
  for (let seed = 1; seed <= 40_000; seed += 1) {
    const { request, proposals } = generateReplan(seed);
    const [engine, checker] = [
      checkProposals(request, proposals),
      bruteForceReview(request, proposals),
    ].map(({ verdicts, repeats, lacksLighterWeek, misnamed }) => {
      const inOrder = (places: readonly number[]) => [...places].sort((a, b) => a - b);
      const said = [verdicts.map(verdictText), inOrder(repeats), lacksLighterWeek];
      return JSON.stringify([...said, inOrder(misnamed)]);
    });
    if (engine !== checker) expect(engine, `replan ${seed}`).toBe(checker);
  }
});

test("a repeat leads to the same days and times, whatever its reasons and its idea", () => {
  const request = week({
    today: "wed",
    plan: [session("lift", gym, "thu", 60, "supporting"), session("jog", run, "fri", 60, "key")],
  });
  const of = (...edits: Proposal["edits"]) => propose("", accepted(), { edits }).proposal;
  const proposals = [
    of(),
    of(move("lift", "sat")),
    of(move("lift", "sat 09:00")),
    { ...of(move("lift", "sat")), idea: "smallest-change" } as const,
    of(move("jog", "fri"), move("lift", "sat")),
    of(drop("lift")),
    of(move("lift", "thu")),
  ];
  expect(checkProposals(request, proposals).repeats).toEqual([3, 4, 6]);
});

test("the lighter week is missing until an accepted proposal is one", () => {
  const plan = [session("lift", gym, "thu", 60, "supporting")];
  const lighter = propose("", accepted(), { idea: "lighter-week", edits: [drop("lift")] }).proposal;
  const refused = propose("", accepted(), {
    idea: "lighter-week",
    edits: [move("lift", "wed")],
  }).proposal;
  const usual = propose("", accepted()).proposal;
  const says = (note: string | undefined, continues: boolean, ...proposals: Proposal[]) =>
    checkProposals(week({ today: "wed", plan, continues, ...(note ? { note } : {}) }), proposals)
      .lacksLighterWeek;
  expect(says("My knee hurts", false, usual)).toBe(true);
  expect(says("My knee hurts", false, usual, refused)).toBe(true);
  expect(says("My knee hurts", false, usual, lighter)).toBe(false);
  expect(says("No gym today", false, usual)).toBe(false);
  expect(says("No gym today", false, usual, { ...usual, noteMentions: "health" })).toBe(true);
  expect(says("Chest pain", false, usual)).toBe(false);
  expect(says("Chest pain", true, usual)).toBe(true);
  expect(says(undefined, false)).toBe(false);
});

const say = (idea: Proposal["idea"], ...edits: Proposal["edits"]) =>
  propose("", accepted(), { idea, edits }).proposal;

test("keep everything is the name of a week that loses nothing that still fits", () => {
  const plan = [
    session("lift", gym, "tue", 60, "supporting"),
    session("climbing", climb, "fri", 60, "optional"),
    session("class", gym, "sat 09:00", 60, "supporting", "fixed"),
  ];
  const free = week({ today: "thu", plan, note: "No climbing" });
  const names = (request: typeof free, ...proposals: Proposal[]) =>
    checkProposals(request, proposals).misnamed;
  const keep = (...edits: Proposal["edits"]) => say("keep-everything", ...edits);
  // The missed session is lost as soon as nobody moves it.
  expect(names(free, keep())).toEqual([0]);
  expect(names(free, keep(move("lift", "sun")))).toEqual([]);
  expect(names(free, keep(move("lift", "sun"), drop("climbing")))).toEqual([0]);
  const givenUp = { ...keep(move("lift", "sun")), assumptions: [giveUp("climbing")] };
  expect(names(free, givenUp)).toEqual([]);
  // The days left have an hour each, and the plan fills them.
  const hours = (["thu", "fri", "sat", "sun"] as const).flatMap((day) => [
    blocked(`${day} 00:00-09:00`),
    blocked(`${day} 10:00-24:00`),
  ]);
  const full = week({
    today: "thu",
    at: "09:01",
    blocked: hours,
    plan: [...plan, session("jog", run, "sun", 60, "key")],
  });
  expect(names(full, keep())).toEqual([]);
  expect(names(full, keep(drop("climbing")))).toEqual([0]);
});

test("easier days is the name of a week with at most two sessions a day, the done ones too", () => {
  const three = [
    session("lift", gym, "sat", 60, "supporting"),
    session("jog", run, "sat", 60, "key"),
    session("climbing", climb, "sat", 60, "optional"),
  ];
  const easier = (...edits: Proposal["edits"]) => say("easier-days", ...edits);
  const names = (request: Parameters<typeof checkProposals>[0], ...proposals: Proposal[]) =>
    checkProposals(request, proposals).misnamed;
  const ahead = week({ today: "thu", plan: three });
  expect(names(ahead, easier(), easier(drop("climbing")), easier(move("lift", "sun")))).toEqual([
    0,
  ]);
  const today = week({
    today: "sat",
    plan: three,
    logged: [done("jog"), unplanned("walk", run, "sat", 30)],
  });
  expect(names(today, easier(drop("climbing")))).toEqual([0]);
  expect(names(today, easier(drop("climbing"), move("lift", "sun")))).toEqual([]);
});

test("smallest change is the name of a week that changes no more than any other accepted one", () => {
  const request = week({
    today: "wed",
    plan: [
      session("lift", gym, "tue", 60, "supporting"),
      session("jog", run, "fri", 60, "key"),
      session("climbing", climb, "sat", 60, "optional"),
    ],
    note: "Climbing on Sunday",
  });
  const small = (...edits: Proposal["edits"]) => say("smallest-change", ...edits);
  const usual = (...edits: Proposal["edits"]) => say("easier-days", ...edits);
  const names = (...proposals: Proposal[]) => checkProposals(request, proposals).misnamed;
  expect(names(small(move("lift", "thu")), usual(move("lift", "sun")))).toEqual([]);
  expect(names(small(move("lift", "thu")), usual())).toEqual([0]);
  expect(names(small(move("lift", "thu"), drop("climbing")), usual(move("jog", "sat")))).toEqual([
    0,
  ]);
  // Dropping the missed session changes nothing, and neither does a move to the same place.
  expect(names(small(drop("lift"), move("jog", "fri")), usual())).toEqual([]);
  expect(names(small(move("jog", "fri 18:00")), usual())).toEqual([0]);
  // A refused proposal has no name to check, and none to compare with.
  expect(names(small(move("lift", "thu")), usual(drop("ghost")))).toEqual([]);
  expect(names(small(move("lift", "mon")), usual())).toEqual([]);
  // A session that every proposal adds is no change of its own.
  const assumptions = [add("extra", climb, "sun", 60)];
  expect(
    names({ ...small(), assumptions }, { ...usual(drop("jog"), drop("climbing")), assumptions }),
  ).toEqual([]);
});

test("the order of a list changes no verdict, but for the note's assumptions", () => {
  const turned = <T>(list: readonly T[]): T[] => [...list].reverse();
  for (let seed = 500_001; seed <= 530_000; seed += 1) {
    const { request, proposal } = generateWeek(seed);
    const { blocked, plan, logged, earlierPlan, nextPlan } = request;
    const told = {
      ...request,
      blocked: turned(blocked),
      plan: turned(plan),
      logged: turned(logged),
      earlierPlan: turned(earlierPlan),
      nextPlan: turned(nextPlan),
    };
    const { edits, exceptions } = proposal;
    const said = { ...proposal, edits: turned(edits), exceptions: turned(exceptions) };
    const [one, other] = [checkProposal(request, proposal), checkProposal(told, said)];
    if (verdictText(one) !== verdictText(other)) {
      expect(verdictText(other), `week ${seed}`).toBe(verdictText(one));
    }
  }
});
