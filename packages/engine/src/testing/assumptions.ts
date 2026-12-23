import type { Assumption, Slot } from "../index.ts";

/** The slots that the assumptions add, for the week or for one session. */
export function addedSlots(assumptions: readonly Assumption[]): Slot[] {
  return assumptions.flatMap((each) =>
    (each.kind === "add-slot" || each.kind === "add-session") && each.slot ? [each.slot] : [],
  );
}

/** The assumption with the slot that it adds changed, when it adds one. */
export function withAddedSlot(each: Assumption, change: (slot: Slot) => Slot): Assumption {
  if (each.kind === "add-slot") return { ...each, slot: change(each.slot) };
  if (each.kind === "add-session" && each.slot) return { ...each, slot: change(each.slot) };
  return each;
}
