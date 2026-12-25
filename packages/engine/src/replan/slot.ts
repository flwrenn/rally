import { check, type Issue, type Parsed } from "../record/parsed.ts";
import { idProblem, parseSessionSport } from "../record/session.ts";
import { isSameSport, type SessionSport } from "../record/sport.ts";
import { type CalendarDate, isCalendarDate, type Minutes } from "../record/time.ts";

export type SlotId = string & { readonly __brand: "SlotId" };

/** A time on the user's own clock, as HH:MM from 00:00 to 23:59. It has no time zone. */
export type TimeOfDay = string & { readonly __brand: "TimeOfDay" };

/** A time the user can train, on one day of the week, with the sports possible then (D60). */
export type Slot = {
  readonly id: SlotId;
  readonly date: CalendarDate;
  readonly start: TimeOfDay;
  readonly end: TimeOfDay;
  readonly sports: readonly SessionSport[];
};

export type SlotInput = {
  id: string;
  date: string;
  start: string;
  end: string;
  sports: readonly { sport: string; sportName?: string | undefined }[];
};

export function isSlotId(value: unknown): value is SlotId {
  return typeof value === "string" && /^[^\s\p{Cc}\p{Cs}]+$/u.test(value);
}

export function isTimeOfDay(value: unknown): value is TimeOfDay {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function toSlot(input: SlotInput): Parsed<Slot> {
  const issues: Issue[] = [];
  const id = check(issues, "id", input.id, isSlotId, idProblem);
  const date = check(
    issues,
    "date",
    input.date,
    isCalendarDate,
    "must be a real day as YYYY-MM-DD",
  );
  const timeProblem = "must be a time from 00:00 to 23:59";
  const start = check(issues, "start", input.start, isTimeOfDay, timeProblem);
  const end = check(issues, "end", input.end, isTimeOfDay, timeProblem);
  if (start !== undefined && end !== undefined && end <= start) {
    issues.push({ field: "end", problem: "must be after the start, on the same day" });
  }
  const sports = input.sports.flatMap((sport) => parseSessionSport(issues, sport) ?? []);
  if (input.sports.length === 0) {
    issues.push({ field: "sports", problem: "must list at least one sport" });
  }
  if (issues.length > 0 || id === undefined || date === undefined) return { ok: false, issues };
  if (start === undefined || end === undefined) return { ok: false, issues };
  return { ok: true, value: { id, date, start, end, sports } };
}

/** Minutes from midnight. */
export function minuteOfDay(time: TimeOfDay): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}

export function clashes(a: Slot, b: Slot): boolean {
  return a.date === b.date && a.start < b.end && b.start < a.end;
}

/** Whether the slot lists the session's sport and is long enough for it (D60). */
export function fits(session: SessionSport & { readonly minutes: Minutes }, slot: Slot): boolean {
  const length = minuteOfDay(slot.end) - minuteOfDay(slot.start);
  return length >= session.minutes && slot.sports.some((sport) => isSameSport(sport, session));
}
