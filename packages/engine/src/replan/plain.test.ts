import { expect, test } from "vitest";
import type { ScenarioCase } from "../scenarios/build.ts";
import { SCENARIOS } from "../scenarios/index.ts";
import { check } from "../testing/check.ts";
import { type ReplanRequest, toReplanRequest } from "./request.ts";

/** The same object with each field hidden from a spread, and with one more that nobody may read. */
function odd<T extends object>(given: T): T {
  const hidden = Object.entries(given).map(([name, value]) => [name, { value }] as const);
  const stray = {
    enumerable: true,
    get: () => {
      throw new Error("a stray field was read");
    },
  };
  return Object.defineProperties({}, { ...Object.fromEntries(hidden), aheadId: stray }) as T;
}

const LISTS = ["blocked", "plan", "logged", "earlierPlan", "nextPlan"];

/** The same case, with odd sessions in place of those that the note adds. */
function withOddSessions(one: ScenarioCase): ScenarioCase {
  const assumptions = one.proposal.assumptions.map((each) =>
    each.kind === "add-session" ? { ...each, session: odd(each.session) } : each,
  );
  return { ...one, proposal: { ...one.proposal, assumptions } };
}

test("what a session carries beyond its known fields changes nothing", () => {
  for (const { request, cases } of SCENARIOS) {
    const fields = Object.entries(request).map(([name, value]) => [
      name,
      LISTS.includes(name) && Array.isArray(value) ? value.map(odd) : value,
    ]);
    const given = Object.fromEntries(fields) as ReplanRequest;
    expect(toReplanRequest(given).ok).toBe(true);
    check(given, ...cases.map(withOddSessions));
  }
});
