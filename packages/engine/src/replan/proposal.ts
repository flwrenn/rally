import type { PlannedSessionId } from "../record/ids.ts";
import type { SessionSport } from "../record/sport.ts";
import type { Slot, SlotId } from "./slot.ts";
import type { PreferenceId } from "./verdict.ts";

/**
 * One change to the week, as data (D77). A substitute names only the fixed
 * session and a slot. The alternative is that same session done alone, so its
 * sport, type, tier, and minutes cannot differ (D58).
 */
export type Edit = (
  | { readonly kind: "drop" }
  | { readonly kind: "move"; readonly slotId: SlotId }
  | { readonly kind: "substitute"; readonly slotId: SlotId }
) & { readonly sessionId: PlannedSessionId; readonly reason: string };

/** What the model took from the note (D63). */
export type Assumption =
  | { readonly kind: "give-up"; readonly sessionId: PlannedSessionId }
  /** Takes away the whole slot, or only the sports it names. */
  | {
      readonly kind: "remove-slot";
      readonly slotId: SlotId;
      readonly sports?: readonly SessionSport[];
    }
  | { readonly kind: "add-slot"; readonly slot: Slot };

/** Why the proposal breaks a preference, for one session that the break names. */
export type Exception = {
  readonly rule: PreferenceId;
  readonly sessionId: PlannedSessionId;
  readonly why: string;
};

export type Proposal = {
  readonly assumptions: readonly Assumption[];
  readonly edits: readonly Edit[];
  readonly exceptions: readonly Exception[];
  /** The model's own reading: the note mentions pain, injury, or illness (D64). */
  readonly noteMentionsHealth: boolean;
};
