import type { Proposal } from "./proposal.ts";
import type { ReplanRequest } from "./request.ts";
import { GROUPS, RULES } from "./rules.ts";
import type { Break, Verdict } from "./verdict.ts";
import { toReplanWeek } from "./week.ts";

/** Judges a proposal by every rule. "How the engine reads the rules" in docs/RULES.md says how. */
export function checkProposal(request: ReplanRequest, proposal: Proposal): Verdict {
  const week = toReplanWeek(request, proposal);
  const explained: Break[] = [];
  for (const group of GROUPS) {
    const found = Object.values(RULES)
      .filter((rule) => rule.group === group)
      .flatMap((rule) => rule.breaks(week));
    const unexplained = found.filter((each) => !isExplained(each, proposal));
    if (unexplained.length > 0) {
      return { kind: group === "note" ? "stopped" : "rejected", breaks: unexplained };
    }
    explained.push(...found);
  }
  return { kind: "accepted", breaks: explained };
}

function isExplained({ rule, sessionIds }: Break, { exceptions }: Proposal): boolean {
  return (
    RULES[rule].kind === "preference" &&
    exceptions.some(
      (each) => each.rule === rule && sessionIds.includes(each.sessionId) && each.why.trim() !== "",
    )
  );
}
