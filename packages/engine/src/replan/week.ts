import type { LoggedSession } from "../record/logged-session.ts";
import type { PlannedSession } from "../record/planned-session.ts";
import { isSameSport, type SessionSport } from "../record/sport.ts";
import type { CalendarDate } from "../record/time.ts";
import { minuteOfDay, type Place, type TimeSpan } from "./blocked-time.ts";
import {
  BY_EDIT,
  type ClosedHours,
  type Hours,
  hasRoom,
  hoursOf,
  misfits,
  overlaps,
  type PlacedBy,
  seenFrom,
  type Visit,
} from "./day.ts";
import { plainProposal, plainRequest } from "./plain.ts";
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
  readonly placedBy: Exclude<PlacedBy, "edit">;
  readonly stays: boolean;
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

/** Whether a text holds nothing that anyone can see. \s alone leaves out U+0085 and U+200B. */
export function isBlank(text: string): boolean {
  return /^[\s\p{White_Space}\p{Default_Ignorable_Code_Point}]*$/u.test(text);
}

export function toReplanWeek(given: ReplanRequest, offered: Proposal): ReplanWeek {
  const [request, proposal] = [plainRequest(given), plainProposal(offered)];
  // Without a note there is nothing that an assumption could come from (D63).
  const assumptions = isBlank(request.note ?? "") ? [] : proposal.assumptions;
  const closed = closedHours(request, assumptions);
  const entries = request.plan.map((session) => toEntry(session, request, assumptions, closed));
  const added = assumptions.flatMap((each) => (each.kind === "add-session" ? [each.session] : []));
  const joining = added.map(
    (each): Placement => ({
      session: { ...each, tier: "optional" },
      place: placeOf(each),
      placedBy: "note",
      stays: true,
    }),
  );
  const ahead = entries.filter(({ state }) => state === "ahead");
  const edited = new Set(proposal.edits.map(({ sessionId }) => sessionId));
  const placed = proposal.edits.flatMap((edit): Placement[] => {
    const session = request.plan.find(({ id }) => id === edit.sessionId);
    if (session === undefined || edit.kind === "drop") return [];
    return [{ session, place: placeOf(edit), ...BY_EDIT }];
  });
  return {
    request,
    proposal,
    entries,
    added,
    orders: assumptions.filter((each) => each.kind === "order"),
    closed,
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
  request: ReplanRequest,
  assumptions: readonly Assumption[],
  closed: ClosedHours,
): Entry {
  const { logged, requestedOn } = request;
  const log = logOf(session, logged);
  const placedBy = placedByPlan(session, request, closed);
  const stays = session.fixed || isSettled({ placedBy });
  const planned = { session, place: placeOf(session), placedBy, stays, log };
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
      return { ...planned, place: placeOf(last), placedBy: "note", stays: true, state: "ahead" };
    default: {
      if (session.fixed && session.cantAttend) return { ...planned, state: "away" };
      return { ...planned, state: session.date < requestedOn ? "missed" : "ahead" };
    }
  }
}

function logOf({ id }: WeekSession, logged: readonly LoggedSession[]): LoggedSession | undefined {
  return logged.find((each) => each.plannedSessionId === id);
}

/** What the plan's own day and time mean, for a session that is still ahead (D92, D93, D99). */
function placedByPlan(
  session: WeekSession,
  { requestedOn, requestedAt }: ReplanRequest,
  closed: ClosedHours,
): Entry["placedBy"] {
  const { date, start, inBlockedTime } = session;
  const isLate = start === undefined ? isTooLate(session, closed) : start < requestedAt;
  if (date === requestedOn && isLate) return "plan that may be over";
  return inBlockedTime ? "plan in blocked time" : "plan";
}

/** Whether a session had room on its day, and lost it to the hours that have passed and not to the note. */
function isTooLate(session: WeekSession, closed: ClosedHours): boolean {
  const { date, minutes, inBlockedTime } = session;
  const [passed, done] = [closed.passed(date), closed.done(date)];
  const planned = inBlockedTime ? [] : closed.template(session, date);
  const noted = inBlockedTime ? closed.blockedByNote(session, date) : closed.blocked(session, date);
  return (
    hasRoom(minutes, [...planned, ...done]) &&
    !hasRoom(minutes, [...planned, ...done, ...passed]) &&
    !hasRoom(minutes, [...noted, ...done, ...passed])
  );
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

function closedHours(
  { blocked, requestedOn, requestedAt, plan, logged }: ReplanRequest,
  assumptions: readonly Assumption[],
): ClosedHours {
  const template = blocked.map((span) => ({ ...span, kind: "block" as const }));
  const fromNote = assumptions.flatMap((each) =>
    each.kind === "block" || each.kind === "open" ? [each] : [],
  );
  const passed = { from: 0, to: minuteOfDay(requestedAt) };
  return {
    template: blockedHours(template),
    blocked: blockedHours([...template, ...fromNote]),
    blockedByNote: blockedHours(fromNote),
    passed: (date) => (date === requestedOn && passed.to > 0 ? [passed] : []),
    done: (date) =>
      plan.flatMap((session) => {
        const hours = doneHours({ session, log: logOf(session, logged) });
        return hours === undefined ? [] : [seenFrom(date, session.date, hours)];
      }),
  };
}

/** Applies the changes in their order, so that a later one wins where two overlap. */
function blockedHours(
  changes: readonly (TimeSpan & { readonly kind: "block" | "open" })[],
): ClosedHours["blocked"] {
  return (sport, date) => {
    const counts = (span: TimeSpan) =>
      span.date === date && (span.sports?.some((each) => isSameSport(each, sport)) ?? true);
    let closed: Hours[] = [];
    for (const { kind, start, end } of changes.filter(counts)) {
      const span = { from: minuteOfDay(start), to: minuteOfDay(end) };
      // Such a span has no minute in it. toBlockedTime refuses it, and the model may still name it.
      if (span.from >= span.to) continue;
      if (kind === "block") closed.push(span);
      else closed = closed.flatMap((each) => without(each, span));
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

/** The hours that a done session took, when it was done on its own day and has a start time. */
export function doneHours({ session, log }: Pick<Entry, "session" | "log">): Hours | undefined {
  return log?.date === session.date ? hoursOf(session.start, log.minutes) : undefined;
}

/** Whether no edit may touch a session that is ahead, because of the note or the time of the request. */
export function isSettled({ placedBy }: Pick<Entry, "placedBy">): boolean {
  return placedBy === "note" || placedBy === "plan that may be over";
}

/** Whether a session fits beside others and takes no room that one of them needs. */
function fitsBeside(visit: Placement, others: readonly Placement[], closed: ClosedHours): boolean {
  const misfitsAnyway = misfits(others, closed);
  return misfits([visit, ...others], closed).every((each) => misfitsAnyway.includes(each));
}

/** Whether a fixed session can keep its place beside the others that no proposal may move (D88). */
export function canStay(entry: Entry, { before, closed }: ReplanWeek): boolean {
  const others = before.filter((each) => each !== entry && each.stays);
  return entry.state === "ahead" && fitsBeside(entry, others, closed);
}

/** Whether the user can still do a planned session this week, beside some others too (D62, D83). */
export function canTakePlace(
  entry: Entry,
  week: ReplanWeek,
  beside: readonly Placement[] = [],
): boolean {
  if (entry.state !== "ahead" || entry.session.fixed) return canStay(entry, week);
  const { entries, before, closed, daysLeft, request } = week;
  const leaving = entries.filter((each) => each.session.fixed && !canStay(each, week));
  const staying = before.filter(
    (each) => each !== entry && each.stays && !leaving.some((other) => other === each),
  );
  const others = [...new Set([...staying, ...beside])];
  const { session, place } = entry;
  const elsewhere = daysLeft.map((date) => ({ session, place: { date }, ...BY_EDIT }));
  return [...(place.date >= request.requestedOn ? [entry] : []), ...elsewhere].some((visit) =>
    fitsBeside(visit, others, closed),
  );
}
