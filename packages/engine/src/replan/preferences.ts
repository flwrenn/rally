import type { PlannedSessionId } from "../record/ids.ts";
import { TIERS, type Tier } from "../record/planned-session.ts";
import type { BodyAreaRatings } from "../record/ratings.ts";
import type { SessionSport, SessionType } from "../record/sport.ts";
import type { CalendarDate } from "../record/time.ts";
import { type BodyArea, expectedRating, type TieredLog } from "./expected-rating.ts";
import { daysBetween } from "./request.ts";
import { clashes, fits, minuteOfDay } from "./slot.ts";
import type { Break, PreferenceId } from "./verdict.ts";
import type { ReplanWeek } from "./week.ts";

/** A session on a day, whether it is logged or in the week after. */
type Bout = SessionSport & {
  /** Set for a session of the week after. A break names only those. */
  readonly aheadId?: PlannedSessionId;
  readonly date: CalendarDate;
  /** Minutes from midnight. Undefined when nothing says when the session started. */
  readonly start: number | undefined;
  readonly minutes: number;
  readonly sessionType: SessionType;
  readonly tier: Tier | undefined;
  readonly ratings: BodyAreaRatings;
};

const HOURS_APART = { least: 180, most: 360 };
const HIGH = 7;
const BODY_AREAS: readonly BodyArea[] = ["breathing", "legs", "upperBody"];

export function breaksOfP1(week: ReplanWeek): Break[] {
  const bouts = toBouts(week, tieredLogs(week));
  const runs = bouts.filter(({ sport }) => sport === "trail-running");
  return bouts
    .filter(({ sport }) => sport === "gym")
    .flatMap((strength) =>
      runs
        .filter((endurance) => endurance.date === strength.date)
        .filter((endurance) => !sitsWell(strength, endurance))
        .flatMap((endurance) => breakOf("P1", strength, endurance)),
    );
}

function sitsWell(strength: Bout, endurance: Bout): boolean {
  if (strength.start === undefined || endurance.start === undefined) return false;
  const strengthFirst = strength.start < endurance.start;
  const gap = strengthFirst
    ? endurance.start - strength.start - strength.minutes
    : strength.start - endurance.start - endurance.minutes;
  if (gap < HOURS_APART.least || gap > HOURS_APART.most) return false;
  return strengthFirst || !ranksAbove(strength.tier, endurance.tier);
}

function ranksAbove(a: Tier | undefined, b: Tier | undefined): boolean {
  return a !== undefined && b !== undefined && TIERS.indexOf(a) < TIERS.indexOf(b);
}

export function breaksOfP2(week: ReplanWeek): Break[] {
  const history = tieredLogs(week);
  const hard = toBouts(week, history).map((bout) => ({ bout, areas: highAreas(bout, history) }));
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

export function breaksOfP3({ after, available, heldBefore }: ReplanWeek): Break[] {
  const free = available.filter((slot) => !heldBefore.some((held) => clashes(held.slot, slot)));
  return after.flatMap(({ entry: { session, state } }) => {
    if (state !== "missed" || session.tier === "key") return [];
    if (free.some((slot) => fits(session, slot))) return [];
    return [{ rule: "P3", sessionIds: [session.id] }];
  });
}

/** Nothing when both sessions are done, because no proposal could change that. */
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

function toBouts({ entries, after }: ReplanWeek, history: readonly TieredLog[]): Bout[] {
  const done = history.map(({ log, tier }): Bout => {
    const slot = entries.find((entry) => entry.log === log)?.ownSlot;
    const start = slot?.date === log.date ? minuteOfDay(slot.start) : undefined;
    return { ...log, tier, start };
  });
  const ahead = after.flatMap(({ entry: { session }, slot }): Bout[] => {
    if (slot === undefined) return [];
    const { date } = slot;
    return [{ ...session, aheadId: session.id, date, start: minuteOfDay(slot.start), ratings: {} }];
  });
  return [...done, ...ahead];
}
