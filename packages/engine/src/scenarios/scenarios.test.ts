import { expect, test } from "vitest";
import { SCENARIOS } from "./index.ts";

const cases = SCENARIOS.flatMap((scenario) => scenario.cases);

test("there are at least 30 scenarios, each under its own ID", () => {
  expect(SCENARIOS.length).toBeGreaterThanOrEqual(30);
  expect(new Set(SCENARIOS.map((scenario) => scenario.id)).size).toBe(SCENARIOS.length);
});

test("every rule decides a verdict somewhere, and every preference is also broken with a reason", () => {
  const rulesOf = (kind: string) =>
    new Set(
      cases.flatMap(({ expected }) =>
        expected.kind === kind ? expected.breaks.map((found) => found.rule) : [],
      ),
    );
  expect([...rulesOf("withheld")]).toEqual(["L5"]);
  const every = ["L1", "L2", "L3", "L4", "L5", "P1", "P2", "P3"];
  expect([...rulesOf("rejected")].sort()).toEqual(every);
  expect([...rulesOf("accepted")].sort()).toEqual(["P1", "P2", "P3"]);
});
