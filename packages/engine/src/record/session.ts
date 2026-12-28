import { isUserId, type UserId } from "./ids.ts";
import { check, type Issue } from "./parsed.ts";
import {
  isSessionType,
  isSport,
  isSportName,
  normalizeLabel,
  type SessionSport,
  type SessionType,
  SPORTS,
} from "./sport.ts";
import { type CalendarDate, isCalendarDate, isMinutes, type Minutes } from "./time.ts";

/** The fields planned and logged sessions share, as a boundary sends them. */
export type SessionInput = {
  userId: string;
  date: string;
  sport: string;
  sportName?: string | undefined;
  sessionType: string;
};

export type SessionFields = {
  readonly userId: UserId;
  readonly date: CalendarDate;
  readonly sessionType: SessionType;
} & SessionSport;

export const idProblem = "must be non-empty text without whitespace";
const sportNameProblem = "must be a one-line label that is not a sport in the list";

export function parseSessionFields(
  issues: Issue[],
  input: SessionInput,
): SessionFields | undefined {
  const userId = check(issues, "userId", input.userId, isUserId, idProblem);
  const date = check(
    issues,
    "date",
    input.date,
    isCalendarDate,
    "must be a real day as YYYY-MM-DD",
  );
  const sessionType = check(
    issues,
    "sessionType",
    normalizeLabel(input.sessionType),
    isSessionType,
    "must be a one-line label",
  );
  const sport = parseSessionSport(issues, input);
  if (userId === undefined || date === undefined || sessionType === undefined) return undefined;
  if (sport === undefined) return undefined;
  return { userId, date, sessionType, ...sport };
}

export function parseSessionSport(
  issues: Issue[],
  input: Pick<SessionInput, "sport" | "sportName">,
): SessionSport | undefined {
  const { sport, sportName } = input;
  if (!isSport(sport)) {
    issues.push({ field: "sport", problem: `must be one of ${SPORTS.join(", ")}` });
    // No sport accepts a name that is not a label, so it is reported with the sport.
    if (sportName !== undefined && !isSportName(normalizeLabel(sportName))) {
      issues.push({ field: "sportName", problem: sportNameProblem });
    }
    return undefined;
  }
  if (sport !== "other") {
    if (sportName === undefined) return { sport };
    issues.push({ field: "sportName", problem: "is only for a sport that is not in the list" });
    return undefined;
  }
  const name = check(
    issues,
    "sportName",
    normalizeLabel(sportName ?? ""),
    isSportName,
    sportNameProblem,
  );
  return name === undefined ? undefined : { sport, sportName: name };
}

export function checkMinutes(issues: Issue[], minutes: number): Minutes | undefined {
  return check(
    issues,
    "minutes",
    minutes,
    isMinutes,
    "must be a whole number from 1 to 2147483647",
  );
}
