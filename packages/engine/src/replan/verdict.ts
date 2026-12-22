import type { PlannedSessionId } from "../record/ids.ts";

export type LimitId = "L1" | "L2" | "L3" | "L4" | "L5";
export type PreferenceId = "P1" | "P2" | "P3";
export type RuleId = LimitId | PreferenceId;

/** One place where a proposal breaks a rule, with the planned sessions concerned. */
export type Break = {
  readonly rule: RuleId;
  readonly sessionIds: readonly PlannedSessionId[];
};

/**
 * The engine's answer to a proposal. `breaks` lists what led to a stop or a
 * rejection. On an accepted proposal it lists the preferences that the
 * proposal breaks and says why.
 */
export type Verdict = {
  readonly kind: "stopped" | "rejected" | "accepted";
  readonly breaks: readonly Break[];
};
