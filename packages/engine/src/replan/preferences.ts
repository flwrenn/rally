import type { PlannedSessionId } from "../record/ids.ts";
import { TIERS, type Tier } from "../record/planned-session.ts";
import type { BodyAreaRatings } from "../record/ratings.ts";
import type { SessionSport, SessionType } from "../record/sport.ts";
import type { CalendarDate } from "../record/time.ts";
import { type Hours, hoursOf, misfits } from "./day.ts";
import { type BodyArea, expectedRating, type TieredLog } from "./expected-rating.ts";
import { daysBetween } from "./request.ts";
import type { Break, PreferenceId } from "./verdict.ts";
import { doneHours, type ReplanWeek } from "./week.ts";

/** A session on a day, whether it is logged, in the week after, or planned for next week. */
type Bout = SessionSport & {
  /** Set for a session of the week after. A break names only those. */
  readonly aheadId?: PlannedSessionId;
  readonly date: CalendarDate;
  readonly sessionType: SessionType;
  readonly tier: Tier | undefined;
  /** Undefined when nobody knows when the session started. */
  readonly hours: Hours | undefined;
  readonly ratings: BodyAreaRatings;
};

const LEAST_MINUTES_APART = 180;
const HIGH = 7;
const BODY_AREAS: readonly BodyArea[] = ["breathing", "legs", "upperBody"];

export function breaksOfP1(week: ReplanWeek): Break[] {
  const bouts = [...doneBouts(week), ...boutsAhead(week)];
  const runs = bouts.filter(({ sport }) => sport === "trail-running");
  return bouts
    .filter(({ sport }) => sport === "gym")
    .flatMap((strength) =>
      runs
        .filter((endurance) => endurance.date === strength.date)
        .filter((endurance) => !sitsWell(strength, endurance, week.orders))
        .flatMap((endurance) => breakOf("P1", strength, endurance)),
    );
}

/** Two sessions of unknown hours are not judged. The app gives the 3 hours as a tip (D89). */
function sitsWell(strength: Bout, endurance: Bout, orders: ReplanWeek["orders"]): boolean {
  if (strength.hours === undefined || endurance.hours === undefined) return true;
  const strengthFirst = strength.hours.from < endurance.hours.from;
  const minutesApart = strengthFirst
    ? endurance.hours.from - strength.hours.to
    : strength.hours.from - endurance.hours.to;
  if (minutesApart < LEAST_MINUTES_APART) return false;
  // An order that the note asks for on that day counts, and the tiers then do not (D67).
  const asked = orders.filter((order) => order.date === strength.date);
  if (asked.length > 0) return asked.every(({ first }) => (first === "strength") === strengthFirst);
  const [first, second] = strengthFirst ? [strength, endurance] : [endurance, strength];
  return !ranksAbove(second.tier, first.tier);
}

function ranksAbove(a: Tier | undefined, b: Tier | undefined): boolean {
  return a !== undefined && b !== undefined && TIERS.indexOf(a) < TIERS.indexOf(b);
}

export function breaksOfP2(week: ReplanWeek): Break[] {
  const history = tieredLogs(week);
  const nextWeek = week.request.nextPlan.map((each) => ({
    ...each,
    hours: undefined,
    ratings: {},
  }));
  const bouts: Bout[] = [...doneBouts(week), ...boutsAhead(week), ...nextWeek];
  const hard = bouts.flatMap((bout) => {
    const areas = highAreas(bout, history);
    return areas.length === 0 ? [] : [{ bout, areas }];
  });
  return hard.flatMap((first) =>
    hard
      .filter((second) => daysBetween(first.bout.date, second.bout.date) === 1)
      .filter((second) => first.areas.some((area) => second.areas.includes(area)))
      .flatMap((second) => breakOf("P2", first.bout, second.bout)),
  );
}

function highAreas(bout: Bout, history: readonly TieredLog[]): BodyArea[] {
  return BODY_AREAS.filter((area) => {
    const rating = bout.ratings[area] ?? expectedRating(bout, area, history)?.average;
    return rating !== undefined && rating >= HIGH;
  });
}

/** The week is full for a missed session when no day has room for it before the edits (D83). */
export function breaksOfP3({ entries, before, closed, daysLeft, proposal }: ReplanWeek): Break[] {
  return proposal.edits.flatMap((edit) => {
    const entry = entries.find(({ session }) => session.id === edit.sessionId);
    if (edit.kind !== "move" || entry?.state !== "missed" || entry.session.tier === "key")
      return [];
    const hasRoom = daysLeft.some((date) => {
      const visit = { session: entry.session, place: { date }, placedBy: "edit" as const };
      return !misfits([...before, visit], closed).includes(visit);
    });
    return hasRoom ? [] : [{ rule: "P3", sessionIds: [edit.sessionId] }];
  });
}

/** Nothing when no session of the week after is in it, because no proposal could change that. */
function breakOf(rule: PreferenceId, ...bouts: readonly Bout[]): Break[] {
  const sessionIds = bouts.flatMap(({ aheadId }) => aheadId ?? []);
  return sessionIds.length === 0 ? [] : [{ rule, sessionIds }];
}

function tieredLogs({ request }: ReplanWeek): TieredLog[] {
  const tiers = new Map(
    [...request.plan, ...request.earlierPlan].map((session) => [session.id, session.tier]),
  );
  return request.logged.map((log) => ({
    log,
    tier: log.plannedSessionId && tiers.get(log.plannedSessionId),
  }));
}

function doneBouts(week: ReplanWeek): Bout[] {
  return tieredLogs(week).map(({ log, tier }) => {
    const entry = week.entries.find((each) => each.log === log);
    return { ...log, tier, hours: entry && doneHours(entry) };
  });
}

function boutsAhead({ after }: ReplanWeek): Bout[] {
  return after.map(({ session, place }) => ({
    ...session,
    aheadId: session.id,
    date: place.date,
    hours: hoursOf(place.start, session.minutes),
    ratings: {},
  }));
}
