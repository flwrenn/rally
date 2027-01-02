import { mentionIn } from "./health-words.ts";
import type { Proposal } from "./proposal.ts";
import type { ReplanRequest } from "./request.ts";
import { GROUPS, RULES } from "./rules.ts";
import { type Break, NOTE_MENTIONS, type Verdict } from "./verdict.ts";
import { isBlank, toReplanWeek } from "./week.ts";

/** Judges a proposal by every rule. "How the engine reads the rules" in docs/RULES.md says how. */
export function checkProposal(request: ReplanRequest, proposal: Proposal): Verdict {
  // Either signal is enough, so the more serious of the two counts (D64).
  const signals = [mentionIn(request.note ?? ""), proposal.noteMentions];
  const noteMentions =
    [...NOTE_MENTIONS].reverse().find((each) => signals.includes(each)) ?? "nothing";
  if (noteMentions === "emergency" && !request.continuesPastEmergency) {
    return { kind: "withheld", noteMentions, breaks: [{ rule: "L5", sessionIds: [] }] };
  }

  const week = toReplanWeek(request, proposal);
  const explained: Break[] = [];
  for (const group of GROUPS) {
    const found = Object.values(RULES)
      .filter((rule) => rule.group === group)
      .flatMap((rule) => rule.breaks(week));
    const unexplained = found.filter((each) => !isExplained(each, proposal));
    if (unexplained.length > 0) return { kind: "rejected", noteMentions, breaks: unexplained };
    explained.push(...found);
  }
  return { kind: "accepted", noteMentions, breaks: explained };
}

function isExplained({ rule, sessionIds }: Break, { exceptions }: Proposal): boolean {
  return (
    RULES[rule].kind === "preference" &&
    exceptions.some(
      (each) => each.rule === rule && sessionIds.includes(each.sessionId) && !isBlank(each.why),
    )
  );
}
