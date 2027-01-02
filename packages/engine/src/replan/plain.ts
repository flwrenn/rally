import type { LoggedSession } from "../record/logged-session.ts";
import type { PlannedSession } from "../record/planned-session.ts";
import { sportOf } from "../record/sport.ts";
import type { Assumption, NamedSession, Proposal } from "./proposal.ts";
import type { ReplanRequest, WeekSession } from "./request.ts";
import type { Slot } from "./slot.ts";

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
  const plain = { ...plainPlanned(session), slotId: session.slotId };
  return session.fixed
    ? { ...plain, fixed: true, cantAttend: session.cantAttend }
    : { ...plain, fixed: false };
}

function plainNamed(session: NamedSession): NamedSession {
  const { id, slotId, sessionType, minutes, fromLogs } = session;
  return { ...sportOf(session), id, slotId, sessionType, minutes, fromLogs };
}

function plainSlot({ id, date, start, end, sports }: Slot): Slot {
  return { id, date, start, end, sports: sports.map(sportOf) };
}

/** The same request without anything that its objects carry beyond the known fields. */
export function plainRequest(request: ReplanRequest): ReplanRequest {
  const { weekStart, requestedOn, note, continuesPastEmergency } = request;
  return {
    weekStart,
    requestedOn,
    slots: request.slots.map(plainSlot),
    plan: request.plan.map(plainWeekSession),
    logged: request.logged.map(plainLog),
    earlierPlan: request.earlierPlan.map(plainPlanned),
    ...(note === undefined ? {} : { note }),
    ...(continuesPastEmergency === undefined ? {} : { continuesPastEmergency }),
  };
}

function plainAssumption(each: Assumption): Assumption {
  if (each.kind === "add-slot") return { kind: each.kind, slot: plainSlot(each.slot) };
  if (each.kind !== "add-session") return each;
  const { kind, session, slot } = each;
  const plain = { kind, session: plainNamed(session) };
  return slot === undefined ? plain : { ...plain, slot: plainSlot(slot) };
}

/** The same proposal without anything that its objects carry beyond the known fields. */
export function plainProposal(proposal: Proposal): Proposal {
  const { week, edits, exceptions, noteMentions } = proposal;
  const assumptions = proposal.assumptions.map(plainAssumption);
  return { week, assumptions, edits, exceptions, noteMentions };
}
