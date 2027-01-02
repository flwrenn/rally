import { type CalendarDate, checkProposal, type ReplanRequest, toReplanRequest } from "../index.ts";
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

/** The same week, some days later. */
export function later(request: ReplanRequest, days: number): ReplanRequest {
  const shift = (date: CalendarDate) =>
    new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10) as CalendarDate;
  const all = <T extends { readonly date: CalendarDate }>(dated: readonly T[]) =>
    dated.map((each) => ({ ...each, date: shift(each.date) }));
  const { slots, plan, logged, earlierPlan, weekStart, requestedOn } = request;
  const parsed = toReplanRequest({
    ...request,
    weekStart: shift(weekStart),
    requestedOn: shift(requestedOn),
    slots: all(slots),
    plan: all(plan),
    logged: all(logged),
    earlierPlan: all(earlierPlan),
  });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
  return parsed.value;
}
