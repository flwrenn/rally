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
import {
  type ClimbingSport,
  isClimbingSport,
  isSport,
  type KnownSport,
  type SessionType,
  type SportName,
} from "./sport.ts";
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

type RatingsWithoutFingers = BodyAreaRatings & { readonly fingers?: never };

/**
 * A session that happened. Its sport decides which body-area ratings it may
 * hold. Sport-specific detail (D10, D11) belongs in the same variants.
 */
export type LoggedSession = LoggedSessionFields &
  (
    | {
        readonly sport: ClimbingSport;
        readonly sportName?: never;
        readonly ratings: BodyAreaRatings;
      }
    | {
        readonly sport: Exclude<KnownSport, ClimbingSport>;
        readonly sportName?: never;
        readonly ratings: RatingsWithoutFingers;
      }
    | {
        readonly sport: "other";
        readonly sportName: SportName;
        readonly ratings: RatingsWithoutFingers;
      }
  );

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
        fingers?: RatingInput;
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
  const fingers = checkRating(issues, "fingers", input.ratings?.fingers);
  if (fingers !== undefined && isSport(input.sport) && !isClimbingSport(input.sport)) {
    issues.push({ field: "ratings.fingers", problem: "is rated for climbing only" });
  }

  if (issues.length > 0 || id === undefined || fields === undefined) return { ok: false, issues };
  if (minutes === undefined || effort === undefined) return { ok: false, issues };

  const session = {
    id,
    userId: fields.userId,
    date: fields.date,
    sessionType: fields.sessionType,
    minutes,
    effort,
    ...(plannedSessionId === undefined ? {} : { plannedSessionId }),
  };
  const ratings = {
    ...(breathing === undefined ? {} : { breathing }),
    ...(legs === undefined ? {} : { legs }),
    ...(upperBody === undefined ? {} : { upperBody }),
  };
  if (fields.sport === "other") {
    return {
      ok: true,
      value: { ...session, sport: "other", sportName: fields.sportName, ratings },
    };
  }
  const sport = fields.sport;
  if (isClimbingSport(sport)) {
    const climbing = { ...ratings, ...(fingers === undefined ? {} : { fingers }) };
    return { ok: true, value: { ...session, sport, ratings: climbing } };
  }
  return { ok: true, value: { ...session, sport, ratings } };
}
