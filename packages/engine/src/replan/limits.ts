import { isSameSport } from "../record/sport.ts";
import { mentionsHealth } from "./health-words.ts";
import { clashes, fits } from "./slot.ts";
import type { Break } from "./verdict.ts";
import type { Entry, Placement, ReplanWeek } from "./week.ts";

export function breaksOfL1({ entries, proposal }: ReplanWeek): Break[] {
  const edited = new Set(proposal.edits.map((edit) => edit.sessionId));
  return [...edited].flatMap((id) => {
    const entry = entries.find(({ session }) => session.id === id);
    return entry && mayBeEdited(entry) ? [] : [{ rule: "L1", sessionIds: [id] }];
  });
}

function mayBeEdited({ state, edits }: Entry): boolean {
  if (state === "done" || edits.length > 1) return false;
  return state !== "given up" || edits.every((edit) => edit.kind === "drop");
}

export function breaksOfL2({ entries }: ReplanWeek): Break[] {
  return entries.flatMap(({ session, edits }) => {
    const isBroken = edits.some((edit) => {
      if (edit.kind === "drop") return false;
      if (edit.kind === "move") return session.fixed;
      return !(session.fixed && session.cantAttend) || edit.slotId === session.slotId;
    });
    return isBroken ? [{ rule: "L2", sessionIds: [session.id] }] : [];
  });
}

export function breaksOfL3(week: ReplanWeek): Break[] {
  return week.after.flatMap((placement) =>
    isWellPlaced(placement, week) ? [] : [{ rule: "L3", sessionIds: [placement.entry.session.id] }],
  );
}

function isWellPlaced({ entry, slot, isNew }: Placement, week: ReplanWeek): boolean {
  // The note can take sports away from a slot, and only the available one says so.
  const offered = week.available.find((each) => each.id === slot?.id);
  if (slot === undefined || offered === undefined || !fits(entry.session, offered)) return false;
  if (week.heldAfter.some((held) => held.entry !== entry && clashes(held.slot, slot))) return false;
  const pushedOut = week.heldBefore.filter(
    (held) => held.entry.edits[0]?.kind === "drop" && clashes(held.slot, slot),
  );
  // A key session may push out a session of a lower tier, and no other session may (D76).
  const mayPushOut = (other: Entry) => entry.session.tier === "key" && other.session.tier !== "key";
  return !isNew || pushedOut.every((held) => mayPushOut(held.entry));
}

export function breaksOfL4({ entries, after }: ReplanWeek): Break[] {
  const kept = after.filter(({ entry }) => entry.session.tier === "optional");
  return entries.flatMap(({ session, state, edits }) => {
    const isDropped = edits[0]?.kind === "drop" && session.tier === "key";
    const couldTakePlace = state === "ahead" && !(session.fixed && session.cantAttend);
    if (!isDropped || !couldTakePlace) return [];
    if (!kept.some(({ entry }) => isSameSport(entry.session, session))) return [];
    return [{ rule: "L4", sessionIds: [session.id] }];
  });
}

export function breaksOfL5({ request, proposal }: ReplanWeek): Break[] {
  const isMentioned = proposal.noteMentionsHealth || mentionsHealth(request.note ?? "");
  return isMentioned ? [{ rule: "L5", sessionIds: [] }] : [];
}
