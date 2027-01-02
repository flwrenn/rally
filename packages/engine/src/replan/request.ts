import type { PlannedSessionId } from "../record/ids.ts";
import type { LoggedSession } from "../record/logged-session.ts";
import { check, type Issue, type Parsed } from "../record/parsed.ts";
import type { PlannedSession } from "../record/planned-session.ts";
import { type CalendarDate, isCalendarDate } from "../record/time.ts";
import { type BlockedTime, isTimeOfDay, type TimeOfDay } from "./blocked-time.ts";

/**
 * A planned session of the week, with the fields that D61, D83, and D92 add to
 * the record at milestone 3. Only a fixed session can be marked "can't attend".
 */
export type WeekSession = PlannedSession & {
  readonly start?: TimeOfDay;
  /** The user planned it in hours that were blocked then, so it may stay there (D92). */
  readonly inBlockedTime: boolean;
} & ({ readonly fixed: false } | { readonly fixed: true; readonly cantAttend: boolean });

/** Everything the engine needs to judge a proposal for one week, from Monday to Sunday. */
export type ReplanRequest = {
  readonly weekStart: CalendarDate;
  readonly requestedOn: CalendarDate;
  /** The time on the user's clock. What came before it on that day has passed (D93). */
  readonly requestedAt: TimeOfDay;
  /** The weekly template of blocked times, laid out on the days of this week (D22, D83). */
  readonly blocked: readonly BlockedTime[];
  readonly plan: readonly WeekSession[];
  /** Every logged session, from this week and before. */
  readonly logged: readonly LoggedSession[];
  /** Planned sessions of earlier weeks. A logged session takes its tier from the one it carried out (D65). */
  readonly earlierPlan: readonly PlannedSession[];
  /** Planned sessions of next week. P2 reads its Monday, and nothing changes them (D89). */
  readonly nextPlan: readonly PlannedSession[];
  readonly note?: string;
  /** The user read the pointer to medical help and chose to go on (D64). */
  readonly continuesPastEmergency?: boolean;
};

export type ReplanRequestInput = Omit<
  ReplanRequest,
  "weekStart" | "requestedOn" | "requestedAt" | "note"
> & {
  readonly weekStart: string;
  readonly requestedOn: string;
  readonly requestedAt: string;
  readonly note?: string | undefined;
};

const dayProblem = "must be a real day as YYYY-MM-DD";

/** The number of days from one date to another. Negative when `to` comes first. */
export function daysBetween(from: CalendarDate, to: CalendarDate): number {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000;
}

/** The day so many days later. */
export function toDay(from: CalendarDate, days: number): CalendarDate {
  const day = new Date(Date.parse(from) + days * 86_400_000);
  return day.toISOString().slice(0, 10) as CalendarDate;
}

export function isInWeek(weekStart: CalendarDate, date: CalendarDate): boolean {
  const day = daysBetween(weekStart, date);
  return day >= 0 && day < 7;
}

function repeated(ids: readonly string[]): string[] {
  return [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];
}

/**
 * Checks what the rules take for granted: each session and blocked time is in
 * its own week, and nothing in the record is named twice.
 */
export function toReplanRequest(input: ReplanRequestInput): Parsed<ReplanRequest> {
  const { blocked, plan, logged, earlierPlan, nextPlan, note } = input;
  const { continuesPastEmergency = false } = input;
  const issues: Issue[] = [];
  const weekStart = check(issues, "weekStart", input.weekStart, isCalendarDate, dayProblem);
  const requestedOn = check(issues, "requestedOn", input.requestedOn, isCalendarDate, dayProblem);
  const timeProblem = "must be from 00:00 to 23:59";
  const requestedAt = check(issues, "requestedAt", input.requestedAt, isTimeOfDay, timeProblem);
  if (weekStart === undefined || requestedOn === undefined || requestedAt === undefined) {
    return { ok: false, issues };
  }

  if (new Date(weekStart).getUTCDay() !== 1) {
    issues.push({ field: "weekStart", problem: "must be a Monday" });
  }
  if (!isCalendarDate(toDay(weekStart, 6))) {
    issues.push({ field: "weekStart", problem: "must start a week that ends by 9999-12-31" });
  }
  if (!isInWeek(weekStart, requestedOn)) {
    issues.push({ field: "requestedOn", problem: "must be a day of the week" });
  }
  if (blocked.some(({ date }) => !isInWeek(weekStart, date))) {
    issues.push({ field: "blocked", problem: "must be in the week" });
  }
  for (const id of repeated([...earlierPlan, ...plan, ...nextPlan].map(({ id }) => id))) {
    issues.push({ field: "plan", problem: `must not repeat the ID ${id}` });
  }
  if (plan.some(({ date }) => !isInWeek(weekStart, date))) {
    issues.push({ field: "plan", problem: "must be in the week" });
  }
  if (earlierPlan.some(({ date }) => date >= weekStart)) {
    issues.push({ field: "earlierPlan", problem: "must be before the week" });
  }
  const isNextWeek = ({ date }: PlannedSession) =>
    daysBetween(weekStart, date) >= 7 && daysBetween(weekStart, date) < 14;
  if (!nextPlan.every(isNextWeek)) {
    issues.push({ field: "nextPlan", problem: "must be in the week after" });
  }
  const carriedOut = logged.flatMap((session): PlannedSessionId[] =>
    session.plannedSessionId === undefined ? [] : [session.plannedSessionId],
  );
  for (const id of repeated(carriedOut)) {
    issues.push({ field: "logged", problem: `must carry out ${id} at most once` });
  }
  for (const id of repeated(logged.map((session) => session.id))) {
    issues.push({ field: "logged", problem: `must not repeat the ID ${id}` });
  }
  if (logged.some((session) => session.date > requestedOn)) {
    issues.push({ field: "logged", problem: "must not be after the day of the request" });
  }
  if (issues.length > 0) return { ok: false, issues };
  const value = {
    weekStart,
    requestedOn,
    requestedAt,
    blocked,
    plan,
    logged,
    earlierPlan,
    nextPlan,
    continuesPastEmergency,
  };
  return { ok: true, value: note === undefined ? value : { ...value, note } };
}
