import { expect, test } from "vitest";
import type { Parsed } from "./parsed.ts";
import {
  confirmPlannedSession,
  isTier,
  type PlannedSession,
  type PlannedSessionInput,
  TIERS,
  toPlannedSession,
  type UnconfirmedPlannedSession,
} from "./planned-session.ts";
import { isInstant } from "./time.ts";

const entered = {
  id: "ps-1",
  userId: "user-1",
  date: "2026-12-08",
  sport: "trail-running",
  sessionType: "easy run",
  tier: "supporting",
  minutes: 45,
  confirmation: { kind: "entered" },
} satisfies PlannedSessionInput;

function parsedValue<T>(result: Parsed<T>): T {
  if (!result.ok) throw new Error(`expected a value, got ${JSON.stringify(result.issues)}`);
  return result.value;
}

function fieldsOf<T>(result: Parsed<T>): string[] {
  if (result.ok) throw new Error("expected issues, got a value");
  return result.issues.map((issue) => issue.field).sort();
}

test("a planned session entered by hand is usable as it arrives", () => {
  expect(toPlannedSession(entered)).toStrictEqual({
    ok: true,
    value: {
      id: "ps-1",
      userId: "user-1",
      date: "2026-12-08",
      sport: "trail-running",
      sessionType: "easy run",
      tier: "supporting",
      minutes: 45,
      confirmation: { kind: "entered" },
    },
  });
});

test("the tiers are key, supporting, and optional", () => {
  expect([...TIERS].sort()).toEqual(["key", "optional", "supporting"]);
  for (const tier of ["Key", "A", "priority", ""]) expect(isTier(tier)).toBe(false);
});

test("a planned session may leave its duration out, and then has no minutes at all", () => {
  const { minutes: _, ...withoutMinutes } = entered;
  expect(toPlannedSession(withoutMinutes)).toStrictEqual({
    ok: true,
    value: {
      id: "ps-1",
      userId: "user-1",
      date: "2026-12-08",
      sport: "trail-running",
      sessionType: "easy run",
      tier: "supporting",
      confirmation: { kind: "entered" },
    },
  });
  expect(toPlannedSession({ ...entered, minutes: undefined })).toStrictEqual(
    toPlannedSession(withoutMinutes),
  );
});

test("labels lose their outer spaces and runs of spaces", () => {
  const session = parsedValue(
    toPlannedSession({
      ...entered,
      sport: "other",
      sportName: "  Road   cycling ",
      sessionType: " Easy \t spin ",
    }),
  );
  expect(session).toMatchObject({
    sport: "other",
    sportName: "Road cycling",
    sessionType: "Easy spin",
  });
});

test("another sport needs the user's name for it, and a sport rally has takes none", () => {
  expect(fieldsOf(toPlannedSession({ ...entered, sport: "other" }))).toEqual(["sportName"]);
  expect(fieldsOf(toPlannedSession({ ...entered, sport: "other", sportName: "Gym" }))).toEqual([
    "sportName",
  ]);
  expect(fieldsOf(toPlannedSession({ ...entered, sport: "gym", sportName: "padel" }))).toEqual([
    "sportName",
  ]);
});

test("every invalid field is reported at once, by field", () => {
  const result = toPlannedSession({
    id: "",
    userId: "user 1",
    date: "2026-02-30",
    sport: "running",
    sessionType: "  ",
    tier: "A",
    minutes: 0,
    confirmation: { kind: "confirmed", confirmedAt: "yesterday" },
  });
  expect(fieldsOf(result)).toEqual([
    "confirmation.confirmedAt",
    "date",
    "id",
    "minutes",
    "sessionType",
    "sport",
    "tier",
    "userId",
  ]);
});

test("a session the AI extracted and the user confirmed records when it was confirmed", () => {
  const confirmed = { kind: "confirmed", confirmedAt: "2026-12-06T09:30:00.000Z" } as const;
  expect(
    parsedValue(toPlannedSession({ ...entered, confirmation: confirmed })).confirmation,
  ).toEqual(confirmed);
});

test("a session that is still unconfirmed is refused, even from an untyped caller", () => {
  const unconfirmed = { ...entered, confirmation: { kind: "unconfirmed" } } as const;
  // @ts-expect-error toPlannedSession builds only usable sessions
  expect(fieldsOf(toPlannedSession(unconfirmed))).toEqual(["confirmation"]);
});

test("a planned session comes back unchanged from JSON and from its own constructor", () => {
  const sessions = [
    parsedValue(toPlannedSession(entered)),
    parsedValue(
      toPlannedSession({ ...entered, minutes: undefined, sport: "other", sportName: "Padel" }),
    ),
    parsedValue(
      toPlannedSession({
        ...entered,
        confirmation: { kind: "confirmed", confirmedAt: "2026-12-06T09:30:00.000Z" },
      }),
    ),
  ];
  for (const session of sessions) {
    const stored: unknown = JSON.parse(JSON.stringify(session));
    expect(stored).toStrictEqual(session);
    expect(toPlannedSession(session)).toStrictEqual({ ok: true, value: session });
  }
});

test("confirming an extracted session makes it usable and records when", () => {
  const extracted: UnconfirmedPlannedSession = {
    ...parsedValue(toPlannedSession(entered)),
    confirmation: { kind: "unconfirmed" },
  };
  const at = "2026-12-06T09:30:00.000Z";
  if (!isInstant(at)) throw new Error("fixture is not an instant");
  expect(confirmPlannedSession(extracted, at)).toStrictEqual({
    id: "ps-1",
    userId: "user-1",
    date: "2026-12-08",
    sport: "trail-running",
    sessionType: "easy run",
    tier: "supporting",
    minutes: 45,
    confirmation: { kind: "confirmed", confirmedAt: "2026-12-06T09:30:00.000Z" },
  });
});

test("an unconfirmed session cannot be passed where a usable one is expected", () => {
  const extracted: UnconfirmedPlannedSession = {
    ...parsedValue(toPlannedSession(entered)),
    confirmation: { kind: "unconfirmed" },
  };
  const usable: PlannedSession[] = [];
  // @ts-expect-error data the AI extracted is unusable until the user confirms it (D9)
  usable.push(extracted);
  const at = "2026-12-06T09:30:00.000Z";
  if (!isInstant(at)) throw new Error("fixture is not an instant");
  // @ts-expect-error a session that is already usable has nothing to confirm
  confirmPlannedSession(parsedValue(toPlannedSession(entered)), at);
});

test("a planned session's fields cannot be changed in place", () => {
  const session = parsedValue(toPlannedSession(entered));
  const change = () => {
    // @ts-expect-error a new tier makes a new session, so that no reader sees one change
    session.tier = "key";
    // @ts-expect-error confirmation changes only through confirmPlannedSession
    session.confirmation = { kind: "entered" };
  };
  expect(change).toBeTypeOf("function");
});
