import type { LoggedSession } from "../record/logged-session.ts";
import type { Tier } from "../record/planned-session.ts";
import type { BodyAreaRatings } from "../record/ratings.ts";
import { foldLabel, isSameSport, type SessionSport, type SessionType } from "../record/sport.ts";

export type BodyArea = keyof BodyAreaRatings;

/** A logged session with the tier of the planned session it carried out, if it did (D65). */
export type TieredLog = { readonly log: LoggedSession; readonly tier: Tier | undefined };

export type ExpectedRating = {
  readonly average: number;
  /** What the average is taken over, so that the replanner can say when it fell back. */
  readonly from: "session type" | "sport and tier";
};

const RATINGS_NEEDED = 3;

/** What a session is expected to rate for one body area, or nothing when too few sessions tell. */
export function expectedRating(
  session: SessionSport & { readonly sessionType: SessionType; readonly tier: Tier | undefined },
  area: BodyArea,
  history: readonly TieredLog[],
): ExpectedRating | undefined {
  const sameSport = history.filter(({ log }) => isSameSport(log, session));
  const type = foldLabel(session.sessionType);
  const byType = average(
    sameSport.filter(({ log }) => foldLabel(log.sessionType) === type),
    area,
  );
  if (byType !== undefined) return { average: byType, from: "session type" };
  if (session.tier === undefined) return undefined;
  const byTier = average(
    sameSport.filter(({ tier }) => tier === session.tier),
    area,
  );
  return byTier === undefined ? undefined : { average: byTier, from: "sport and tier" };
}

function average(history: readonly TieredLog[], area: BodyArea): number | undefined {
  const ratings = history.flatMap(({ log }) => log.ratings[area] ?? []);
  if (ratings.length < RATINGS_NEEDED) return undefined;
  return ratings.reduce((sum: number, rating) => sum + rating, 0) / ratings.length;
}
