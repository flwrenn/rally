import type { LoggedSession } from "../record/logged-session.ts";
import type { PlannedSession } from "../record/planned-session.ts";
import { sportOf } from "../record/sport.ts";
import type { BlockedTime } from "./blocked-time.ts";
import type { AddedSession, Assumption, Proposal } from "./proposal.ts";
import type { ReplanRequest, WeekSession } from "./request.ts";

// New objects that hold the known fields by name. The rules copy sessions with a
// spread, which would pass on a stray field and lose one that is not enumerable.

function plainPlanned(session: PlannedSession): PlannedSession {
  const { id, userId, date, sessionType, tier, minutes, confirmation } = session;
  return { ...sportOf(session), id, userId, date, sessionType, tier, minutes, confirmation };
}

function plainLog(log: LoggedSession): LoggedSession {
  const { id, userId, date, sessionType, minutes, effort, ratings, plannedSessionId } = log;
  const plain = { ...sportOf(log), id, userId, date, sessionType, minutes, effort, ratings };
  return plannedSessionId === undefined ? plain : { ...plain, plannedSessionId };
}

function plainWeekSession(session: WeekSession): WeekSession {
  const { start, inBlockedTime } = session;
  const placed = { ...plainPlanned(session), ...(start === undefined ? {} : { start }) };
  return session.fixed
    ? { ...placed, inBlockedTime, fixed: true, cantAttend: session.cantAttend }
    : { ...placed, inBlockedTime, fixed: false };
}

function plainAdded(session: AddedSession): AddedSession {
  const { id, date, start, sessionType, minutes, fromLogs, isExtra } = session;
  const plain = { ...sportOf(session), id, date, sessionType, minutes, fromLogs, isExtra };
  return start === undefined ? plain : { ...plain, start };
}

function plainSpan({ date, start, end, sports }: BlockedTime): BlockedTime {
  const span = { date, start, end };
  return sports === undefined ? span : { ...span, sports: sports.map(sportOf) };
}

/** The same request without anything that its objects carry beyond the known fields. */
export function plainRequest(request: ReplanRequest): ReplanRequest {
  const { weekStart, requestedOn, requestedAt, note, continuesPastEmergency } = request;
  return {
    weekStart,
    requestedOn,
    requestedAt,
    blocked: request.blocked.map(plainSpan),
    plan: request.plan.map(plainWeekSession),
    logged: request.logged.map(plainLog),
    earlierPlan: request.earlierPlan.map(plainPlanned),
    nextPlan: request.nextPlan.map(plainPlanned),
    ...(note === undefined ? {} : { note }),
    ...(continuesPastEmergency === undefined ? {} : { continuesPastEmergency }),
  };
}

function plainAssumption(each: Assumption): Assumption {
  return each.kind === "add-session"
    ? { kind: each.kind, session: plainAdded(each.session) }
    : each;
}

/** The same proposal without anything that its objects carry beyond the known fields. */
export function plainProposal(proposal: Proposal): Proposal {
  const { idea, edits, exceptions, noteMentions } = proposal;
  const assumptions = proposal.assumptions.map(plainAssumption);
  return { idea, assumptions, edits, exceptions, noteMentions };
}
