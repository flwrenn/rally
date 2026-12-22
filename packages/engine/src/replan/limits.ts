import { foldLabel, isSameSport } from "../record/sport.ts";
import type { Edit, NamedSession } from "./proposal.ts";
import { daysBetween } from "./request.ts";
import { clashes, fits } from "./slot.ts";
import type { Break, LimitId } from "./verdict.ts";
import {
  type Entry,
  type Hold,
  type Member,
  type Placement,
  type ReplanWeek,
  slotNamed,
} from "./week.ts";

/** One break for each session, however many times it is named. */
function breaksOf(rule: LimitId, sessionIds: readonly Member["id"][]): Break[] {
  return [...new Set(sessionIds)].map((id) => ({ rule, sessionIds: [id] }));
}

function isMarkedAway(session: Entry["session"]): boolean {
  return session.fixed && session.cantAttend;
}

export function breaksOfL1(week: ReplanWeek): Break[] {
  const edited = week.proposal.edits.map((edit) => edit.sessionId);
  const wronglyEdited = edited.filter((id) => {
    const entry = week.entries.find(({ session }) => session.id === id);
    return entry === undefined || !mayBeEdited(entry);
  });
  const wronglyNamed = week.named.filter((session) => !mayJoin(session, week));
  return breaksOf("L1", [...wronglyEdited, ...wronglyNamed.map(({ id }) => id)]);
}

function mayBeEdited({ state, edits }: Entry): boolean {
  if (state === "done" || edits.length > 1) return false;
  return state !== "given up" || edits.every((edit) => edit.kind === "drop");
}

function mayJoin(session: NamedSession, { request, named }: ReplanWeek): boolean {
  // Counted by ID and not told apart as objects, because one object can stand in the list twice.
  const known = [...request.plan, ...request.earlierPlan, ...named];
  if (known.filter(({ id }) => id === session.id).length > 1) return false;
  const logged = request.logged.filter((log) => isSameSport(log, session));
  return session.fromLogs.every((field) =>
    logged.some((log) =>
      field === "minutes"
        ? log.minutes === session.minutes
        : foldLabel(log.sessionType) === foldLabel(session.sessionType),
    ),
  );
}

export function breaksOfL2(week: ReplanWeek): Break[] {
  const broken = week.proposal.edits.filter((edit) => {
    if (edit.kind === "drop") return false;
    const session = week.entries.find((entry) => entry.session.id === edit.sessionId)?.session;
    if (edit.kind === "move") return session?.fixed;
    return !session || !isMarkedAway(session) || !isFreeFor(session, edit, week);
  });
  return breaksOf(
    "L2",
    broken.map((edit) => edit.sessionId),
  );
}

function isFreeFor(
  session: Member,
  edit: Edit & { kind: "substitute" },
  week: ReplanWeek,
): boolean {
  const slot = slotNamed(week.available, edit.slotId);
  if (slot === undefined) return false;
  return week.heldBefore
    .filter((held) => clashes(held.slot, slot))
    .every((held) => isDropped(held) && mayPushOut(session, held.session));
}

function isDropped({ edits }: Hold): boolean {
  return edits.some((edit) => edit.kind === "drop");
}

/** A key session may push out a session of a lower tier, and no other session may (D76). */
function mayPushOut(session: Member, other: Member): boolean {
  return session.tier === "key" && other.tier !== "key";
}

export function breaksOfL3(week: ReplanWeek): Break[] {
  const broken = week.after.filter((placement) => !isWellPlaced(placement, week));
  return breaksOf(
    "L3",
    broken.map(({ session }) => session.id),
  );
}

function isWellPlaced({ session, slot, isNew }: Placement, week: ReplanWeek): boolean {
  // The note can take sports away from a slot, and only the available one says so.
  const offered = slot && slotNamed(week.available, slot.id);
  if (offered === undefined || !fits(session, offered)) return false;
  const inTheWay = week.heldAfter.filter((held) => held.session.id !== session.id);
  if (inTheWay.some((held) => clashes(held.slot, offered))) return false;
  const pushedOut = week.heldBefore.filter(
    (held) => isDropped(held) && clashes(held.slot, offered),
  );
  return !isNew || pushedOut.every((held) => mayPushOut(session, held.session));
}

export function breaksOfL4({ entries, after, available }: ReplanWeek): Break[] {
  const kept = after.filter(({ session }) => session.tier === "optional");
  const broken = entries.filter(({ session, state, edits }) => {
    if (session.tier !== "key" || !edits.some((edit) => edit.kind === "drop")) return false;
    const canTakePlace =
      state === "ahead" && !isMarkedAway(session) && available.some((slot) => fits(session, slot));
    return canTakePlace && kept.some((other) => isSameSport(other.session, session));
  });
  return breaksOf(
    "L4",
    broken.map(({ session }) => session.id),
  );
}

/** checkProposal withholds a proposal over an emergency sign. This judges the lighter week alone. */
export function breaksOfL5({ proposal, named, slots, request }: ReplanWeek): Break[] {
  if (proposal.week !== "lighter") return [];
  const notLighter = proposal.edits.filter((edit) => {
    if (edit.kind === "drop") return false;
    if (edit.kind === "substitute") return true;
    const session = request.plan.find(({ id }) => id === edit.sessionId);
    const slot = slotNamed(slots, edit.slotId);
    return session && slot && daysBetween(session.date, slot.date) <= 0;
  });
  return breaksOf("L5", [
    ...notLighter.map((edit) => edit.sessionId),
    ...named.map(({ id }) => id),
  ]);
}
