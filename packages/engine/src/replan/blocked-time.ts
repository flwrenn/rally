import { check, type Issue, type Parsed } from "../record/parsed.ts";
import { parseSessionSport } from "../record/session.ts";
import type { SessionSport } from "../record/sport.ts";
import { type CalendarDate, isCalendarDate } from "../record/time.ts";

/** A time on the user's own clock, as HH:MM from 00:00 to 23:59. It has no time zone. */
export type TimeOfDay = string & { readonly __brand: "TimeOfDay" };

/** When a blocked time ends. A day ends at 24:00, which no session can start at. */
export type EndOfTime = TimeOfDay | "24:00";

/** A day, with a start time only when it matters (D83). */
export type Place = { readonly date: CalendarDate; readonly start?: TimeOfDay };

/** A part of one day. It counts for every sport, or only for the sports it names. */
export type TimeSpan = {
  readonly date: CalendarDate;
  readonly start: TimeOfDay;
  readonly end: EndOfTime;
  readonly sports?: readonly SessionSport[];
};

/** A time when the user can't or doesn't want to train. Every other hour is open (D83). */
export type BlockedTime = TimeSpan;

export type BlockedTimeInput = {
  date: string;
  start: string;
  end: string;
  sports?: readonly { sport: string; sportName?: string | undefined }[] | undefined;
};

export function isTimeOfDay(value: unknown): value is TimeOfDay {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function isEndOfTime(value: unknown): value is EndOfTime {
  return value === "24:00" || isTimeOfDay(value);
}

export function toBlockedTime(input: BlockedTimeInput): Parsed<BlockedTime> {
  const issues: Issue[] = [];
  const dayProblem = "must be a real day as YYYY-MM-DD";
  const date = check(issues, "date", input.date, isCalendarDate, dayProblem);
  const start = check(issues, "start", input.start, isTimeOfDay, "must be from 00:00 to 23:59");
  const end = check(issues, "end", input.end, isEndOfTime, "must be from 00:01 to 24:00");
  if (start !== undefined && end !== undefined && end <= start) {
    issues.push({ field: "end", problem: "must be after the start, on the same day" });
  }
  const sports = input.sports?.flatMap((sport) => parseSessionSport(issues, sport) ?? []);
  if (input.sports?.length === 0) {
    issues.push({ field: "sports", problem: "must name a sport, or be left out for every sport" });
  }
  if (issues.length > 0 || date === undefined || start === undefined || end === undefined) {
    return { ok: false, issues };
  }
  const span = { date, start, end };
  return { ok: true, value: sports === undefined ? span : { ...span, sports } };
}

/** Minutes from midnight. */
export function minuteOfDay(time: EndOfTime): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}
