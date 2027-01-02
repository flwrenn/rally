import type { PlannedSessionId } from "../record/ids.ts";
import type { SessionSport, SessionType } from "../record/sport.ts";
import type { CalendarDate, Minutes } from "../record/time.ts";
import type { Slot, SlotId } from "./slot.ts";
import type { NoteMention, PreferenceId } from "./verdict.ts";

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

/**
 * A session that the note names by its sport and day (D59). It has no tier,
 * because it always joins the week as optional.
 */
export type NamedSession = SessionSport & {
  readonly id: PlannedSessionId;
  readonly slotId: SlotId;
  readonly sessionType: SessionType;
  readonly minutes: Minutes;
  /** What the note leaves out, and the user's logged sessions of the sport supply. */
  readonly fromLogs: readonly ("sessionType" | "minutes")[];
};

/** What the model took from the note (D63). */
export type Assumption =
  | { readonly kind: "give-up"; readonly sessionId: PlannedSessionId }
  /** The user skipped a session of today, so it is missed and its slot has passed (D62, D66). */
  | { readonly kind: "skip"; readonly sessionId: PlannedSessionId }
  /** Takes away the whole slot, or only the sports it names. */
  | {
      readonly kind: "remove-slot";
      readonly slotId: SlotId;
      readonly sports?: readonly SessionSport[];
    }
  | { readonly kind: "add-slot"; readonly slot: Slot }
  | {
      readonly kind: "add-session";
      readonly session: NamedSession;
      /** The slot that only this session brings. The lighter week has neither of them (D59, D64). */
      readonly slot?: Slot;
    }
  /** Which of the two goes first on a day that has both (D67). */
  | {
      readonly kind: "order";
      readonly date: CalendarDate;
      readonly first: "strength" | "endurance";
    };

/** Why the proposal breaks a preference, for one session that the break names. */
export type Exception = {
  readonly rule: PreferenceId;
  readonly sessionId: PlannedSessionId;
  readonly why: string;
};

export type Proposal = {
  /** The lighter week that a note about pain, injury, or illness calls for, or an ordinary replan (D64). */
  readonly week: "lighter" | "ordinary";
  readonly assumptions: readonly Assumption[];
  readonly edits: readonly Edit[];
  readonly exceptions: readonly Exception[];
  /** The model's own reading of the note (D64). */
  readonly noteMentions: NoteMention;
};
