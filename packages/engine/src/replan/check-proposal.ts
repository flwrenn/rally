import { foldLabel } from "../record/sport.ts";
import { mentionIn } from "./health-words.ts";
import { doesWhatItSays } from "./ideas.ts";
import type { Proposal } from "./proposal.ts";
import type { ReplanRequest } from "./request.ts";
import { GROUPS, RULES } from "./rules.ts";
import {
  type Break,
  NOTE_MENTIONS,
  type NoteMention,
  type Review,
  type Verdict,
} from "./verdict.ts";
import { isBlank, type ReplanWeek, toReplanWeek } from "./week.ts";

/** Judges a proposal by every rule. "How the engine reads the rules" in docs/RULES.md says how. */
export function checkProposal(request: ReplanRequest, proposal: Proposal): Verdict {
  return judge(request, proposal, proposal.noteMentions);
}

function judge(request: ReplanRequest, proposal: Proposal, reading: NoteMention): Verdict {
  // Either signal is enough (D64).
  const noteMentions = mostSerious([mentionIn(request.note ?? ""), reading]);
  if (noteMentions === "emergency" && !request.continuesPastEmergency) {
    return { kind: "withheld", noteMentions, breaks: [{ rule: "L5", sessionIds: [] }] };
  }

  const week = toReplanWeek(request, proposal);
  let explained: Break[] = [];
  for (const group of GROUPS) {
    const found = Object.values(RULES)
      .filter((rule) => rule.group === group)
      .flatMap((rule) => rule.breaks(week));
    const unexplained = found.filter((each) => !isExplained(each, proposal));
    if (unexplained.length > 0) return { kind: "rejected", noteMentions, breaks: unexplained };
    explained = explained.concat(found);
  }
  return { kind: "accepted", noteMentions, breaks: explained };
}

function mostSerious(readings: readonly NoteMention[]): NoteMention {
  return NOTE_MENTIONS.filter((each) => readings.includes(each)).at(-1) ?? "nothing";
}

/** Judges the proposals of one replan together (D85). */
export function checkProposals(request: ReplanRequest, proposals: readonly Proposal[]): Review {
  // They all answer one note, so an emergency sign that one of them reads withholds them all.
  const reading = mostSerious(proposals.map(({ noteMentions }) => noteMentions));
  const verdicts = proposals.map((proposal) => judge(request, proposal, reading));
  const judged = proposals.map((proposal) => toReplanWeek(request, proposal));
  const weeks = judged.map(weekAfter);
  const isAccepted = (index: number) => verdicts[index]?.kind === "accepted";
  const accepted = judged.filter((_, index) => isAccepted(index));
  const hasLighterWeek = proposals.some(
    ({ idea }, index) => idea === "lighter-week" && isAccepted(index),
  );
  const mentionsHealth = verdicts.some(({ noteMentions }) => noteMentions !== "nothing");
  const isWithheld = verdicts.some(({ kind }) => kind === "withheld");
  return {
    verdicts,
    repeats: weeks.flatMap((week, index) => (weeks.indexOf(week) < index ? [index] : [])),
    lacksLighterWeek: mentionsHealth && !isWithheld && !hasLighterWeek,
    misnamed: judged.flatMap((week, index) =>
      isAccepted(index) && !doesWhatItSays(week, accepted) ? [index] : [],
    ),
  };
}

/** The sessions of the week after with their days and times, as one text to compare. */
function weekAfter({ after }: ReplanWeek): string {
  const sessions = after.map(({ session, place }) => {
    const { id, sport, sportName, sessionType, tier, minutes } = session;
    const sportText = sportName === undefined ? sport : foldLabel(sportName);
    return JSON.stringify([
      ...[id, sport, sportText, foldLabel(sessionType), tier, minutes],
      ...[place.date, place.start ?? ""],
    ]);
  });
  return JSON.stringify(sessions.sort());
}

function isExplained({ rule, sessionIds }: Break, { exceptions }: Proposal): boolean {
  return (
    RULES[rule].kind === "preference" &&
    exceptions.some(
      (each) => each.rule === rule && isSameSet(each.sessionIds, sessionIds) && !isBlank(each.why),
    )
  );
}

function isSameSet<T>(some: readonly T[], others: readonly T[]): boolean {
  return some.every((each) => others.includes(each)) && others.every((each) => some.includes(each));
}
