import { expect, test } from "vitest";
import { checkProposal } from "../index.ts";
import { bruteForceVerdict } from "./brute-force-checker.ts";
import { generateWeek } from "./generate-week.ts";
import { verdictText } from "./verdict-text.ts";

// A second file, because Vitest runs files side by side and tests in one file in turn.
test("the engine and the brute-force checker agree on the next generated weeks", () => {
  for (let seed = 100_001; seed <= 200_000; seed += 1) {
    const { request, proposal } = generateWeek(seed);
    const engine = verdictText(checkProposal(request, proposal));
    const checker = verdictText(bruteForceVerdict(request, proposal));
    if (engine !== checker) expect(engine, `week ${seed}`).toBe(checker);
  }
}, 300_000);
