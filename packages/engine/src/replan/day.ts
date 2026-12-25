import type { SessionSport } from "../record/sport.ts";
import type { CalendarDate, Minutes } from "../record/time.ts";
import { minuteOfDay, type Place } from "./blocked-time.ts";

/** A stretch of one day, in minutes from midnight. The last minute is not part of it. */
export type Hours = { readonly from: number; readonly to: number };

/** A session on a day, as far as the room there goes. */
export type Visit = {
  readonly session: SessionSport & { readonly minutes: Minutes };
  readonly place: Place;
  /** The note adds it or puts it there, so its hours open when no other way is left (D87). */
  readonly isFromNote: boolean;
};

/** The hours of a week that a session cannot have. */
export type ClosedHours = {
  readonly blocked: (sport: SessionSport, date: CalendarDate) => readonly Hours[];
  /** The hours of done and skipped sessions, which are closed to every sport. */
  readonly past: (date: CalendarDate) => readonly Hours[];
};

const WHOLE_DAY = 24 * 60;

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
  const past = closed.past(date);
  const known = visits.map((visit) => {
    const hours = hoursOf(visit.place.start, visit.session.minutes);
    return { visit, hours, blocked: blockedFor(visit, closed.blocked(visit.session, date)) };
  });
  const timed = known.flatMap(({ hours, ...each }) => (hours ? [{ ...each, hours }] : []));
  const clashing = timed.filter(({ visit, hours, blocked }) => {
    const others = timed.flatMap((other) => (other.visit === visit ? [] : [other.hours]));
    const inTheWay = [...blocked, ...past, ...others].some((each) => overlaps(each, hours));
    return hours.to > WHOLE_DAY || inTheWay;
  });

  const taken = [...past, ...timed.map(({ hours }) => hours)];
  const flexible = known
    .filter(({ hours }) => hours === undefined)
    .map(({ visit, blocked }) => ({
      visit,
      minutes: visit.session.minutes,
      closed: [...blocked, ...taken],
    }));
  const [able, unable] = [
    flexible.filter((each) => endAfter(0, each) !== undefined),
    flexible.filter((each) => endAfter(0, each) === undefined),
  ];
  const crowded = canFollowEachOther(able) ? [] : able;
  return [...clashing, ...unable, ...crowded].map(({ visit }) => visit);
}

/** The user's own word opens the hours of a session, when nothing else does (D87). */
function blockedFor(
  { session, place, isFromNote }: Visit,
  blocked: readonly Hours[],
): readonly Hours[] {
  if (!isFromNote) return blocked;
  const hasRoom = endAfter(0, { minutes: session.minutes, closed: blocked }) !== undefined;
  return place.start === undefined && hasRoom ? blocked : [];
}

type Flexible = { readonly minutes: number; readonly closed: readonly Hours[] };

/** When a session ends that starts as early as it can from a minute on, or nothing when it can't. */
function endAfter(minute: number, { minutes, closed }: Flexible): number | undefined {
  let from = minute;
  for (;;) {
    const hours = { from, to: from + minutes };
    const inTheWay = closed.filter((each) => overlaps(each, hours));
    if (inTheWay.length === 0) return hours.to <= WHOLE_DAY ? hours.to : undefined;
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
