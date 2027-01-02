import type { PlannedSessionId } from "../record/ids.ts";

export type LimitId = "L1" | "L2" | "L3" | "L4" | "L5";
export type PreferenceId = "P1" | "P2" | "P3";
export type RuleId = LimitId | PreferenceId;

/** One place where a proposal breaks a rule, with the planned sessions concerned. */
export type Break = {
  readonly rule: RuleId;
  readonly sessionIds: readonly PlannedSessionId[];
};

/** What a note can mention, from the least to the most serious. Health is pain, injury, or illness (D64). */
export const NOTE_MENTIONS = ["nothing", "health", "emergency"] as const;

export type NoteMention = (typeof NOTE_MENTIONS)[number];

/**
 * The engine's answer to a proposal. A proposal is withheld when the note
 * mentions an emergency sign and the user has not chosen to continue. `breaks`
 * lists what led to that or to a rejection. On an accepted proposal it lists the preferences that the
 * proposal breaks and says why.
 */
export type Verdict = {
  readonly kind: "withheld" | "rejected" | "accepted";
  /** The app points to a professional, or to medical help first. */
  readonly noteMentions: NoteMention;
  readonly breaks: readonly Break[];
};

/** The engine's answer to all the proposals of one replan (D85). */
export type Review = {
  /** One for each proposal, in the same order. */
  readonly verdicts: readonly Verdict[];
  /** The places in the list of the proposals that lead to the same week as an earlier one. */
  readonly repeats: readonly number[];
  /** The note calls for a lighter week, and no accepted proposal is one. */
  readonly lacksLighterWeek: boolean;
  /** The places in the list of the accepted proposals that do not do what their idea says (D94). */
  readonly misnamed: readonly number[];
};
