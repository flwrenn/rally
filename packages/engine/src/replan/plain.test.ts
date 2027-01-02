import { expect, test } from "vitest";
import { SCENARIOS } from "../scenarios/index.ts";
import { check } from "../testing/check.ts";
import { checkProposals } from "./check-proposal.ts";
import { toReplanRequest } from "./request.ts";

const trap = (name: string, enumerable: boolean): PropertyDescriptor => ({
  enumerable,
  get: () => {
    throw new Error(`${name} was read`);
  },
});

/**
 * The same value, all the way down, with each field hidden from a spread. Each
 * object also has a field that no type knows, and the ones that its type rules
 * out, and nobody may read any of them.
 */
function odd<T>(given: T): T {
  if (Array.isArray(given)) return given.map(odd) as T;
  if (typeof given !== "object" || given === null) return given;
  const hidden = Object.entries(given).map(([name, value]) => [name, { value: odd(value) }]);
  const ruledOut = [
    ...("sport" in given && given.sport !== "other" ? ["sportName"] : []),
    ...("fixed" in given && !given.fixed ? ["cantAttend"] : []),
  ].map((name) => [name, trap(name, false)]);
  const fields = Object.fromEntries([...hidden, ...ruledOut, ["aheadId", trap("aheadId", true)]]);
  return Object.defineProperties({}, fields) as T;
}

test("what an object carries beyond its known fields changes nothing", () => {
  for (const { request, cases } of SCENARIOS) {
    const given = odd(request);
    const parsed = toReplanRequest(given);
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
    const oddCases = cases.map((each) => ({ ...each, proposal: odd(each.proposal) }));
    check(given, ...oddCases);
    check(parsed.value, ...oddCases);
    const proposals = cases.map(({ proposal }) => proposal);
    const usual = checkProposals(request, proposals);
    expect(checkProposals(given, proposals.map(odd))).toEqual(usual);
  }
});

test("the odd copy is odd", () => {
  const given = odd({ sport: "gym", fixed: false, minutes: 60 });
  expect(Object.keys(given)).toEqual(["aheadId"]);
  expect(given.minutes).toBe(60);
  for (const name of ["aheadId", "sportName", "cantAttend"]) {
    expect(() => Reflect.get(given, name)).toThrow(`${name} was read`);
  }
});
