import { expect, test } from "vitest";
import { checkProposal } from "../index.ts";
import { SCENARIOS } from "../scenarios/index.ts";
import { bruteForceVerdict } from "./brute-force-checker.ts";
import { generateWeek } from "./generate-week.ts";
import { verdictText } from "./verdict-text.ts";

// `pnpm score` runs many more. These are enough to notice a changed rule.
const WEEKS = 100_000;

test("the engine and the brute-force checker give the same verdict on generated weeks", () => {
  for (let seed = 1; seed <= WEEKS; seed += 1) {
    const { request, proposal } = generateWeek(seed);
    const engine = verdictText(checkProposal(request, proposal));
    const checker = verdictText(bruteForceVerdict(request, proposal));
    // An `expect` for each week would take longer than both verdicts.
    if (engine !== checker) expect(engine, `week ${seed}`).toBe(checker);
  }
}, 300_000);

test("the brute-force checker gives every scenario its expected verdict", () => {
  for (const { id, request, cases } of SCENARIOS) {
    for (const { title, proposal, expected } of cases) {
      const verdict = verdictText(bruteForceVerdict(request, proposal));
      expect(verdict, `${id}, ${title}`).toBe(verdictText(expected));
    }
  }
});
