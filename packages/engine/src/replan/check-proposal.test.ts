import { expect, test } from "vitest";
import { SCENARIOS } from "../scenarios/index.ts";
import { verdictText } from "../testing/verdict-text.ts";
import { checkProposal } from "./check-proposal.ts";

for (const { id, title, request, cases } of SCENARIOS) {
  test(`${id}: ${title}`, () => {
    for (const { title: proposal, proposal: proposed, expected } of cases) {
      expect(verdictText(checkProposal(request, proposed)), proposal).toBe(verdictText(expected));
    }
  });
}
