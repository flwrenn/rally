import { expect, test } from "vitest";
import type { SessionType } from "../record/sport.ts";
import { gym, named, type Past, run, week } from "../scenarios/build.ts";
import { expectedRating, type TieredLog } from "./expected-rating.ts";

const legs = (...ratings: number[]) => ratings.map((rating) => ({ legs: rating }));

function history(...past: Past[]): TieredLog[] {
  const { logged, earlierPlan } = week({ today: "mon", plan: [], past });
  return logged.map((log) => ({
    log,
    tier: earlierPlan.find((planned) => planned.id === log.plannedSessionId)?.tier,
  }));
}

const tempo = { ...run, sessionType: "tempo" as SessionType, tier: "key" } as const;
const tempoRuns = (...ratings: number[]): Past => ({
  type: "Tempò",
  sport: run,
  tier: "key",
  ratings: legs(...ratings),
});

test("three rated sessions of the type make an average, with no rounding", () => {
  expect(expectedRating(tempo, "legs", history(tempoRuns(7, 7, 6)))).toEqual({
    average: 20 / 3,
    from: "session type",
  });
  const twenty = Array.from({ length: 20 }, (_, index) => (index === 0 ? 6 : 7));
  expect(expectedRating(tempo, "legs", history(tempoRuns(...twenty)))?.average).toBe(6.95);
});

test("an average of 0 is an average, so nothing falls back from it", () => {
  const others: Past = { type: "race", sport: run, tier: "key", ratings: legs(9, 9, 9) };
  expect(expectedRating(tempo, "legs", history(tempoRuns(0, 0, 0), others))).toEqual({
    average: 0,
    from: "session type",
  });
});

test("too few rated sessions of the type fall back to the sport and tier, by the same count", () => {
  const others = (...ratings: number[]): Past => ({
    type: "race",
    sport: run,
    tier: "key",
    ratings: legs(...ratings),
  });
  expect(expectedRating(tempo, "legs", history(tempoRuns(9, 9), others(6)))).toEqual({
    average: 8,
    from: "sport and tier",
  });
  expect(expectedRating(tempo, "legs", history(tempoRuns(9), others(9)))).toBeUndefined();
  const otherTier: Past = { ...others(9, 9, 9), tier: "optional" };
  const otherSport: Past = { ...others(9, 9, 9), sport: gym };
  expect(expectedRating(tempo, "legs", history(otherTier, otherSport))).toBeUndefined();
});

test("each body area counts its own ratings", () => {
  const past = history({
    type: "tempo",
    sport: run,
    tier: "key",
    ratings: [{ legs: 8, breathing: 5 }, { legs: 8, breathing: 5 }, { breathing: 5 }],
  });
  expect(expectedRating(tempo, "breathing", past)?.average).toBe(5);
  expect(expectedRating(tempo, "legs", past)).toBeUndefined();
  expect(expectedRating(tempo, "upperBody", past)).toBeUndefined();
});

test("a session with no tier does not fall back, not even to others with no tier", () => {
  const unplanned: Past = { type: "race", sport: run, ratings: legs(9, 9, 9) };
  const session = { ...tempo, tier: undefined };
  expect(expectedRating(session, "legs", history(unplanned))).toBeUndefined();
});

test("each named sport has its own history", () => {
  const match = { ...named("Pádel"), sessionType: "match" as SessionType, tier: "key" } as const;
  const past = (sport: string): Past => ({
    type: "Match",
    sport: named(sport),
    tier: "key",
    ratings: legs(8, 8, 8),
  });
  expect(expectedRating(match, "legs", history(past("padel")))?.average).toBe(8);
  expect(expectedRating(match, "legs", history(past("handball")))).toBeUndefined();
});

test("a session type is a type even when it only repeats the sport", () => {
  for (const [sport, type] of [
    [run, "trail running"],
    [run, "trail-running"],
    [gym, "gym"],
    [named("padel"), "padel"],
  ] as const) {
    const past: Past[] = [
      { type, sport, tier: "key", ratings: legs(9, 9, 9) },
      { type: "other", sport, tier: "key", ratings: legs(1, 1, 1) },
    ];
    const same = { ...sport, sessionType: type as SessionType, tier: "key" } as const;
    expect(expectedRating(same, "legs", history(...past)), type).toEqual({
      average: 9,
      from: "session type",
    });
  }
});
