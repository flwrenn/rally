import { checkProposal, type Proposal, type ReplanRequest } from "../index.ts";
import { bruteForceVerdict } from "./brute-force-checker.ts";
import { verdictText } from "./verdict-text.ts";

/** Expects the engine and the brute-force checker to give one verdict. */
export function compare(request: ReplanRequest, proposal: Proposal, title: () => string): void {
  const engine = verdictText(checkProposal(request, proposal));
  const checker = verdictText(bruteForceVerdict(request, proposal));
  // Not `expect`, because only a test file may import Vitest here.
  if (engine !== checker) {
    throw new Error(`${title()}: the engine says "${engine}", the checker "${checker}"`);
  }
}
