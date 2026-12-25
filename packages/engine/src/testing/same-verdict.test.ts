import { expect, test } from "vitest";
import { checkProposal, checkProposals, type Proposal } from "../index.ts";
import { accepted, drop, gym, move, propose, run, session, week } from "../scenarios/build.ts";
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
    ].map(({ verdicts, repeats, lacksLighterWeek }) => {
      const places = [...repeats].sort((a, b) => a - b);
      return JSON.stringify([verdicts.map(verdictText), places, lacksLighterWeek]);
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
