import type { Proposal, ReplanRequest } from "../index.ts";
import { SCENARIOS } from "../scenarios/index.ts";

/** A proposal for a week, whose verdict something that has nothing to do with it may not change. */
export type Situation = {
  readonly title: string;
  readonly request: ReplanRequest;
  readonly proposal: Proposal;
};

/** A note that mentions nothing, for a week that has assumptions and no note of its own. */
export const NOTE = "About this week";

export const SITUATIONS: readonly Situation[] = SCENARIOS.flatMap(({ id, request, cases }) =>
  cases.map(({ title, proposal }) => ({ title: `${id}, ${title}`, request, proposal })),
);
