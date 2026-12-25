import type { Unconfirmed, UsableConfirmation } from "./confirmation.ts";
import { isPlannedSessionId, type PlannedSessionId, type UserId } from "./ids.ts";
import { check, type Issue, type Parsed } from "./parsed.ts";
import { checkMinutes, idProblem, parseSessionFields, type SessionInput } from "./session.ts";
import type { SessionSport, SessionType } from "./sport.ts";
import { type CalendarDate, type Instant, isInstant, type Minutes } from "./time.ts";

export const TIERS = ["key", "supporting", "optional"] as const;

/** The user assigns a tier to each planned session, with no default (D46). */
export type Tier = (typeof TIERS)[number];

type PlannedSessionFields = {
  readonly id: PlannedSessionId;
  readonly userId: UserId;
  readonly date: CalendarDate;
  readonly sessionType: SessionType;
  readonly tier: Tier;
  /** Required, because a session must fit the open hours of its day whole (D40, D83). */
  readonly minutes: Minutes;
} & SessionSport;

/** A planned session the app may use: entered by hand, or extracted and then confirmed. */
export type PlannedSession = PlannedSessionFields & { readonly confirmation: UsableConfirmation };

/** A planned session the AI extracted and the user has not confirmed. Nothing may use it. */
export type UnconfirmedPlannedSession = PlannedSessionFields & {
  readonly confirmation: Unconfirmed;
};

export type PlannedSessionInput = SessionInput & {
  id: string;
  tier: string;
  minutes: number;
  confirmation: { kind: "entered" } | { kind: "confirmed"; confirmedAt: string };
};

export function isTier(value: unknown): value is Tier {
  return TIERS.some((tier) => tier === value);
}

export function toPlannedSession(input: PlannedSessionInput): Parsed<PlannedSession> {
  const issues: Issue[] = [];
  const id = check(issues, "id", input.id, isPlannedSessionId, idProblem);
  const fields = parseSessionFields(issues, input);
  const tier = check(issues, "tier", input.tier, isTier, `must be one of ${TIERS.join(", ")}`);
  const minutes = checkMinutes(issues, input.minutes);
  const confirmation = parseConfirmation(issues, input.confirmation);
  if (issues.length > 0 || id === undefined || fields === undefined) return { ok: false, issues };
  if (tier === undefined || minutes === undefined || confirmation === undefined) {
    return { ok: false, issues };
  }
  return { ok: true, value: { ...fields, id, tier, minutes, confirmation } };
}

function parseConfirmation(
  issues: Issue[],
  confirmation: PlannedSessionInput["confirmation"],
): UsableConfirmation | undefined {
  switch (confirmation.kind) {
    case "entered":
      return { kind: "entered" };
    case "confirmed": {
      const confirmedAt = check(
        issues,
        "confirmation.confirmedAt",
        confirmation.confirmedAt,
        isInstant,
        "must be a UTC time such as 2026-12-06T09:30:00.000Z",
      );
      return confirmedAt === undefined ? undefined : { kind: "confirmed", confirmedAt };
    }
    default: {
      // A stored row can still say "unconfirmed" when its caller is not typed.
      const unexpected: never = confirmation;
      void unexpected;
      issues.push({ field: "confirmation", problem: "must be entered or confirmed to be usable" });
      return undefined;
    }
  }
}

/** The one confirmation the user gives to a session the AI extracted (D9). */
export function confirmPlannedSession(
  session: UnconfirmedPlannedSession,
  at: Instant,
): PlannedSession {
  return { ...session, confirmation: { kind: "confirmed", confirmedAt: at } };
}
