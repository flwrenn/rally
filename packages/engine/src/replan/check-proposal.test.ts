import { expect, test } from "vitest";
import { SCENARIOS } from "../scenarios/index.ts";
import { checkProposal } from "./check-proposal.ts";
import type { Verdict } from "./verdict.ts";

/** The verdict as text, without the order of breaks or of the sessions in one. */
function told({ kind, breaks }: Verdict): string[] {
  return [
    kind,
    ...breaks.map(({ rule, sessionIds }) => [rule, ...[...sessionIds].sort()].join(" ")).sort(),
  ];
}

for (const { id, title, request, cases } of SCENARIOS) {
  test(`${id}: ${title}`, () => {
    for (const { title: proposal, proposal: proposed, expected } of cases) {
      expect(told(checkProposal(request, proposed)), proposal).toEqual(told(expected));
    }
  });
}
