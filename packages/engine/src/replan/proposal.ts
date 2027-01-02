import type { PlannedSessionId } from "../record/ids.ts";
import type { SessionSport, SessionType } from "../record/sport.ts";
import type { CalendarDate, Minutes } from "../record/time.ts";
import type { Place, TimeSpan } from "./blocked-time.ts";
import type { NoteMention, PreferenceId } from "./verdict.ts";

/**
 * One change to the week, as data (D77). A substitute names only the fixed
 * session, a day, and maybe a start time. The alternative is that same session
 * done alone, so its sport, type, tier, and minutes cannot differ (D58).
 */
export type Edit = (
  | { readonly kind: "drop" }
  | ({ readonly kind: "move" } & Place)
  | ({ readonly kind: "substitute" } & Place)
) & { readonly sessionId: PlannedSessionId; readonly reason: string };

/**
 * A session that the note adds by its sport and day (D59). It has no tier,
 * because it always joins the week as optional.
 */
export type AddedSession = SessionSport &
  Place & {
    readonly id: PlannedSessionId;
    readonly sessionType: SessionType;
    readonly minutes: Minutes;
    /** What the note leaves out, and the user's logged sessions of the sport supply. */
    readonly fromLogs: readonly ("sessionType" | "minutes")[];
    /** The note asks for one more session of the sport on a day that has one (D87). */
    readonly isExtra: boolean;
  };

/** What the model took from the note (D63). Of several about one session, the last one counts. */
export type Assumption =
  | { readonly kind: "give-up"; readonly sessionId: PlannedSessionId }
  /** The user skipped a session of today, so it is missed and its hours have passed (D62, D66). */
  | { readonly kind: "skip"; readonly sessionId: PlannedSessionId }
  /** The note marks a fixed session "can't attend" (D88). */
  | { readonly kind: "cannot-attend"; readonly sessionId: PlannedSessionId }
  /** The note puts a planned session on a day, as in "long run on Sunday instead" (D87). */
  | ({ readonly kind: "put"; readonly sessionId: PlannedSessionId } & Place)
  | { readonly kind: "add-session"; readonly session: AddedSession }
  | ({ readonly kind: "block" } & TimeSpan)
  | ({ readonly kind: "open" } & TimeSpan)
  /** Which of the two goes first on a day that has both (D67). */
  | {
      readonly kind: "order";
      readonly date: CalendarDate;
      readonly first: "strength" | "endurance";
    };

/** Why the proposal breaks a preference. It names the sessions of the break that it explains (D89). */
export type Exception = {
  readonly rule: PreferenceId;
  readonly sessionIds: readonly PlannedSessionId[];
  readonly why: string;
};

/** What a proposal tries to do, so that the proposals of one replan differ (D85). */
export const IDEAS = ["keep-everything", "easier-days", "smallest-change", "lighter-week"] as const;

export type Idea = (typeof IDEAS)[number];

export type Proposal = {
  readonly idea: Idea;
  readonly assumptions: readonly Assumption[];
  readonly edits: readonly Edit[];
  readonly exceptions: readonly Exception[];
  /** The model's own reading of the note (D64). */
  readonly noteMentions: NoteMention;
};
