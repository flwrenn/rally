import { expect, test } from "vitest";
import { SCENARIOS } from "../scenarios/index.ts";
import { verdictText } from "../testing/verdict-text.ts";
import { checkProposal } from "./check-proposal.ts";

test.each(
  SCENARIOS.flatMap(({ id, request, cases }) => cases.map((each) => ({ id, request, ...each }))),
)("$id: $title", ({ request, proposal, expected }) => {
  expect(verdictText(checkProposal(request, proposal))).toBe(verdictText(expected));
});
