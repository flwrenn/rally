import type { LoggedSession } from "../record/logged-session.ts";
import { foldLabel, isSameSport } from "../record/sport.ts";
import type { CalendarDate } from "../record/time.ts";
import type { Place } from "./blocked-time.ts";
import { hoursOf, misfits, overlaps, seenFrom } from "./day.ts";
import type { AddedSession, Edit } from "./proposal.ts";
import type { Break, LimitId } from "./verdict.ts";
import {
  canStay,
  canTakePlace,
  type Entry,
  isSettled,
  type Member,
  type ReplanWeek,
} from "./week.ts";

/** One break for each session, however many times it is named. */
function breaksOf(rule: LimitId, sessionIds: readonly Member["id"][]): Break[] {
  return [...new Set(sessionIds)].map((id) => ({ rule, sessionIds: [id] }));
}

function entryOf({ sessionId }: Edit, { entries }: ReplanWeek): Entry | undefined {
  return entries.find(({ session }) => session.id === sessionId);
}

export function breaksOfL1(week: ReplanWeek): Break[] {
  const { edits } = week.proposal;
  const wronglyEdited = edits.filter((edit) => {
    const isOnlyOne = edits.filter(({ sessionId }) => sessionId === edit.sessionId).length === 1;
    return !isOnlyOne || !mayBeEdited(edit, entryOf(edit, week));
  });
  const wronglyAdded = week.added.filter(
    (session) =>
      !hasOwnId(session, week) ||
      !session.fromLogs.every((field) => isFromLogs(field, session, week)) ||
      (!session.isExtra && dayHasSportOf(session, week)),
  );
  return breaksOf("L1", [
    ...wronglyEdited.map(({ sessionId }) => sessionId),
    ...wronglyAdded.map(({ id }) => id),
  ]);
}

function mayBeEdited(edit: Edit, entry: Entry | undefined): boolean {
  if (entry === undefined || entry.state === "done") return false;
  if (entry.state === "ahead" && isSettled(entry)) return false;
  return entry.state !== "given up" || edit.kind === "drop";
}

function hasOwnId({ id }: AddedSession, { request, added }: ReplanWeek): boolean {
  // Counted by ID and not told apart as objects, because one object can stand in the list twice.
  const known = [...request.earlierPlan, ...request.plan, ...request.nextPlan, ...added];
  return known.filter((each) => each.id === id).length === 1;
}

function isFromLogs(
  field: AddedSession["fromLogs"][number],
  session: AddedSession,
  { request }: ReplanWeek,
): boolean {
  const logged = request.logged.filter((log) => isSameSport(log, session));
  if (field === "minutes") return session.minutes === usualMinutes(logged);
  const type = foldLabel(session.sessionType);
  return logged.some((log) => foldLabel(log.sessionType) === type);
}

/** The average length plus 10%, rounded up to 5 minutes, in whole numbers all the way (D87). */
function usualMinutes(logged: readonly LoggedSession[]): number | undefined {
  if (logged.length === 0) return undefined;
  const total = logged.reduce((sum, { minutes }) => sum + minutes, 0);
  return Math.ceil((total * 11) / (logged.length * 50)) * 5;
}

/** Whether the day has a session of the sport already, so that the note means that one (D87). */
function dayHasSportOf(session: AddedSession, week: ReplanWeek): boolean {
  const { request, entries, added } = week;
  // The added session takes no room here, or it could push out the very session that the note means.
  const before = week.before.filter((each) => each.session.id !== session.id);
  const known = new Set([...request.earlierPlan, ...request.plan].map(({ id }) => id));
  return [
    ...entries.flatMap((entry) =>
      canTakePlace(entry, { ...week, before })
        ? [{ ...entry.session, date: entry.place.date }]
        : [],
    ),
    // An unplanned session leaves room for one that the note adds.
    ...request.logged.filter((log) => log.plannedSessionId && known.has(log.plannedSessionId)),
    ...added.filter((each) => each !== session && !each.isExtra),
  ].some((each) => each.date === session.date && isSameSport(each, session));
}

export function breaksOfL2(week: ReplanWeek): Break[] {
  const broken = week.proposal.edits.filter((edit) => {
    const entry = entryOf(edit, week);
    switch (edit.kind) {
      case "move":
        return entry?.session.fixed;
      case "drop":
        return entry?.session.fixed && !isLighter(week) && canStay(entry, week);
      case "substitute":
        return entry?.state !== "away" || !leavesOwnHours(entry, edit);
      default:
        return edit satisfies never;
    }
  });
  return breaksOf(
    "L2",
    broken.map(({ sessionId }) => sessionId),
  );
}

/** The user can't attend at the time of the session itself, so the alternative is at another one. */
function leavesOwnHours({ session }: Entry, { date, start }: Place): boolean {
  const own = hoursOf(session.start, session.minutes);
  const other = hoursOf(start, session.minutes);
  if (own === undefined || other === undefined) return date !== session.date;
  return !overlaps(own, seenFrom(session.date, date, other));
}

export function breaksOfL3({ after, closed, daysLeft }: ReplanWeek): Break[] {
  const isLeft = (date: CalendarDate) => daysLeft.includes(date);
  const broken = [...after.filter(({ place }) => !isLeft(place.date)), ...misfits(after, closed)];
  return breaksOf(
    "L3",
    broken.map(({ session }) => session.id),
  );
}

export function breaksOfL4(week: ReplanWeek): Break[] {
  const kept = week.after.filter(({ session }) => session.tier === "optional");
  // Dropping an optional session gives nothing back when another key session needs the room (D100).
  const keys = week.after.filter(({ session }) => session.tier === "key");
  const broken = week.proposal.edits.filter((edit) => {
    const entry = entryOf(edit, week);
    if (edit.kind !== "drop" || entry?.session.tier !== "key") return false;
    const { session } = entry;
    return (
      kept.some((other) => isSameSport(other.session, session)) && canTakePlace(entry, week, keys)
    );
  });
  return breaksOf(
    "L4",
    broken.map(({ sessionId }) => sessionId),
  );
}

function isLighter({ proposal }: ReplanWeek): boolean {
  return proposal.idea === "lighter-week";
}

/** checkProposal withholds a proposal over an emergency sign. This judges the lighter week alone. */
export function breaksOfL5(week: ReplanWeek): Break[] {
  if (!isLighter(week)) return [];
  const notLighter = week.proposal.edits.filter((edit) => {
    if (edit.kind !== "move") return edit.kind === "substitute";
    const entry = entryOf(edit, week);
    return entry !== undefined && edit.date <= entry.session.date;
  });
  return breaksOf("L5", [
    ...notLighter.map(({ sessionId }) => sessionId),
    ...week.added.map(({ id }) => id),
  ]);
}
