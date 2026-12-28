import type { PlannedSessionId } from "../record/ids.ts";
import { misfits } from "./day.ts";
import type { Placement, ReplanWeek } from "./week.ts";

const MOST_ON_AN_EASY_DAY = 2;

/** Whether a proposal keeps to its idea, next to the accepted ones of the same replan (D94). */
export function doesWhatItSays(week: ReplanWeek, accepted: readonly ReplanWeek[]): boolean {
  const { idea } = week.proposal;
  switch (idea) {
    case "keep-everything":
      return losesNothing(week);
    case "easier-days":
      return hasEasyDays(week);
    case "smallest-change":
      return accepted.every((other) => changesOf(week) <= changesOf(other));
    case "lighter-week":
      // L5 has judged it.
      return true;
    default:
      return idea satisfies never;
  }
}

/** No session is gone that some day still has room for. A fixed one has no other day. */
function losesNothing({ entries, after, closed, daysLeft }: ReplanWeek): boolean {
  const kept = new Set(after.map(({ session }) => session.id));
  return entries.every(({ session, state }) => {
    const isLost = (state === "ahead" || state === "missed") && !kept.has(session.id);
    if (!isLost || session.fixed) return true;
    return daysLeft.every((date) => {
      const visit = { session, place: { date }, placedBy: "edit" as const };
      return misfits([...after, visit], closed).includes(visit);
    });
  });
}

function hasEasyDays({ after, request }: ReplanWeek): boolean {
  return after.every(({ place: { date } }) => {
    const ahead = after.filter(({ place }) => place.date === date);
    const done = request.logged.filter((log) => log.date === date);
    return ahead.length + done.length <= MOST_ON_AN_EASY_DAY;
  });
}

/** How many sessions are in only one of the two weeks, or on another day or time in the other. */
function changesOf({ before, after }: ReplanWeek): number {
  const [from, to] = [placesOf(before), placesOf(after)];
  const ids = new Set([...from.keys(), ...to.keys()]);
  return [...ids].filter((id) => from.get(id) !== to.get(id)).length;
}

function placesOf(placements: readonly Placement[]): Map<PlannedSessionId, string> {
  return new Map(
    placements.map(({ session, place }) => [session.id, `${place.date} ${place.start ?? ""}`]),
  );
}
