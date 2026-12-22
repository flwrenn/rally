import type { PlannedSessionId } from "../record/ids.ts";
import type { LoggedSession } from "../record/logged-session.ts";
import { isSameSport } from "../record/sport.ts";
import type { Assumption, Edit, Proposal } from "./proposal.ts";
import { isInWeek, type ReplanRequest, type WeekSession } from "./request.ts";
import type { Slot, SlotId } from "./slot.ts";

/** A planned session of the week, with what happened to it before the proposal. */
export type Entry = {
  readonly session: WeekSession;
  /** The slot the plan gave it, whatever the note says about that slot. */
  readonly ownSlot: Slot;
  readonly state: "done" | "given up" | "missed" | "ahead";
  /** The logged session that carried it out, when it is done. */
  readonly log: LoggedSession | undefined;
  /** More than one only in a proposal that breaks L1. */
  readonly edits: readonly Edit[];
};

/** A session of the week after. */
export type Placement = {
  readonly entry: Entry;
  /** True when an edit put the session there. */
  readonly isNew: boolean;
  /** The slot that the plan or the edit names, available or not. Undefined when there is none. */
  readonly slot: Slot | undefined;
};

/** A slot that a session takes up, so that no other session can use the time. */
export type Hold = { readonly entry: Entry; readonly slot: Slot };

/** One proposal set against one week. The rules read nothing else. */
export type ReplanWeek = {
  readonly request: ReplanRequest;
  readonly proposal: Proposal;
  readonly entries: readonly Entry[];
  /** The slots still ahead, as the note leaves them. */
  readonly available: readonly Slot[];
  readonly after: readonly Placement[];
  readonly heldBefore: readonly Hold[];
  readonly heldAfter: readonly Hold[];
};

export function toReplanWeek(request: ReplanRequest, proposal: Proposal): ReplanWeek {
  // Without a note there is nothing that an assumption could come from (D63).
  const assumptions = request.note?.trim() ? proposal.assumptions : [];
  const slots = [
    ...request.slots,
    ...assumptions.flatMap((each) => (each.kind === "add-slot" ? [each.slot] : [])),
  ];
  const available = availableSlots(slots, request, assumptions);
  const entries = toEntries(request, assumptions, proposal.edits);
  const find = (id: SlotId) => slots.find((slot) => slot.id === id);

  const after = entries.flatMap((entry): Placement[] => {
    const [edit] = entry.edits;
    if (edit === undefined) {
      const { session, state } = entry;
      const takesPlace = state === "ahead" && !(session.fixed && session.cantAttend);
      return takesPlace ? [{ entry, isNew: false, slot: entry.ownSlot }] : [];
    }
    return edit.kind === "drop" ? [] : [{ entry, isNew: true, slot: find(edit.slotId) }];
  });

  const heldBefore = entries.flatMap((entry): Hold[] => {
    const { ownSlot, state, log } = entry;
    const holds = state === "ahead" || log?.date === ownSlot.date;
    return holds ? [{ entry, slot: ownSlot }] : [];
  });
  const heldAfter = [
    ...heldBefore.filter(({ entry }) => entry.edits.length === 0),
    ...after.flatMap(({ entry, isNew, slot }) => (isNew && slot ? [{ entry, slot }] : [])),
  ];
  return { request, proposal, entries, available, after, heldBefore, heldAfter };
}

function toEntries(
  { plan, slots, logged, requestedOn }: ReplanRequest,
  assumptions: readonly Assumption[],
  edits: readonly Edit[],
): Entry[] {
  const givenUp = new Set<PlannedSessionId>(
    assumptions.flatMap((each) => (each.kind === "give-up" ? [each.sessionId] : [])),
  );
  return plan.flatMap((session) => {
    const ownSlot = slots.find((slot) => slot.id === session.slotId);
    // toReplanRequest refuses a session with no slot.
    if (ownSlot === undefined) return [];
    const log = logged.find((each) => each.plannedSessionId === session.id);
    const unlogged = session.date < requestedOn ? "missed" : "ahead";
    const state = log ? "done" : givenUp.has(session.id) ? "given up" : unlogged;
    const own = edits.filter((edit) => edit.sessionId === session.id);
    return [{ session, ownSlot, state, log, edits: own }];
  });
}

function availableSlots(
  slots: readonly Slot[],
  { weekStart, requestedOn }: ReplanRequest,
  assumptions: readonly Assumption[],
): Slot[] {
  const removals = assumptions.flatMap((each) => (each.kind === "remove-slot" ? [each] : []));
  return slots.flatMap((slot) => {
    const isAhead = isInWeek(weekStart, slot.date) && slot.date >= requestedOn;
    const isOnlyOne = slots.filter((other) => other.id === slot.id).length === 1;
    const removed = removals.filter((each) => each.slotId === slot.id);
    if (!isAhead || !isOnlyOne || removed.some((each) => each.sports === undefined)) return [];
    const lost = removed.flatMap((each) => each.sports ?? []);
    const sports = slot.sports.filter((sport) => !lost.some((each) => isSameSport(each, sport)));
    return [{ ...slot, sports }];
  });
}
