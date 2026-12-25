import type { PlannedSessionId } from "../record/ids.ts";
import type { LoggedSession } from "../record/logged-session.ts";
import type { PlannedSession } from "../record/planned-session.ts";
import { isSameSport, type SessionSport } from "../record/sport.ts";
import type { CalendarDate } from "../record/time.ts";
import { minuteOfDay, type Place, type TimeSpan } from "./blocked-time.ts";
import { type ClosedHours, type Hours, hoursOf, misfits, overlaps, type Visit } from "./day.ts";
import type { AddedSession, Assumption, Proposal } from "./proposal.ts";
import { type ReplanRequest, toDay, type WeekSession } from "./request.ts";

/** What the rules read of a session, whether the plan holds it or the note adds it. */
export type Member = SessionSport & Pick<PlannedSession, "id" | "sessionType" | "tier" | "minutes">;

/** A planned session of the week, with what happened to it before the proposal. */
export type Entry = {
  readonly session: WeekSession;
  readonly state: "done" | "given up" | "missed" | "away" | "ahead";
  /** The day and time of the plan, or the ones that the note gives. */
  readonly place: Place;
  /** The note puts it on a day, so no edit may touch it (D87). */
  readonly isFromNote: boolean;
  /** The logged session that carried it out, when it is done. */
  readonly log: LoggedSession | undefined;
};

/** A session on a day of the week before the edits or after them. */
export type Placement = Visit & { readonly session: Member };

/** One proposal set against one week. The rules read nothing else. */
export type ReplanWeek = {
  readonly request: ReplanRequest;
  readonly proposal: Proposal;
  readonly entries: readonly Entry[];
  /** The sessions that the note adds. */
  readonly added: readonly AddedSession[];
  /** The orders between strength and endurance that the note asks for. */
  readonly orders: readonly (Assumption & { kind: "order" })[];
  readonly closed: ClosedHours;
  /** The days from the day of the request to Sunday. */
  readonly daysLeft: readonly CalendarDate[];
  readonly before: readonly Placement[];
  readonly after: readonly Placement[];
};

export function toReplanWeek(request: ReplanRequest, proposal: Proposal): ReplanWeek {
  // Without a note there is nothing that an assumption could come from (D63).
  const assumptions = request.note?.trim() ? proposal.assumptions : [];
  const entries = request.plan.map((session) => toEntry(session, request, assumptions));
  const added = assumptions.flatMap((each) => (each.kind === "add-session" ? [each.session] : []));
  const joining = added.map(
    (each): Placement => ({
      session: { ...each, tier: "optional" },
      place: placeOf(each),
      isFromNote: true,
    }),
  );
  const ahead = entries.filter(({ state }) => state === "ahead");
  const edited = new Set(proposal.edits.map(({ sessionId }) => sessionId));
  const placed = proposal.edits.flatMap((edit): Placement[] => {
    const session = request.plan.find(({ id }) => id === edit.sessionId);
    if (session === undefined || edit.kind === "drop") return [];
    return [{ session, place: placeOf(edit), isFromNote: false }];
  });
  return {
    request,
    proposal,
    entries,
    added,
    orders: assumptions.filter((each) => each.kind === "order"),
    closed: {
      blocked: blockedHours(request, assumptions),
      past: pastHours(entries, request.requestedOn),
    },
    daysLeft: Array.from({ length: 7 }, (_, index) => toDay(request.weekStart, index)).filter(
      (date) => date >= request.requestedOn,
    ),
    before: [...ahead, ...joining],
    after: [...ahead.filter(({ session }) => !edited.has(session.id)), ...placed, ...joining],
  };
}

function placeOf({ date, start }: Place): Place {
  return start === undefined ? { date } : { date, start };
}

function toEntry(
  session: WeekSession,
  { logged, requestedOn }: ReplanRequest,
  assumptions: readonly Assumption[],
): Entry {
  const log = logged.find((each) => each.plannedSessionId === session.id);
  const planned = { session, place: placeOf(session), isFromNote: false, log };
  if (log !== undefined) return { ...planned, state: "done" };
  // The later of two assumptions about one session counts (D86).
  const last = assumptions.filter((each) => isAbout(each, session, requestedOn)).at(-1);
  switch (last?.kind) {
    case "give-up":
      return { ...planned, state: "given up" };
    case "skip":
      return { ...planned, state: "missed" };
    case "cannot-attend":
      return { ...planned, state: "away" };
    case "put":
      return { ...planned, place: placeOf(last), isFromNote: true, state: "ahead" };
    default: {
      if (session.fixed && session.cantAttend) return { ...planned, state: "away" };
      return { ...planned, state: session.date < requestedOn ? "missed" : "ahead" };
    }
  }
}

function isAbout(assumption: Assumption, session: WeekSession, today: CalendarDate): boolean {
  switch (assumption.kind) {
    case "give-up":
    case "put":
      return assumption.sessionId === session.id;
    case "skip":
      return assumption.sessionId === session.id && session.date === today;
    case "cannot-attend":
      return assumption.sessionId === session.id && session.fixed;
    default:
      return false;
  }
}

function blockedHours(
  { blocked }: ReplanRequest,
  assumptions: readonly Assumption[],
): ClosedHours["blocked"] {
  const changes = [
    ...blocked.map((span) => ({ ...span, kind: "block" as const })),
    ...assumptions.flatMap((each) => (each.kind === "block" || each.kind === "open" ? [each] : [])),
  ];
  return (sport, date) => {
    const counts = (span: TimeSpan) =>
      span.date === date && (span.sports?.some((each) => isSameSport(each, sport)) ?? true);
    let closed: Hours[] = [];
    for (const { kind, start, end } of changes.filter(counts)) {
      const span = { from: minuteOfDay(start), to: minuteOfDay(end) };
      closed =
        kind === "block" ? closed.concat(span) : closed.flatMap((each) => without(each, span));
    }
    return closed;
  };
}

/** What is left of some hours when others are taken out. */
function without(hours: Hours, out: Hours): Hours[] {
  if (!overlaps(hours, out)) return [hours];
  return [
    { from: hours.from, to: out.from },
    { from: out.to, to: hours.to },
  ].filter(({ from, to }) => from < to);
}

/** The hours that are over: of a done session, and of one that the user skipped today (D66). */
function pastHours(entries: readonly Entry[], today: CalendarDate): ClosedHours["past"] {
  return (date) =>
    entries
      .filter(({ session }) => session.date === date)
      .flatMap((entry) => {
        const { state, session } = entry;
        // A session of today is missed only when the note says that the user skipped it.
        const wasSkipped = state === "missed" && date === today;
        return (wasSkipped ? hoursOf(session.start, session.minutes) : doneHours(entry)) ?? [];
      });
}

/** The hours that a done session took, when it was done on its own day and has a start time. */
export function doneHours({ session, log }: Entry): Hours | undefined {
  return log?.date === session.date ? hoursOf(session.start, log.minutes) : undefined;
}

/** Whether a fixed session fits its own day and time beside what can't move either (D88). */
export function canStay(entry: Entry, { entries, before, closed }: ReplanWeek): boolean {
  if (entry.state !== "ahead") return false;
  const fixed = new Set<PlannedSessionId>(
    entries.flatMap(({ session }) => (session.fixed ? [session.id] : [])),
  );
  const own = before.filter((each) => each === entry);
  const others = before.filter(
    (each) => each !== entry && (each.isFromNote || fixed.has(each.session.id)),
  );
  return misfits([...own, ...others], closed).every((each) => each !== entry);
}

/** Whether the user can still do a planned session this week (D62, D83). */
export function canTakePlace(entry: Entry, week: ReplanWeek): boolean {
  if (entry.state !== "ahead" || entry.session.fixed) return canStay(entry, week);
  return week.daysLeft.some(
    (date) => misfits([{ ...entry, place: { date } }], week.closed).length === 0,
  );
}
