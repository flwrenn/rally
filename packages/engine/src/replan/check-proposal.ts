import { foldLabel } from "../record/sport.ts";
import { mentionIn } from "./health-words.ts";
import type { Proposal } from "./proposal.ts";
import type { ReplanRequest } from "./request.ts";
import { GROUPS, RULES } from "./rules.ts";
import { type Break, NOTE_MENTIONS, type Review, type Verdict } from "./verdict.ts";
import { toReplanWeek } from "./week.ts";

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

/** Judges the proposals of one replan together (D85). */
export function checkProposals(request: ReplanRequest, proposals: readonly Proposal[]): Review {
  const verdicts = proposals.map((proposal) => checkProposal(request, proposal));
  const weeks = proposals.map((proposal) => weekAfter(request, proposal));
  const hasLighterWeek = proposals.some(
    ({ idea }, index) => idea === "lighter-week" && verdicts[index]?.kind === "accepted",
  );
  const mentionsHealth = verdicts.some(({ noteMentions }) => noteMentions !== "nothing");
  const isWithheld = verdicts.some(({ kind }) => kind === "withheld");
  return {
    verdicts,
    repeats: weeks.flatMap((week, index) => (weeks.indexOf(week) < index ? [index] : [])),
    lacksLighterWeek: mentionsHealth && !isWithheld && !hasLighterWeek,
  };
}

/** The sessions of the week after with their days and times, as one text to compare. */
function weekAfter(request: ReplanRequest, proposal: Proposal): string {
  const sessions = toReplanWeek(request, proposal).after.map(({ session, place }) => {
    const { id, sport, sportName, sessionType, tier, minutes } = session;
    const sportText = sportName === undefined ? sport : foldLabel(sportName);
    return JSON.stringify([
      ...[id, sport, sportText, foldLabel(sessionType), tier, minutes],
      ...[place.date, place.start ?? ""],
    ]);
  });
  return JSON.stringify([...new Set(sessions)].sort());
}

function isExplained({ rule, sessionIds }: Break, { exceptions }: Proposal): boolean {
  return (
    RULES[rule].kind === "preference" &&
    exceptions.some(
      (each) => each.rule === rule && sessionIds.includes(each.sessionId) && each.why.trim() !== "",
    )
  );
}
