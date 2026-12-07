import { expect, test } from "vitest";
import { type LoggedSession, type LoggedSessionInput, toLoggedSession } from "./logged-session.ts";
import type { Parsed } from "./parsed.ts";

const bouldering = {
  id: "ls-1",
  userId: "user-1",
  date: "2026-12-08",
  sport: "bouldering",
  sessionType: "limit bouldering",
  minutes: 90,
  effort: 8,
  ratings: { breathing: 3, upperBody: 7 },
  plannedSessionId: "ps-1",
} satisfies LoggedSessionInput;

const run = {
  id: "ls-2",
  userId: "user-1",
  date: "2026-12-09",
  sport: "trail-running",
  sessionType: "easy run",
  minutes: 50,
  effort: 4,
} satisfies LoggedSessionInput;

function parsedValue<T>(result: Parsed<T>): T {
  if (!result.ok) throw new Error(`expected a value, got ${JSON.stringify(result.issues)}`);
  return result.value;
}

function fieldsOf<T>(result: Parsed<T>): string[] {
  if (result.ok) throw new Error("expected issues, got a value");
  return result.issues.map((issue) => issue.field).sort();
}

test("a logged session keeps its effort, minutes, ratings, and the planned session it carried out", () => {
  expect(toLoggedSession(bouldering)).toStrictEqual({
    ok: true,
    value: {
      id: "ls-1",
      userId: "user-1",
      date: "2026-12-08",
      sport: "bouldering",
      sessionType: "limit bouldering",
      minutes: 90,
      effort: 8,
      ratings: { breathing: 3, upperBody: 7 },
      plannedSessionId: "ps-1",
    },
  });
});

test("a logged session with no planned session and no ratings is normal", () => {
  expect(toLoggedSession(run)).toStrictEqual({
    ok: true,
    value: {
      id: "ls-2",
      userId: "user-1",
      date: "2026-12-09",
      sport: "trail-running",
      sessionType: "easy run",
      minutes: 50,
      effort: 4,
      ratings: {},
    },
  });
  expect(
    toLoggedSession({ ...run, ratings: { legs: undefined }, plannedSessionId: undefined }),
  ).toStrictEqual(toLoggedSession(run));
});

test("each body-area rating is optional on its own", () => {
  expect(parsedValue(toLoggedSession({ ...run, ratings: { legs: 6 } })).ratings).toStrictEqual({
    legs: 6,
  });
});

test("the body areas are breathing, legs, and upper body, for every sport", () => {
  const ratings = { breathing: 2, legs: 5, upperBody: 6 };
  for (const sport of [
    { sport: "bouldering" },
    { sport: "gym" },
    { sport: "trail-running" },
    { sport: "other", sportName: "Padel" },
  ]) {
    expect(parsedValue(toLoggedSession({ ...run, ...sport, ratings })).ratings).toStrictEqual(
      ratings,
    );
  }
});

test("a rating for an area the record does not have is not kept", () => {
  // @ts-expect-error fingers is not a body area of the record (D42)
  const result = toLoggedSession({ ...bouldering, ratings: { legs: 5, fingers: 4 } });
  expect(parsedValue(result).ratings).toStrictEqual({ legs: 5 });
});

test("effort is required, as a whole number from 0 to 10", () => {
  for (const effort of [11, -1, 6.5, Number.NaN]) {
    expect(fieldsOf(toLoggedSession({ ...run, effort }))).toEqual(["effort"]);
  }
  const { effort: _, ...withoutEffort } = run;
  // @ts-expect-error effort is required for every logged session
  expect(fieldsOf(toLoggedSession(withoutEffort))).toEqual(["effort"]);
});

test("every invalid field is reported at once, by field", () => {
  const result = toLoggedSession({
    id: " ",
    userId: "",
    date: "2026-12-32",
    sport: "climbing",
    sessionType: "",
    minutes: 12.5,
    effort: 12,
    ratings: { breathing: 11, legs: -2, upperBody: 0.5 },
    plannedSessionId: "ps 1",
  });
  expect(fieldsOf(result)).toEqual([
    "date",
    "effort",
    "id",
    "minutes",
    "plannedSessionId",
    "ratings.breathing",
    "ratings.legs",
    "ratings.upperBody",
    "sessionType",
    "sport",
    "userId",
  ]);
});

test("negative zero, which JSON can carry in, is stored as zero", () => {
  const session = parsedValue(toLoggedSession({ ...run, effort: -0, ratings: { breathing: -0 } }));
  expect(Object.is(session.effort, 0)).toBe(true);
  expect(Object.is(session.ratings.breathing, 0)).toBe(true);
});

test("a logged session comes back unchanged from JSON and from its own constructor", () => {
  const sessions = [
    parsedValue(toLoggedSession(bouldering)),
    parsedValue(toLoggedSession(run)),
    parsedValue(
      toLoggedSession({ ...run, sport: "other", sportName: "Ski touring", ratings: { legs: 7 } }),
    ),
  ];
  for (const session of sessions) {
    const stored: unknown = JSON.parse(JSON.stringify(session));
    expect(stored).toStrictEqual(session);
    expect(toLoggedSession(session)).toStrictEqual({ ok: true, value: session });
  }
});

test("the type itself refuses a name on a sport rally has and another sport without one", () => {
  const climbing = parsedValue(toLoggedSession(bouldering));
  const padel = parsedValue(toLoggedSession({ ...run, sport: "other", sportName: "Padel" }));
  if (climbing.sport !== "bouldering" || padel.sport !== "other") throw new Error("wrong fixtures");
  // @ts-expect-error a sport rally has does not keep another sport's name
  const renamed: LoggedSession = { ...padel, sport: "trail-running" };
  // @ts-expect-error another sport needs its name
  const nameless: LoggedSession = { ...climbing, sport: "other" };
  expect([renamed, nameless]).toHaveLength(2);
});

test("a logged session's fields cannot be changed in place", () => {
  const session: LoggedSession = parsedValue(toLoggedSession(bouldering));
  const change = () => {
    // @ts-expect-error a new sport makes a new session, so that no reader sees one change
    session.sport = "gym";
  };
  expect(change).toBeTypeOf("function");
});
