import type { SessionSport } from "../record/sport.ts";
import type { CalendarDate, Minutes } from "../record/time.ts";
import { minuteOfDay, type Place } from "./blocked-time.ts";

/** A stretch of one day, in minutes from midnight. The last minute is not part of it. */
export type Hours = { readonly from: number; readonly to: number };

/** Who gave a session its day and time. It decides which hours are closed to the session (D92, D93). */
export type PlacedBy =
  | "edit"
  | "note"
  | "plan"
  /** The user planned it in hours that were blocked then. */
  | "plan in blocked time"
  /** The user planned it for earlier today, and may have done it. */
  | "plan that has started";

/** A session on a day, as far as the room there goes. */
export type Visit = {
  readonly session: SessionSport & { readonly minutes: Minutes };
  readonly place: Place;
  readonly placedBy: PlacedBy;
};

/** The hours of a week that a session cannot have. */
export type ClosedHours = {
  /** What the template and the note block for a sport, less what the note opens. */
  readonly blocked: (sport: SessionSport, date: CalendarDate) => readonly Hours[];
  readonly blockedByNote: (sport: SessionSport, date: CalendarDate) => readonly Hours[];
  /** The hours of today before the time of the request. */
  readonly passed: (date: CalendarDate) => readonly Hours[];
  /** The hours of done sessions, which are closed to every session. */
  readonly done: (date: CalendarDate) => readonly Hours[];
};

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

/** The visits that do not fit their day beside the others there. */
export function misfits<T extends Visit>(visits: readonly T[], closed: ClosedHours): T[] {
  const dates = [...new Set(visits.map(({ place }) => place.date))];
  return dates.flatMap((date) => {
    const onDay = visits.filter(({ place }) => place.date === date);
    return misfitsOn(date, onDay, closed);
  });
}

function misfitsOn<T extends Visit>(
  date: CalendarDate,
  visits: readonly T[],
  closed: ClosedHours,
): T[] {
  const done = closed.done(date);
  const known = visits.map((visit) => ({
    visit,
    hours: hoursOf(visit.place.start, visit.session.minutes),
    minutes: visit.session.minutes,
    closed: [...closedFor(visit, closed), ...done],
    mayRunOver: visit.placedBy !== "edit",
  }));
  const timed = known.flatMap(({ hours, ...each }) => (hours ? [{ ...each, hours }] : []));
  const clashing = timed.filter(({ visit, hours, closed: own, mayRunOver }) => {
    if (visit.placedBy === "plan that has started") return false;
    if (!mayRunOver && hours.to > WHOLE_DAY) return true;
    const others = timed.flatMap((other) => (other.visit === visit ? [] : [other.hours]));
    return [...own, ...others].some((each) => overlaps(each, hours));
  });

  const taken = timed.map(({ hours }) => hours);
  const flexible = known
    .filter(({ hours }) => hours === undefined)
    .map((each) => ({ ...each, closed: [...each.closed, ...taken] }));
  const able = flexible.filter((each) => endAfter(0, each) !== undefined);
  const unable = flexible.filter((each) => !able.includes(each));
  const crowded = canFollowEachOther(able) ? [] : able;
  return [...clashing, ...unable, ...crowded].map(({ visit }) => visit);
}

/** The hours that are closed to a session, whatever else is on its day. */
function closedFor(visit: Visit, closed: ClosedHours): readonly Hours[] {
  const { session, place, placedBy } = visit;
  const blocked = closed.blocked(session, place.date);
  const passed = closed.passed(place.date);
  /** The user's own word opens blocked hours when no other way is left (D87, D92). */
  const unlessNeeded = (usual: readonly Hours[], needed: readonly Hours[]) => {
    const { minutes } = session;
    const hasRoom = endAfter(0, { minutes, closed: usual, mayRunOver: true }) !== undefined;
    return place.start === undefined && hasRoom ? usual : needed;
  };
  switch (placedBy) {
    case "edit":
      return [...blocked, ...passed];
    case "note":
      return unlessNeeded([...blocked, ...passed], passed);
    case "plan in blocked time":
      return unlessNeeded(blocked, closed.blockedByNote(session, place.date));
    case "plan":
    case "plan that has started":
      return blocked;
    default:
      return placedBy satisfies never;
  }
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
    from = Math.max(...inTheWay.map(({ to }) => to));
  }
}

/**
 * Whether the sessions can take place one after another in some order. For each
 * group of them, it keeps the earliest minute at which the whole group can be
 * over. That minute is all that the next session depends on.
 */
function canFollowEachOther(sessions: readonly Flexible[]): boolean {
  const ends: (number | undefined)[] = [0];
  // The bits of a number say which sessions the group holds.
  for (let group = 1; group < 2 ** sessions.length; group += 1) {
    const possible = sessions.flatMap((last, index) => {
      if ((group & (1 << index)) === 0) return [];
      const before = ends[group ^ (1 << index)];
      return before === undefined ? [] : (endAfter(before, last) ?? []);
    });
    ends.push(possible.length === 0 ? undefined : Math.min(...possible));
  }
  return ends.at(-1) !== undefined;
}
