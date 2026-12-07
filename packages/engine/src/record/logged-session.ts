import {
  isLoggedSessionId,
  isPlannedSessionId,
  type LoggedSessionId,
  type PlannedSessionId,
  type UserId,
} from "./ids.ts";
import { check, type Issue, type Parsed } from "./parsed.ts";
import {
  type BodyAreaRating,
  type BodyAreaRatings,
  type Effort,
  isBodyAreaRating,
  isEffort,
} from "./ratings.ts";
import { checkMinutes, idProblem, parseSessionFields, type SessionInput } from "./session.ts";
import type { SessionSport, SessionType } from "./sport.ts";
import type { CalendarDate, Minutes } from "./time.ts";

type LoggedSessionFields = {
  readonly id: LoggedSessionId;
  readonly userId: UserId;
  readonly date: CalendarDate;
  readonly sessionType: SessionType;
  readonly minutes: Minutes;
  readonly effort: Effort;
  /** The planned session this one carried out. Absent for a session that was not planned. */
  readonly plannedSessionId?: PlannedSessionId;
};

/**
 * A session that happened. Sport-specific detail (D10, D11) will hang on the
 * sport, which is why the sport stays a tag at the top of the session.
 */
export type LoggedSession = LoggedSessionFields &
  SessionSport & { readonly ratings: BodyAreaRatings };

type RatingInput = number | undefined;

export type LoggedSessionInput = SessionInput & {
  id: string;
  minutes: number;
  effort: number;
  ratings?:
    | {
        breathing?: RatingInput;
        legs?: RatingInput;
        upperBody?: RatingInput;
      }
    | undefined;
  plannedSessionId?: string | undefined;
};

const ratingProblem = "must be a whole number from 0 to 10";

// JSON.parse("-0") yields -0. The guards refuse it because JSON writes it back
// as 0, and 0 is what the sender meant.
function withoutNegativeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

function checkRating(
  issues: Issue[],
  area: keyof BodyAreaRatings,
  value: RatingInput,
): BodyAreaRating | undefined {
  if (value === undefined) return undefined;
  return check(
    issues,
    `ratings.${area}`,
    withoutNegativeZero(value),
    isBodyAreaRating,
    ratingProblem,
  );
}

export function toLoggedSession(input: LoggedSessionInput): Parsed<LoggedSession> {
  const issues: Issue[] = [];
  const id = check(issues, "id", input.id, isLoggedSessionId, idProblem);
  const fields = parseSessionFields(issues, input);
  const minutes = checkMinutes(issues, input.minutes);
  const effort = check(
    issues,
    "effort",
    withoutNegativeZero(input.effort),
    isEffort,
    ratingProblem,
  );
  const plannedSessionId =
    input.plannedSessionId === undefined
      ? undefined
      : check(issues, "plannedSessionId", input.plannedSessionId, isPlannedSessionId, idProblem);

  const breathing = checkRating(issues, "breathing", input.ratings?.breathing);
  const legs = checkRating(issues, "legs", input.ratings?.legs);
  const upperBody = checkRating(issues, "upperBody", input.ratings?.upperBody);

  if (issues.length > 0 || id === undefined || fields === undefined) return { ok: false, issues };
  if (minutes === undefined || effort === undefined) return { ok: false, issues };

  const ratings = {
    ...(breathing === undefined ? {} : { breathing }),
    ...(legs === undefined ? {} : { legs }),
    ...(upperBody === undefined ? {} : { upperBody }),
  };
  return {
    ok: true,
    value: {
      ...fields,
      id,
      minutes,
      effort,
      ...(plannedSessionId === undefined ? {} : { plannedSessionId }),
      ratings,
    },
  };
}
