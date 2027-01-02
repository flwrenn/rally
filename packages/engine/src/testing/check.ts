import { checkProposal, type ReplanRequest } from "../index.ts";
import type { ScenarioCase } from "../scenarios/build.ts";
import { verdictText } from "./verdict-text.ts";

/** Expects the verdict of each case, for one week. */
export function check(request: ReplanRequest, ...cases: ScenarioCase[]): void {
  for (const { title, proposal, expected } of cases) {
    const said = verdictText(checkProposal(request, proposal));
    const wanted = verdictText(expected);
    // Not `expect`, because only a test file may import Vitest here.
    if (said !== wanted) throw new Error(`${title}: expected "${wanted}", got "${said}"`);
  }
}
