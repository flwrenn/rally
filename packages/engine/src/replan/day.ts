import type { SessionSport } from "../record/sport.ts";
import type { CalendarDate, Minutes } from "../record/time.ts";
import { minuteOfDay, type Place } from "./blocked-time.ts";
import { daysBetween } from "./request.ts";

/** A stretch of one day, in minutes from midnight. The last minute is not part of it. */
export type Hours = { readonly from: number; readonly to: number };

/** Who gave a session its day and time. It decides which hours are closed to the session (D92, D93). */
export type PlacedBy =
  | "edit"
  | "note"
  | "plan"
  /** The user planned it in hours that were blocked then. */
  | "plan in blocked time"
  /** The user planned it for today, and may have done it by now (D93, D99). */
  | "plan that may be over";

/** A session on a day, as far as the room there goes. */
export type Visit = {
  readonly session: SessionSport & { readonly minutes: Minutes };
  readonly place: Place;
  readonly placedBy: PlacedBy;
  /** Whether no proposal may move it: it is fixed, it may be over, or it is one of the note's. */
  readonly stays: boolean;
};

/** The hours of a week that a session cannot have. */
export type ClosedHours = {
  /** What the user blocked for a sport before any note. */
  readonly template: (sport: SessionSport, date: CalendarDate) => readonly Hours[];
  /** What the template and the note block for a sport, less what the note opens. */
  readonly blocked: (sport: SessionSport, date: CalendarDate) => readonly Hours[];
  readonly blockedByNote: (sport: SessionSport, date: CalendarDate) => readonly Hours[];
  /** The hours of today before the time of the request. */
  readonly passed: (date: CalendarDate) => readonly Hours[];
  /** The hours of done sessions, which are closed to every session. */
  readonly done: (date: CalendarDate) => readonly Hours[];
};

/** What an edit gives a session. */
export const BY_EDIT = { placedBy: "edit", stays: false } as const;

const WHOLE_DAY = 1_440;

export function overlaps(a: Hours, b: Hours): boolean {
  return a.from < b.to && b.from < a.to;
}

/** The hours of a session, when its start time is known. */
export function hoursOf(start: Place["start"], minutes: number): Hours | undefined {
  if (start === undefined) return undefined;
  const from = minuteOfDay(start);
  return { from, to: from + minutes };
}

/** The same hours, counted from the midnight of another day, so that they can reach into it (D101). */
export function seenFrom(date: CalendarDate, day: CalendarDate, { from, to }: Hours): Hours {
  const minutes = daysBetween(date, day) * WHOLE_DAY;
  return { from: from + minutes, to: to + minutes };
}

/** The visits that do not fit their day beside the others. */
export function misfits<T extends Visit>(visits: readonly T[], closed: ClosedHours): T[] {
  const dates = [...new Set(visits.map(({ place }) => place.date))];
  const staying = visits.filter(({ stays }) => stays);
  return dates.flatMap((date) => {
    // The user's own word opens blocked hours when the day has no other room (D87).
    const noteNeedsMore = misfitsOn(date, staying, closed, false).some(
      ({ placedBy, place }) => placedBy === "note" && place.start === undefined,
    );
    return misfitsOn(date, visits, closed, noteNeedsMore);
  });
}

function misfitsOn<T extends Visit>(
  date: CalendarDate,
  visits: readonly T[],
  closed: ClosedHours,
  noteNeedsMore: boolean,
): T[] {
  const taken = visits.flatMap((visit) => {
    const hours = hoursOf(visit.place.start, visit.session.minutes);
    return hours ? [{ visit, hours: seenFrom(date, visit.place.date, hours) }] : [];
  });
  const onDay = visits
    .filter(({ place, placedBy }) => place.date === date && placedBy !== "plan that may be over")
    .map((visit) => ({
      visit,
      minutes: visit.session.minutes,
      closed: [...closedFor(visit, closed, noteNeedsMore), ...closed.done(date)],
      mayRunOver: visit.placedBy !== "edit",
    }));
  const clashing = onDay.filter(({ visit, closed: own, mayRunOver }) => {
    const hours = taken.find((each) => each.visit === visit)?.hours;
    if (hours === undefined) return false;
    if (!mayRunOver && hours.to > WHOLE_DAY) return true;
    const others = taken.filter((each) => each.visit !== visit).map((each) => each.hours);
    return [...own, ...others].some((each) => overlaps(each, hours));
  });

  // Nobody knows when a session without a start time ends, so it keeps clear of this day alone.
  const today = taken.map(({ hours }) => hours).filter(({ from }) => from < WHOLE_DAY);
  const flexible = onDay
    .filter(({ visit }) => visit.place.start === undefined)
    .map((each) => ({ ...each, closed: [...each.closed, ...today] }));
  const able = flexible.filter((each) => endAfter(0, each) !== undefined);
  const unable = flexible.filter((each) => !able.includes(each));
  const crowded = canFollowEachOther(able) ? [] : able;
  return [...clashing, ...unable, ...crowded].map(({ visit }) => visit);
}

/** The hours that are closed to a session, whatever else is on its day. */
function closedFor(
  { session, place, placedBy }: Visit,
  closed: ClosedHours,
  noteNeedsMore: boolean,
): readonly Hours[] {
  const blocked = closed.blocked(session, place.date);
  const passed = closed.passed(place.date);
  switch (placedBy) {
    case "edit":
      return [...blocked, ...passed];
    case "note":
      return place.start !== undefined || noteNeedsMore ? passed : [...blocked, ...passed];
    case "plan in blocked time":
      return [...closed.blockedByNote(session, place.date), ...passed];
    case "plan":
    case "plan that may be over":
      return [...blocked, ...passed];
    default:
      return placedBy satisfies never;
  }
}

/** Whether a session fits somewhere between closed hours. It may run past midnight. */
export function hasRoom(minutes: Minutes, closed: readonly Hours[]): boolean {
  return endAfter(0, { minutes, closed, mayRunOver: true }) !== undefined;
}

type Flexible = {
  readonly minutes: number;
  readonly closed: readonly Hours[];
  /** Whether it may end after midnight, once it has started before. */
  readonly mayRunOver: boolean;
};

/** When a session ends that starts as early as it can from a minute on, or nothing when it can't. */
function endAfter(minute: number, { minutes, closed, mayRunOver }: Flexible): number | undefined {
  let from = minute;
  for (;;) {
    const hours = { from, to: from + minutes };
    const inTheWay = closed.filter((each) => overlaps(each, hours));
    if (inTheWay.length === 0) {
      return from < WHOLE_DAY && (mayRunOver || hours.to <= WHOLE_DAY) ? hours.to : undefined;
    }
    from = inTheWay.reduce((latest, { to }) => Math.max(latest, to), from);
  }
}

/** A day with more sessions than this gets a quick look at its open minutes first. */
const FEW = 8;

/**
 * Whether the sessions can take place one after another in some order. It tries
 * the longest first and goes back when the rest does not fit. All that the rest
 * depends on is which sessions are left and the minute from which they can
 * start, so it tries no such group again from the same minute or a later one.
 * Sessions that are alike count as one kind, so that a crowd is quick to judge.
 */
function canFollowEachOther(sessions: readonly Flexible[]): boolean {
  if (sessions.length > FEW && !hasMinutesFor(sessions)) return false;
  const kinds = new Map<string, { readonly each: Flexible; count: number }>();
  for (const { minutes, closed, mayRunOver } of [...sessions].sort(byLength)) {
    const each = { minutes, closed, mayRunOver };
    const known = kinds.get(JSON.stringify(each));
    if (known) known.count += 1;
    else kinds.set(JSON.stringify(each), { each, count: 1 });
  }
  const alike = [...kinds.values()];
  const failedFrom = new Map<string, number>();
  const canFollow = (minute: number, left: readonly number[]): boolean => {
    if (left.every((count) => count === 0)) return true;
    const group = left.join();
    if (minute >= (failedFrom.get(group) ?? Number.POSITIVE_INFINITY)) return false;
    const fits = alike.some(({ each }, index) => {
      const end = left[index] ? endAfter(minute, each) : undefined;
      const rest = left.map((count, other) => (other === index ? count - 1 : count));
      return end !== undefined && canFollow(end, rest);
    });
    if (!fits) failedFrom.set(group, minute);
    return fits;
  };
  return canFollow(
    0,
    alike.map(({ count }) => count),
  );
}

function byLength(a: Flexible, b: Flexible): number {
  return b.minutes - a.minutes;
}

/** Whether the day has as many open minutes as the sessions take, wherever those minutes are. */
function hasMinutesFor(sessions: readonly Flexible[]): boolean {
  const isOpenTo = ({ closed }: Flexible, minute: number) =>
    closed.every(({ from, to }) => minute < from || to <= minute);
  const open = Array.from({ length: WHOLE_DAY }, (_, minute) => minute).filter((minute) =>
    sessions.some((each) => isOpenTo(each, minute)),
  ).length;
  const needed = sessions.reduce((sum, { minutes }) => sum + minutes, 0);
  // Only one session can run past midnight, and it starts before.
  const afterMidnight = sessions.reduce((most, each) => {
    const runsOver = each.mayRunOver && isOpenTo(each, WHOLE_DAY - 1);
    return runsOver ? Math.max(most, each.minutes - 1) : most;
  }, 0);
  return needed <= open + afterMidnight;
}
