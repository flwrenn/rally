import { setTimeout as pause } from "node:timers/promises";
import { inspect } from "node:util";
import {
  type CalendarDate,
  isCalendarDate,
  isUserId,
  type LoggedSession,
  type LoggedSessionInput,
  type PlannedSession,
  type PlannedSessionInput,
  toLoggedSession,
  toPlannedSession,
  type UserId,
} from "@rally/engine";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  changePlannedSession,
  type Database,
  DatabaseError,
  type DateRange,
  deleteLoggedSession,
  listLoggedSessions as listStoredLogs,
  listPlannedSessions as listStoredPlans,
  migrateDatabase,
  movePlanLink,
  newLoggedSessionId,
  newPlannedSessionId,
  saveAttempt,
  saveLoggedSession,
  savePlannedSession,
} from "./index.ts";
import { openTestDatabase, type TestDatabase } from "./testing.ts";

// These tests compare sessions. The tests beside `session-changes.ts` read their revisions.
async function listPlannedSessions(db: Database, userId: UserId, range: DateRange) {
  const listed = await listStoredPlans(db, userId, range);
  return listed.map(({ revision: _, ...session }) => session);
}

async function listLoggedSessions(db: Database, userId: UserId, range: DateRange) {
  const listed = await listStoredLogs(db, userId, range);
  return listed.map(({ revision: _, ...session }) => session);
}

let database: TestDatabase;

beforeAll(async () => {
  database = await openTestDatabase();
});

afterAll(async () => {
  await database.close();
});

// One database serves the whole file, so each test works as a user of its own.
let users = 0;

function newUser(): UserId {
  users += 1;
  const userId = `user-${users}`;
  if (!isUserId(userId)) throw new Error("the test made a user id the record refuses");
  return userId;
}

function day(text: string): CalendarDate {
  if (!isCalendarDate(text)) throw new Error("the test wrote a day the record refuses");
  return text;
}

const week = { from: day("2026-01-05"), to: day("2026-01-11") };

function planned(input: { userId: string } & Partial<PlannedSessionInput>): PlannedSession {
  const parsed = toPlannedSession({
    id: newPlannedSessionId(),
    date: "2026-01-05",
    sport: "trail-running",
    sessionType: "easy run",
    tier: "supporting",
    minutes: 45,
    confirmation: { kind: "entered" },
    ...input,
  });
  if (!parsed.ok) throw new Error(`the test built a session the record refuses: ${why(parsed)}`);
  return parsed.value;
}

function logged(input: { userId: string } & Partial<LoggedSessionInput>): LoggedSession {
  const parsed = toLoggedSession({
    id: newLoggedSessionId(),
    date: "2026-01-05",
    sport: "trail-running",
    sessionType: "easy run",
    minutes: 45,
    effort: 4,
    ...input,
  });
  if (!parsed.ok) throw new Error(`the test built a session the record refuses: ${why(parsed)}`);
  return parsed.value;
}

function why(parsed: { issues: { field: string; problem: string }[] }): string {
  return parsed.issues.map((issue) => `${issue.field} ${issue.problem}`).join(", ");
}

// PGlite's clock has millisecond resolution: 50 saves in a row got 8 distinct
// creation times. A real server gave 50. A test that reads the order of
// creation therefore leaves more than a millisecond between two saves.
async function saveInOrder<T>(sessions: readonly T[], save: (session: T) => Promise<unknown>) {
  for (const session of sessions) {
    await save(session);
    await pause(5);
  }
}

type Planted = Record<string, string | number | null>;

/** Writes a row with SQL, for a state that no repository function writes. */
function plant(table: string, row: Planted): Promise<void> {
  const literal = (value: string | number | null) => {
    if (value === null) return "null";
    return typeof value === "number" ? String(value) : `'${value.replaceAll("'", "''")}'`;
  };
  const columns = Object.keys(row).join(", ");
  const values = Object.values(row).map(literal).join(", ");
  return database.execute(`insert into ${table} (${columns}) values (${values})`);
}

// No test saves a session of this type, so finding it in an error proves that
// the error carries a value of the refused row.
const plantedSessionType = "planted hill repeats";

function plannedRow(userId: string, overrides: Planted = {}): Planted {
  return {
    id: newPlannedSessionId(),
    user_id: userId,
    date: "2026-01-05",
    sport: "trail-running",
    sport_name: null,
    session_type: plantedSessionType,
    tier: "key",
    minutes: 45,
    confirmation: "entered",
    confirmed_at: null,
    ...overrides,
  };
}

function loggedRow(userId: string, overrides: Planted = {}): Planted {
  return {
    id: newLoggedSessionId(),
    user_id: userId,
    date: "2026-01-05",
    sport: "trail-running",
    sport_name: null,
    session_type: plantedSessionType,
    minutes: 45,
    effort: 4,
    breathing: null,
    legs: null,
    upper_body: null,
    planned_session_id: null,
    ...overrides,
  };
}

const sportVariants = [
  { sport: "trail-running" },
  { sport: "gym" },
  { sport: "bouldering" },
  { sport: "other", sportName: "padel" },
];

describe("planned sessions", () => {
  test("a tier correction keeps confirmation and leaves other users and extractions alone", async () => {
    const userId = newUser();
    const session = planned({
      userId,
      confirmation: { kind: "confirmed", confirmedAt: "2026-01-03T12:30:00.000Z" },
    });
    const extracted = planned({ userId });
    const { db } = database;
    await savePlannedSession(db, session);
    await database.plantUnconfirmed(extracted);
    const asKey = (one: PlannedSession, owner = userId) =>
      changePlannedSession(db, { ...one, userId: owner, tier: "key" }, 1);
    expect(await asKey(session, newUser())).toStrictEqual({ kind: "not-found" });
    expect(await asKey(extracted)).toStrictEqual({ kind: "not-found" });
    await database.execute(
      `update planned_sessions set confirmation = 'entered' where id = '${extracted.id}'`,
    );
    expect(await listPlannedSessions(db, userId, week)).toEqual(
      expect.arrayContaining([session, extracted]),
    );
    const change = { ...session, tier: "optional", confirmation: { kind: "entered" } } as const;
    expect(await changePlannedSession(db, change, 1)).toMatchObject({ kind: "changed" });
    expect(await listPlannedSessions(db, userId, week)).toEqual(
      expect.arrayContaining([{ ...session, tier: "optional" }, extracted]),
    );
  });

  test.each(sportVariants)("a saved $sport session comes back equal", async (variant) => {
    const userId = newUser();
    const session = planned({ userId, ...variant });

    await savePlannedSession(database.db, session);

    expect(await listPlannedSessions(database.db, userId, week)).toStrictEqual([session]);
  });

  test.each(["2026-12-06T09:30:00.123Z", "0001-01-01T00:00:00.000Z", "9999-12-31T23:59:59.999Z"])(
    "a session confirmed at %s comes back with that time",
    async (confirmedAt) => {
      const userId = newUser();
      const session = planned({ userId, confirmation: { kind: "confirmed", confirmedAt } });

      await savePlannedSession(database.db, session);

      const listed = await listPlannedSessions(database.db, userId, week);
      expect(listed).toStrictEqual([session]);
      expect(listed[0]?.confirmation).toStrictEqual({ kind: "confirmed", confirmedAt });
    },
  );

  test("an unconfirmed session is not listed", async () => {
    const userId = newUser();
    const entered = planned({ userId });
    await plant("planned_sessions", plannedRow(userId, { confirmation: "unconfirmed" }));
    await savePlannedSession(database.db, entered);

    expect(await listPlannedSessions(database.db, userId, week)).toStrictEqual([entered]);
  });

  test("another user's sessions never come back", async () => {
    const userId = newUser();
    const mine = planned({ userId });
    await savePlannedSession(database.db, mine);
    await savePlannedSession(database.db, planned({ userId: newUser() }));

    expect(await listPlannedSessions(database.db, userId, week)).toStrictEqual([mine]);
  });

  test("the range includes its first and its last day", async () => {
    const userId = newUser();
    const first = planned({ userId, date: "2026-01-05" });
    const last = planned({ userId, date: "2026-01-11" });
    for (const session of [
      planned({ userId, date: "2026-01-04" }),
      first,
      last,
      planned({ userId, date: "2026-01-12" }),
    ]) {
      await savePlannedSession(database.db, session);
    }

    expect(await listPlannedSessions(database.db, userId, week)).toStrictEqual([first, last]);
  });

  test("the first and the last day of the record come back equal", async () => {
    const userId = newUser();
    const first = planned({ userId, date: "0001-01-01" });
    const last = planned({ userId, date: "9999-12-31" });
    await savePlannedSession(database.db, last);
    await savePlannedSession(database.db, first);

    const all = { from: day("0001-01-01"), to: day("9999-12-31") };
    expect(await listPlannedSessions(database.db, userId, all)).toStrictEqual([first, last]);
  });

  test("sessions come back by date, and within a day in the order they were saved", async () => {
    const userId = newUser();
    const later = planned({ userId, date: "2026-01-07" });
    const sameDay = ["one", "two", "three", "four", "five"].map((sessionType) =>
      planned({ userId, date: "2026-01-06", sessionType }),
    );
    await saveInOrder([later, ...sameDay], (session) => savePlannedSession(database.db, session));

    expect(await listPlannedSessions(database.db, userId, week)).toStrictEqual([...sameDay, later]);
  });
});

describe("logged sessions", () => {
  test.each([
    { sport: "trail-running", ratings: { breathing: 7, legs: 6, upperBody: 1 } },
    { sport: "gym", ratings: { breathing: 3, legs: 8, upperBody: 9 } },
    { sport: "bouldering", ratings: { breathing: 2, legs: 3, upperBody: 8 } },
    { sport: "other", sportName: "padel", ratings: { breathing: 5, legs: 5, upperBody: 4 } },
  ])("a saved $sport session comes back equal", async (variant) => {
    const userId = newUser();
    const session = logged({ userId, ...variant });

    expect(await saveLoggedSession(database.db, session)).toStrictEqual({ kind: "saved" });

    expect(await listLoggedSessions(database.db, userId, week)).toStrictEqual([session]);
  });

  test("ratings that were not given and a missing planned session come back absent", async () => {
    const userId = newUser();
    const session = logged({ userId, sport: "bouldering" });
    await saveLoggedSession(database.db, session);

    const listed = await listLoggedSessions(database.db, userId, week);
    expect(listed).toStrictEqual([session]);
    expect(listed[0]?.ratings).toStrictEqual({});
    expect(Object.keys(listed[0] ?? {})).not.toContain("plannedSessionId");
    expect(Object.keys(listed[0] ?? {})).not.toContain("sportName");
  });

  test("a rating of zero comes back as zero, beside ratings that were not given", async () => {
    const userId = newUser();
    const session = logged({ userId, effort: 0, ratings: { legs: 0 } });
    await saveLoggedSession(database.db, session);

    const listed = await listLoggedSessions(database.db, userId, week);
    expect(listed).toStrictEqual([session]);
    expect(listed[0]?.effort).toBe(0);
    expect(listed[0]?.ratings).toStrictEqual({ legs: 0 });
  });

  test("another user's sessions never come back", async () => {
    const userId = newUser();
    const mine = logged({ userId });
    await saveLoggedSession(database.db, mine);
    await saveLoggedSession(database.db, logged({ userId: newUser() }));

    expect(await listLoggedSessions(database.db, userId, week)).toStrictEqual([mine]);
  });

  test("the range includes its first and its last day", async () => {
    const userId = newUser();
    const first = logged({ userId, date: "2026-01-05" });
    const last = logged({ userId, date: "2026-01-11" });
    for (const session of [
      logged({ userId, date: "2026-01-04" }),
      first,
      last,
      logged({ userId, date: "2026-01-12" }),
    ]) {
      await saveLoggedSession(database.db, session);
    }

    expect(await listLoggedSessions(database.db, userId, week)).toStrictEqual([first, last]);
  });

  test("sessions come back by date, and within a day in the order they were saved", async () => {
    const userId = newUser();
    const later = logged({ userId, date: "2026-01-07" });
    const sameDay = ["one", "two", "three", "four", "five"].map((sessionType) =>
      logged({ userId, date: "2026-01-06", sessionType }),
    );
    await saveInOrder([later, ...sameDay], (session) => saveLoggedSession(database.db, session));

    expect(await listLoggedSessions(database.db, userId, week)).toStrictEqual([...sameDay, later]);
  });

  test.each([
    { kind: "entered" } as const,
    { kind: "confirmed", confirmedAt: "2026-01-04T18:00:00.000Z" } as const,
  ])("a session keeps the $kind planned session it carried out", async (confirmation) => {
    const userId = newUser();
    const plan = planned({ userId, confirmation });
    await savePlannedSession(database.db, plan);
    const session = logged({ userId, plannedSessionId: plan.id });

    expect(await saveLoggedSession(database.db, session)).toStrictEqual({ kind: "saved" });

    const listed = await listLoggedSessions(database.db, userId, week);
    expect(listed).toStrictEqual([session]);
    expect(listed[0]?.plannedSessionId).toBe(plan.id);
  });

  test("a session cannot name another user's planned session", async () => {
    const userId = newUser();
    const theirs = planned({ userId: newUser() });
    await savePlannedSession(database.db, theirs);

    const result = await saveLoggedSession(
      database.db,
      logged({ userId, plannedSessionId: theirs.id }),
    );

    expect(result).toStrictEqual({ kind: "planned-session-not-usable" });
    expect(await listLoggedSessions(database.db, userId, week)).toStrictEqual([]);
  });

  test("a session cannot name an unconfirmed planned session", async () => {
    const userId = newUser();
    const plannedSessionId = newPlannedSessionId();
    await plant(
      "planned_sessions",
      plannedRow(userId, { id: plannedSessionId, confirmation: "unconfirmed" }),
    );

    const result = await saveLoggedSession(database.db, logged({ userId, plannedSessionId }));

    expect(result).toStrictEqual({ kind: "planned-session-not-usable" });
    expect(await listLoggedSessions(database.db, userId, week)).toStrictEqual([]);
  });

  test("a planned session takes one logged session, and a second one is refused", async () => {
    const userId = newUser();
    const plan = planned({ userId });
    await savePlannedSession(database.db, plan);
    const first = logged({ userId, plannedSessionId: plan.id });
    expect(await saveLoggedSession(database.db, first)).toStrictEqual({ kind: "saved" });

    // The second half of a split long run: it happened, and it is not the planned session.
    const second = logged({ userId, plannedSessionId: plan.id, minutes: 50 });
    const result = await saveLoggedSession(database.db, second);

    expect(result).toStrictEqual({ kind: "planned-session-already-logged" });
    expect(await listLoggedSessions(database.db, userId, week)).toStrictEqual([first]);

    const { plannedSessionId: _, ...unplanned } = second;
    expect(await saveLoggedSession(database.db, unplanned)).toStrictEqual({ kind: "saved" });
    expect(await listLoggedSessions(database.db, userId, week)).toHaveLength(2);
  });

  test.each([
    { name: "that was never saved", plannedSessionId: newPlannedSessionId() },
    { name: "whose id this package did not mint", plannedSessionId: "not-a-uuid" },
  ])("a session cannot name a planned session $name", async ({ plannedSessionId }) => {
    const userId = newUser();

    const result = await saveLoggedSession(database.db, logged({ userId, plannedSessionId }));

    expect(result).toStrictEqual({ kind: "planned-session-not-usable" });
    expect(await listLoggedSessions(database.db, userId, week)).toStrictEqual([]);
  });
});

function linkedTo(plan: PlannedSession, session: LoggedSession): LoggedSession {
  return { ...session, plannedSessionId: plan.id };
}

/** Tuesday's planned run, logged after it was stopped, and Wednesday's redo, not saved yet. */
async function abortedRun(userId = newUser()) {
  const plan = planned({ userId, date: "2026-01-06" });
  const aborted = logged({ userId, date: "2026-01-06", minutes: 10, effort: 2 });
  const redo = logged({ userId, date: "2026-01-07", ratings: { legs: 0 } });
  await savePlannedSession(database.db, plan);
  await saveLoggedSession(database.db, linkedTo(plan, aborted));
  return { userId, plan, aborted, redo };
}

function logsOf(userId: UserId) {
  return listLoggedSessions(database.db, userId, week);
}

// PGlite runs one transaction at a time, so what runs at once here only races on a server.
// There the pool opens its second connection in the first round, and the later rounds overlap:
// without either lock of a move, they failed.
const rounds = [1, 2, 3];

describe("saving a planned session whose id is taken", () => {
  test("answers with the one that is stored, and changes nothing", async () => {
    const userId = newUser();
    const stored = planned({ userId, minutes: 45 });
    expect(await savePlannedSession(database.db, stored)).toStrictEqual({ kind: "saved" });

    const changed = planned({ userId, id: stored.id, date: "2026-01-08", minutes: 50 });
    expect(await savePlannedSession(database.db, changed)).toStrictEqual({
      kind: "already-saved",
      session: { ...stored, revision: 1 },
    });
    expect(await listPlannedSessions(database.db, userId, week)).toStrictEqual([stored]);
  });

  test.each(rounds)("saves one of two copies that arrive at once, round %i", async () => {
    const userId = newUser();
    const session = planned({ userId });

    const results = await Promise.all([1, 2].map(() => savePlannedSession(database.db, session)));

    expect(results).toContainEqual({ kind: "saved" });
    expect(results).toContainEqual({ kind: "already-saved", session: { ...session, revision: 1 } });
    expect(await listPlannedSessions(database.db, userId, week)).toStrictEqual([session]);
  });

  test("answers like that in a restored database too", async () => {
    // A restore makes the constraints in the order of their names, so the primary key comes last.
    const restored = await openTestDatabase();
    const primaryKey = "planned_sessions_pkey";
    await restored.execute(`alter table planned_sessions drop constraint ${primaryKey}`);
    await restored.execute(
      `alter table planned_sessions add constraint ${primaryKey} primary key (id)`,
    );
    const session = planned({ userId: newUser() });
    await savePlannedSession(restored.db, session);

    expect(await savePlannedSession(restored.db, session)).toStrictEqual({
      kind: "already-saved",
      session: { ...session, revision: 1 },
    });
    await restored.close();
  });
});

describe("saving a log whose id is taken", () => {
  test("answers with the log that is stored, and changes nothing", async () => {
    const userId = newUser();
    const stored = logged({ userId, effort: 4, ratings: { legs: 0 } });
    await saveLoggedSession(database.db, stored);

    const changed = logged({ userId, id: stored.id, date: "2026-01-08", effort: 9 });
    expect(await saveLoggedSession(database.db, changed)).toStrictEqual({
      kind: "already-saved",
      session: { ...stored, revision: 1 },
    });
    expect(await logsOf(userId)).toStrictEqual([stored]);
  });

  test.each(rounds)("saves one of two copies that arrive at once, round %i", async () => {
    const userId = newUser();
    const session = logged({ userId });

    const results = await Promise.all([1, 2].map(() => saveLoggedSession(database.db, session)));

    expect(results).toContainEqual({ kind: "saved" });
    expect(results).toContainEqual({ kind: "already-saved", session: { ...session, revision: 1 } });
    expect(await logsOf(userId)).toStrictEqual([session]);
  });
});

describe("saving another attempt at a planned session", () => {
  test("puts it on the plan and keeps the first log as unplanned", async () => {
    const { userId, plan, aborted, redo } = await abortedRun();

    const result = await saveAttempt(database.db, linkedTo(plan, redo), aborted.id);

    expect(result).toStrictEqual({ kind: "saved" });
    expect(await logsOf(userId)).toStrictEqual([aborted, linkedTo(plan, redo)]);
  });

  test("refuses a plan that is unknown, unconfirmed, another user's or not named", async () => {
    const { userId, plan, aborted, redo } = await abortedRun();
    const theirs = await abortedRun();
    const unconfirmed = planned({ userId });
    await database.plantUnconfirmed(unconfirmed);

    const others = [
      planned({ userId }),
      planned({ userId, id: "plan-1" }),
      unconfirmed,
      theirs.plan,
    ];
    for (const session of [redo, ...others.map((other) => linkedTo(other, redo))]) {
      const result = await saveAttempt(database.db, session, aborted.id);
      expect(result).toStrictEqual({ kind: "planned-session-not-usable" });
    }

    expect(await logsOf(userId)).toStrictEqual([linkedTo(plan, aborted)]);
    expect(await logsOf(theirs.userId)).toStrictEqual([linkedTo(theirs.plan, theirs.aborted)]);
  });

  test("refuses to take the place of a log that is not the one on the plan", async () => {
    const { userId, plan, aborted, redo } = await abortedRun();
    const theirs = await abortedRun();
    const unplanned = logged({ userId, date: "2026-01-08" });
    await saveLoggedSession(database.db, unplanned);
    const other = planned({ userId });
    await savePlannedSession(database.db, other);
    const before = await logsOf(userId);

    const onPlan = { ...linkedTo(plan, aborted), revision: 1 };
    for (const { id } of [unplanned, theirs.aborted, logged({ userId })]) {
      const result = await saveAttempt(database.db, linkedTo(plan, redo), id);
      expect(result).toStrictEqual({ kind: "first-not-on-plan", onPlan });
    }
    const unminted = logged({ userId, id: "log-1" });
    expect(await saveAttempt(database.db, linkedTo(plan, redo), unminted.id)).toStrictEqual({
      kind: "first-not-on-plan",
    });
    // The first log is on its own plan, and this one has no log.
    expect(await saveAttempt(database.db, linkedTo(other, redo), aborted.id)).toStrictEqual({
      kind: "first-not-on-plan",
    });

    expect(await logsOf(userId)).toStrictEqual(before);
    expect(await logsOf(theirs.userId)).toStrictEqual([linkedTo(theirs.plan, theirs.aborted)]);
  });

  test("leaves the first log on the plan when the attempt cannot be saved", async () => {
    const { userId, plan, aborted, redo } = await abortedRun();
    // Another user's log has the id, so the insert fails after the first link was cleared.
    const theirs = await abortedRun();
    const taken = linkedTo(plan, { ...redo, id: theirs.aborted.id });

    const failure: unknown = await saveAttempt(database.db, taken, aborted.id).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(DatabaseError);
    expect(failure).toMatchObject({ constraint: "logged_sessions_pkey" });
    expect(await logsOf(userId)).toStrictEqual([linkedTo(plan, aborted)]);
    expect(await logsOf(theirs.userId)).toStrictEqual([linkedTo(theirs.plan, theirs.aborted)]);
  });

  test("saves an id once, also after the plan was moved back to the first log", async () => {
    const { userId, plan, aborted, redo } = await abortedRun();
    const attempt = linkedTo(plan, redo);
    await saveAttempt(database.db, attempt, aborted.id);

    const changed = logged({ userId, id: redo.id, date: "2026-01-07", effort: 9 });
    expect(await saveAttempt(database.db, linkedTo(plan, changed), aborted.id)).toStrictEqual({
      kind: "already-saved",
      session: { ...attempt, revision: 1 },
    });
    await movePlanLink(database.db, userId, plan.id, aborted.id, redo.id);
    expect(await saveAttempt(database.db, attempt, aborted.id)).toStrictEqual({
      kind: "already-saved",
      session: { ...redo, revision: 2 },
    });

    expect(await logsOf(userId)).toStrictEqual([linkedTo(plan, aborted), redo]);
  });

  test.each(rounds)("saves one of two copies that arrive at once, round %i", async () => {
    const { userId, plan, aborted, redo } = await abortedRun();
    const attempt = linkedTo(plan, redo);

    const results = await Promise.all(
      [1, 2].map(() => saveAttempt(database.db, attempt, aborted.id)),
    );

    expect(results).toContainEqual({ kind: "saved" });
    expect(results).toContainEqual({ kind: "already-saved", session: { ...attempt, revision: 1 } });
    expect(await logsOf(userId)).toStrictEqual([aborted, attempt]);
  });

  test.each(rounds)("saves one of two attempts that arrive at once, round %i", async () => {
    const { userId, plan, aborted, redo } = await abortedRun();
    const other = logged({ userId, date: "2026-01-07", minutes: 30 });
    const attempts = [redo, other].map((one) => linkedTo(plan, one));

    const results = await Promise.all(
      attempts.map((attempt) => saveAttempt(database.db, attempt, aborted.id)),
    );

    const winner = attempts[results.findIndex(({ kind }) => kind === "saved")];
    expect(results).toContainEqual({
      kind: "first-not-on-plan",
      onPlan: { ...winner, revision: 1 },
    });
    expect(await logsOf(userId)).toStrictEqual([aborted, winner]);
  });
});

describe("moving a planned session's link to another log", () => {
  /** The aborted run, and its redo logged as unplanned. */
  async function abortedAndRedone(userId = newUser()) {
    const run = await abortedRun(userId);
    await saveLoggedSession(database.db, run.redo);
    return run;
  }

  test("links the redo and keeps the aborted attempt as an unplanned log", async () => {
    const { userId, plan, aborted, redo } = await abortedAndRedone();

    const result = await movePlanLink(database.db, userId, plan.id, redo.id, aborted.id);

    expect(result).toStrictEqual({ kind: "linked" });
    expect(await logsOf(userId)).toStrictEqual([aborted, linkedTo(plan, redo)]);
    expect(await listPlannedSessions(database.db, userId, week)).toStrictEqual([plan]);
  });

  test("changes nothing when that log already holds the link", async () => {
    const { userId, plan, aborted, redo } = await abortedAndRedone();

    const result = await movePlanLink(database.db, userId, plan.id, aborted.id, redo.id);

    expect(result).toStrictEqual({ kind: "linked" });
    expect(await logsOf(userId)).toStrictEqual([linkedTo(plan, aborted), redo]);
  });

  test("refuses a plan that is unknown, unconfirmed or another user's", async () => {
    const { userId, aborted, redo } = await abortedAndRedone();
    const theirs = await abortedAndRedone();
    const unconfirmed = planned({ userId });
    await database.plantUnconfirmed(unconfirmed);
    const before = await logsOf(userId);
    const theirsBefore = await logsOf(theirs.userId);

    const unminted = planned({ userId, id: "plan-1" });
    for (const { id } of [planned({ userId }), unminted, unconfirmed, theirs.plan]) {
      const result = await movePlanLink(database.db, userId, id, redo.id, aborted.id);
      expect(result).toStrictEqual({ kind: "planned-session-not-usable" });
    }

    expect(await logsOf(userId)).toStrictEqual(before);
    expect(await logsOf(theirs.userId)).toStrictEqual(theirsBefore);
  });

  test("refuses a log that is unknown or another user's", async () => {
    const { userId, plan, aborted } = await abortedAndRedone();
    const theirs = await abortedAndRedone();
    const before = await logsOf(userId);
    const theirsBefore = await logsOf(theirs.userId);

    const unminted = logged({ userId, id: "log-1" });
    for (const { id } of [logged({ userId }), unminted, theirs.redo, theirs.aborted]) {
      const result = await movePlanLink(database.db, userId, plan.id, id, aborted.id);
      expect(result).toStrictEqual({ kind: "logged-session-not-found" });
    }

    expect(await logsOf(userId)).toStrictEqual(before);
    expect(await logsOf(theirs.userId)).toStrictEqual(theirsBefore);
  });

  test("refuses a log that carries out another planned session", async () => {
    const tuesday = await abortedAndRedone();
    const other = await abortedAndRedone(tuesday.userId);
    const before = await logsOf(tuesday.userId);

    const { userId, plan, aborted } = tuesday;
    const result = await movePlanLink(database.db, userId, plan.id, other.aborted.id, aborted.id);

    expect(result).toStrictEqual({ kind: "logged-session-linked-elsewhere" });
    expect(await logsOf(tuesday.userId)).toStrictEqual(before);
  });

  test("refuses a plan that no log carries out", async () => {
    const userId = newUser();
    const plan = planned({ userId });
    const [unplanned, first] = [logged({ userId }), logged({ userId, id: "log-1" })];
    await savePlannedSession(database.db, plan);
    await saveLoggedSession(database.db, unplanned);

    for (const { id } of [first, logged({ userId })]) {
      const result = await movePlanLink(database.db, userId, plan.id, unplanned.id, id);
      expect(result).toStrictEqual({ kind: "first-not-on-plan" });
    }

    expect(await logsOf(userId)).toStrictEqual([unplanned]);
  });

  test("leaves a log on the plan that is not the one it takes the place of", async () => {
    const { userId, plan, aborted, redo } = await abortedAndRedone();
    // The aborted attempt was deleted, and the plan was logged again.
    await deleteLoggedSession(database.db, userId, aborted.id, 1);
    const again = logged({ userId, date: "2026-01-08", plannedSessionId: plan.id });
    await saveLoggedSession(database.db, again);

    const result = await movePlanLink(database.db, userId, plan.id, redo.id, aborted.id);

    expect(result).toStrictEqual({ kind: "first-not-on-plan", onPlan: { ...again, revision: 1 } });
    expect(await logsOf(userId)).toStrictEqual([redo, again]);
  });

  test("leaves the first link in place when the second half of the move fails", async () => {
    const { userId, plan, aborted, redo } = await abortedAndRedone();
    // The table accepts the redo as it stands, and refuses it with any link.
    await database.execute(
      `alter table logged_sessions add constraint planted_failure
        check (id <> '${redo.id}' or planned_session_id is null)`,
    );

    const move = movePlanLink(database.db, userId, plan.id, redo.id, aborted.id);
    const failure: unknown = await move.catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(DatabaseError);
    expect(failure).toMatchObject({ constraint: "planted_failure" });
    expect(await logsOf(userId)).toStrictEqual([linkedTo(plan, aborted), redo]);
  });

  test.each(rounds)("two moves of one plan at once leave one link, round %i", async () => {
    const { userId, plan, aborted, redo } = await abortedAndRedone();
    const third = logged({ userId, date: "2026-01-08" });
    await saveLoggedSession(database.db, third);

    const results = await Promise.all(
      [redo, third].map(({ id }) => movePlanLink(database.db, userId, plan.id, id, aborted.id)),
    );

    const redoWon = results[0]?.kind === "linked";
    const winner = linkedTo(plan, redoWon ? redo : third);
    expect(results).toContainEqual({ kind: "linked" });
    expect(results).toContainEqual({
      kind: "first-not-on-plan",
      onPlan: { ...winner, revision: 2 },
    });
    expect(await logsOf(userId)).toStrictEqual(
      redoWon ? [aborted, winner, third] : [aborted, redo, winner],
    );
  });

  test.each(rounds)("two plans moved to one log at once keep a log each, round %i", async () => {
    const userId = newUser();
    const [first, second] = [await abortedAndRedone(userId), await abortedAndRedone(userId)];

    const results = await Promise.all(
      [first, second].map(({ plan, aborted }) =>
        movePlanLink(database.db, userId, plan.id, first.redo.id, aborted.id),
      ),
    );

    expect(results).toHaveLength(2);
    expect(results).toContainEqual({ kind: "linked" });
    expect(results).toContainEqual({ kind: "logged-session-linked-elsewhere" });
    const firstWon = results[0]?.kind === "linked";
    const [winner, loser] = firstWon ? [first, second] : [second, first];
    const logs = await logsOf(userId);
    expect(logs).toHaveLength(4);
    expect(logs).toEqual(
      expect.arrayContaining([
        winner.aborted,
        linkedTo(winner.plan, first.redo),
        linkedTo(loser.plan, loser.aborted),
        second.redo,
      ]),
    );
  });
});

describe("what the functions refuse before the database is asked", () => {
  // The engine takes any text without whitespace as an id. The column is a
  // uuid, which refuses "plan-1" and rewrites an upper-case uuid to lower case.
  test.each([
    "plan-1",
    "E125F0FE-C44F-4F17-BDFB-FF38E08DEED4",
    "00000000-0000-0000-0000-000000000000",
  ])("a session is not saved under %s, an id this package did not mint", async (id) => {
    const userId = newUser();

    await expect(savePlannedSession(database.db, planned({ userId, id }))).rejects.toThrow(
      /minted/,
    );
    await expect(saveLoggedSession(database.db, logged({ userId, id }))).rejects.toThrow(/minted/);

    expect(await listPlannedSessions(database.db, userId, week)).toStrictEqual([]);
    expect(await listLoggedSessions(database.db, userId, week)).toStrictEqual([]);
  });
});

describe("a stored row that the record cannot hold", () => {
  test("is reported as a database error that names the session and the field", async () => {
    const userId = newUser();
    const id = newPlannedSessionId();
    // The table takes an empty session type, and the engine does not.
    await plant("planned_sessions", plannedRow(userId, { id, session_type: "" }));

    const failure: unknown = await listPlannedSessions(database.db, userId, week).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(DatabaseError);
    expect(String(failure)).toContain(id);
    expect(String(failure)).toContain("sessionType");
  });
});

describe("what the database itself refuses", () => {
  const confirmedAt = "2026-01-04T18:00:00Z";

  test("it accepts the rows that each refusal below changes in one place", async () => {
    const userId = newUser();
    const plannedSessionId = newPlannedSessionId();

    await plant("planned_sessions", plannedRow(userId, { id: plannedSessionId }));
    await plant("logged_sessions", loggedRow(userId, { planned_session_id: plannedSessionId }));
    await plant("logged_sessions", loggedRow(userId, { sport: "bouldering" }));
    await plant("logged_sessions", loggedRow(userId, { sport: "other", sport_name: "padel" }));
    await plant(
      "planned_sessions",
      plannedRow(userId, { confirmation: "confirmed", confirmed_at: confirmedAt }),
    );
  });

  const rows = { planned_sessions: plannedRow, logged_sessions: loggedRow };
  type Table = keyof typeof rows;

  function refusedBy(table: Table, rule: string, changes: Planted[]) {
    return changes.map((change) => ({ table, constraint: `${table}_${rule}`, change }));
  }

  test.each([
    ...refusedBy("planned_sessions", "sport_listed", [{ sport: "swimming" }]),
    ...refusedBy("planned_sessions", "sport_name_only_for_other", [
      { sport_name: "padel" },
      { sport: "other" },
    ]),
    ...refusedBy("planned_sessions", "minutes_at_least_one", [{ minutes: 0 }]),
    ...refusedBy("planned_sessions", "tier_listed", [{ tier: "urgent" }]),
    ...refusedBy("planned_sessions", "confirmation_listed", [{ confirmation: "guessed" }]),
    ...refusedBy("planned_sessions", "confirmed_at_only_when_confirmed", [
      { confirmation: "confirmed" },
      { confirmed_at: confirmedAt },
      { confirmation: "unconfirmed", confirmed_at: confirmedAt },
    ]),
    ...refusedBy("logged_sessions", "sport_listed", [{ sport: "swimming" }]),
    ...refusedBy("logged_sessions", "sport_name_only_for_other", [
      { sport_name: "padel" },
      { sport: "other" },
    ]),
    ...refusedBy("logged_sessions", "minutes_at_least_one", [{ minutes: 0 }]),
    ...refusedBy("logged_sessions", "effort_0_to_10", [{ effort: 11 }, { effort: -1 }]),
    ...refusedBy("logged_sessions", "breathing_0_to_10", [{ breathing: 11 }, { breathing: -1 }]),
    ...refusedBy("logged_sessions", "legs_0_to_10", [{ legs: 11 }, { legs: -1 }]),
    ...refusedBy("logged_sessions", "upper_body_0_to_10", [{ upper_body: 11 }, { upper_body: -1 }]),
  ])("$constraint refuses $change", async ({ table, constraint, change }) => {
    const refusal: unknown = await plant(table, rows[table](newUser(), change)).catch(
      (error: unknown) => error,
    );

    expect(refusal).toBeInstanceOf(DatabaseError);
    expect(refusal).toMatchObject({ sqlState: "23514", constraint });
    expect(inspect(refusal, { depth: null, showHidden: true })).not.toContain(plantedSessionType);
  });

  test("a second logged row cannot point at the same planned session", async () => {
    const userId = newUser();
    const plannedSessionId = newPlannedSessionId();
    await plant("planned_sessions", plannedRow(userId, { id: plannedSessionId }));
    await plant("logged_sessions", loggedRow(userId, { planned_session_id: plannedSessionId }));

    const refusal: unknown = await plant(
      "logged_sessions",
      loggedRow(userId, { planned_session_id: plannedSessionId }),
    ).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(DatabaseError);
    expect(refusal).toMatchObject({
      sqlState: "23505",
      constraint: "logged_sessions_planned_session_id_unique",
    });
    expect(inspect(refusal, { depth: null, showHidden: true })).not.toContain(plantedSessionType);
  });

  test("a logged row cannot point at another user's planned session", async () => {
    const plannedSessionId = newPlannedSessionId();
    await plant("planned_sessions", plannedRow(newUser(), { id: plannedSessionId }));

    const refusal: unknown = await plant(
      "logged_sessions",
      loggedRow(newUser(), { planned_session_id: plannedSessionId }),
    ).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(DatabaseError);
    expect(refusal).toMatchObject({
      sqlState: "23503",
      constraint: "logged_sessions_planned_session_of_same_user_fkey",
    });
  });
});

describe("a refused write", () => {
  test("names the rule that refused it and holds no value of the row", async () => {
    const theirs = newUser();
    const session = logged({
      userId: newUser(),
      date: "2031-03-17",
      sport: "other",
      sportName: "underwater hockey",
      sessionType: "tournament final",
      minutes: 86_399,
    });
    // The id of another user's log is refused. The same user would get the stored log back.
    await saveLoggedSession(database.db, logged({ ...session, userId: theirs }));

    const refusal: unknown = await saveLoggedSession(database.db, session).catch(
      (error: unknown) => error,
    );

    expect(refusal).toBeInstanceOf(DatabaseError);
    expect(refusal).toMatchObject({ sqlState: "23505", constraint: "logged_sessions_pkey" });
    expect(refusal).not.toHaveProperty("cause");
    const printed = inspect(refusal, { depth: null, showHidden: true });
    for (const value of [
      session.id,
      session.userId,
      theirs,
      session.date,
      session.sportName,
      session.sessionType,
      String(session.minutes),
    ]) {
      expect(printed).not.toContain(value);
    }
  });
});

describe("the migrations", () => {
  test("applying them a second time changes nothing", async () => {
    const userId = newUser();
    const session = planned({ userId });
    await savePlannedSession(database.db, session);

    await migrateDatabase(database.db);

    expect(await listPlannedSessions(database.db, userId, week)).toStrictEqual([session]);
  });
});
