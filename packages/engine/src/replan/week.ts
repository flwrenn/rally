import type { PlannedSessionId } from "../record/ids.ts";
import type { LoggedSession } from "../record/logged-session.ts";
import type { PlannedSession } from "../record/planned-session.ts";
import { isSameSport, type SessionSport } from "../record/sport.ts";
import { plainProposal, plainRequest } from "./plain.ts";
import type { Assumption, Edit, NamedSession, Proposal } from "./proposal.ts";
import { isInWeek, type ReplanRequest, type WeekSession } from "./request.ts";
import type { Slot, SlotId } from "./slot.ts";

/** A planned session of the week, with what happened to it before the proposal. */
export type Entry = {
  readonly session: WeekSession;
  /** The slot the plan gave it, whatever the note says about that slot. */
  readonly ownSlot: Slot;
  readonly state: "done" | "given up" | "missed" | "ahead";
  /** The user can't attend it and did not do it all the same, so it has left the week (D58). */
  readonly isAway: boolean;
  /** The logged session that carried it out, when it is done. */
  readonly log: LoggedSession | undefined;
  /** More than one only in a proposal that breaks L1. */
  readonly edits: readonly Edit[];
};

/** What the rules read of a session, whether the plan holds it or the note names it. */
export type Member = SessionSport & Pick<PlannedSession, "id" | "sessionType" | "tier" | "minutes">;

/** A session of the week after. */
export type Placement = {
  readonly session: Member;
  readonly wasMissed: boolean;
  /** True when an edit or the note put the session there. */
  readonly isNew: boolean;
  /** The slot that was named for it, available or not. Undefined when there is none. */
  readonly slot: Slot | undefined;
};

/** A slot that a session takes up, so that no other session can use the time. */
export type Hold = {
  readonly session: Member;
  readonly slot: Slot;
  readonly edits: readonly Edit[];
};

/** One proposal set against one week. The rules read nothing else. */
export type ReplanWeek = {
  readonly request: ReplanRequest;
  readonly proposal: Proposal;
  readonly entries: readonly Entry[];
  /** The sessions that the note names. */
  readonly named: readonly NamedSession[];
  /** The orders between strength and endurance that the note asks for. */
  readonly orders: readonly (Assumption & { kind: "order" })[];
  /** Every slot of the template and the note, whether or not a session can go there. */
  readonly slots: readonly Slot[];
  /** The slots still ahead, as the note leaves them. */
  readonly available: readonly Slot[];
  readonly after: readonly Placement[];
  readonly heldBefore: readonly Hold[];
  readonly heldAfter: readonly Hold[];
};

/** Whether a text holds nothing that anyone can see. \s alone leaves out U+0085 and U+200B. */
export function isBlank(text: string): boolean {
  return /^[\s\p{White_Space}\p{Default_Ignorable_Code_Point}]*$/u.test(text);
}

export function toReplanWeek(given: ReplanRequest, offered: Proposal): ReplanWeek {
  const [request, proposal] = [plainRequest(given), plainProposal(offered)];
  // Without a note there is nothing that an assumption could come from (D63).
  const assumptions = isBlank(request.note ?? "") ? [] : proposal.assumptions;
  const slots = [
    ...request.slots,
    ...assumptions.flatMap((each) =>
      (each.kind === "add-slot" || each.kind === "add-session") && each.slot ? [each.slot] : [],
    ),
  ];
  const available = availableSlots(slots, request, assumptions);
  const entries = toEntries(request, assumptions, proposal.edits);
  const named = assumptions.flatMap((each) => (each.kind === "add-session" ? [each.session] : []));
  const orders = assumptions.filter((each) => each.kind === "order");

  const joining = named.map((session): Placement => {
    const slot = slotNamed(slots, session.slotId);
    return { session: { ...session, tier: "optional" }, wasMissed: false, isNew: true, slot };
  });
  const planned = entries.flatMap(({ session, state, isAway, ownSlot, edits }): Placement[] => {
    const wasMissed = state === "missed";
    const [edit] = edits;
    if (edit === undefined) {
      const takesPlace = state === "ahead" && !isAway;
      return takesPlace ? [{ session, wasMissed, isNew: false, slot: ownSlot }] : [];
    }
    if (edit.kind === "drop") return [];
    return [{ session, wasMissed, isNew: true, slot: slotNamed(slots, edit.slotId) }];
  });
  const editsOf = (id: PlannedSessionId) => proposal.edits.filter((edit) => edit.sessionId === id);
  const holdsOf = (placements: readonly Placement[]) =>
    placements.flatMap(({ session, slot }): Hold[] =>
      slot ? [{ session, slot, edits: editsOf(session.id) }] : [],
    );

  const heldByPlan = entries.flatMap(({ session, ownSlot, state, isAway, log, edits }): Hold[] => {
    const holds = (state === "ahead" && !isAway) || log?.date === ownSlot.date;
    return holds ? [{ session, slot: ownSlot, edits }] : [];
  });
  return {
    request,
    proposal,
    entries,
    named,
    orders,
    slots,
    available,
    after: [...planned, ...joining],
    heldBefore: [...heldByPlan, ...holdsOf(joining)],
    heldAfter: [
      ...heldByPlan.filter(({ edits }) => edits.length === 0),
      ...holdsOf(planned.filter(({ isNew }) => isNew)),
      ...holdsOf(joining),
    ],
  };
}

/** The first slot with the ID. A second one makes the ID unavailable and does not replace the first. */
export function slotNamed(slots: readonly Slot[], id: SlotId): Slot | undefined {
  return slots.find((slot) => slot.id === id);
}

/** The sessions of today that the user skipped, as the note says. The slot of each has passed (D66). */
function skippedToday(
  { plan, logged, requestedOn }: ReplanRequest,
  assumptions: readonly Assumption[],
): WeekSession[] {
  const named = new Set<PlannedSessionId>(
    assumptions.flatMap((each) => (each.kind === "skip" ? [each.sessionId] : [])),
  );
  const isDone = (id: PlannedSessionId) => logged.some((each) => each.plannedSessionId === id);
  return plan.filter(({ id, date }) => named.has(id) && date === requestedOn && !isDone(id));
}

function toEntries(
  request: ReplanRequest,
  assumptions: readonly Assumption[],
  edits: readonly Edit[],
): Entry[] {
  const { plan, slots, logged, requestedOn } = request;
  const skipped = skippedToday(request, assumptions);
  const givenUp = new Set<PlannedSessionId>(
    assumptions.flatMap((each) => (each.kind === "give-up" ? [each.sessionId] : [])),
  );
  return plan.flatMap((session) => {
    const ownSlot = slots.find((slot) => slot.id === session.slotId);
    // toReplanRequest refuses a session with no slot.
    if (ownSlot === undefined) return [];
    const log = logged.find((each) => each.plannedSessionId === session.id);
    const isMissed = session.date < requestedOn || skipped.includes(session);
    const unlogged = isMissed ? "missed" : "ahead";
    const state = log ? "done" : givenUp.has(session.id) ? "given up" : unlogged;
    const own = edits.filter((edit) => edit.sessionId === session.id);
    const isAway = !log && session.fixed && session.cantAttend;
    return [{ session, ownSlot, state, isAway, log, edits: own }];
  });
}

function availableSlots(
  slots: readonly Slot[],
  request: ReplanRequest,
  assumptions: readonly Assumption[],
): Slot[] {
  const { weekStart, requestedOn } = request;
  const skipped = skippedToday(request, assumptions);
  const removals = assumptions.flatMap((each) => (each.kind === "remove-slot" ? [each] : []));
  return slots.flatMap((slot) => {
    const isAhead = isInWeek(weekStart, slot.date) && slot.date >= requestedOn;
    const isOnlyOne = slots.filter((other) => other.id === slot.id).length === 1;
    const hasPassed = skipped.some((session) => session.slotId === slot.id);
    const removed = removals.filter((each) => each.slotId === slot.id);
    if (!isAhead || hasPassed || !isOnlyOne) return [];
    if (removed.some((each) => each.sports === undefined)) return [];
    const lost = removed.flatMap((each) => each.sports ?? []);
    const sports = slot.sports.filter((sport) => !lost.some((each) => isSameSport(each, sport)));
    return [{ ...slot, sports }];
  });
}
