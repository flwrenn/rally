import { setTimeout as pause } from "node:timers/promises";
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
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { run, type Transaction } from "./database.ts";
import {
  changeLoggedSession,
  changePlannedSession,
  deleteLoggedSession,
  deletePlannedSession,
  findLoggedSession,
  listLoggedSessions,
  listPlannedSessions,
  movePlanLink,
  newLoggedSessionId,
  newPlannedSessionId,
  saveAttempt,
  saveLoggedSession,
  savePlannedSession,
} from "./index.ts";
import { openTestDatabase, type TestDatabase } from "./testing.ts";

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
  const userId = `user-${++users}`;
  if (!isUserId(userId)) throw new Error("the test made a user id the record refuses");
  return userId;
}

function day(text: string): CalendarDate {
  if (!isCalendarDate(text)) throw new Error("the test wrote a day the record refuses");
  return text;
}
const range = { from: day("2026-01-05"), to: day("2026-01-18") };

const easyRun = { date: "2026-01-05", sport: "trail-running", sessionType: "Easy run" };

function plannedRun(userId: UserId, input: Partial<PlannedSessionInput> = {}): PlannedSession {
  const parsed = toPlannedSession({
    ...easyRun,
    id: newPlannedSessionId(),
    userId,
    tier: "supporting",
    minutes: 40,
    confirmation: { kind: "entered" },
    ...input,
  });
  if (!parsed.ok) throw new Error("the test built a planned session the record refuses");
  return parsed.value;
}

function loggedRun(userId: UserId, input: Partial<LoggedSessionInput> = {}): LoggedSession {
  const parsed = toLoggedSession({
    ...easyRun,
    id: newLoggedSessionId(),
    userId,
    minutes: 35,
    effort: 8,
    ...input,
  });
  if (!parsed.ok) throw new Error("the test built a log the record refuses");
  return parsed.value;
}

/** The same planned session or log, with other values. */
const plannedAs = (plan: PlannedSession, change: Partial<PlannedSessionInput>) =>
  plannedRun(plan.userId, { ...plan, ...change });
const loggedAs = (log: LoggedSession, change: Partial<LoggedSessionInput>) =>
  loggedRun(log.userId, { ...log, ...change });

/** A planned run and the log that carried it out. */
async function runWithLog(userId = newUser(), log: Partial<LoggedSessionInput> = {}) {
  const plan = plannedRun(userId);
  await savePlannedSession(database.db, plan);
  const linked = loggedRun(userId, { plannedSessionId: plan.id, ...log });
  await saveLoggedSession(database.db, linked);
  return { userId, plan, log: linked };
}

async function record(userId: UserId) {
  const [planned, logged] = await Promise.all([
    listPlannedSessions(database.db, userId, range),
    listLoggedSessions(database.db, userId, range),
  ]);
  return { planned, logged };
}

const at = <T extends object>(revision: number, session: T) => ({ ...session, revision });
const unplanned = ({ plannedSessionId: _, ...log }: LoggedSession) => log;

describe("changing a log", () => {
  test("replaces what it holds, clears a rating, and keeps a rating of zero", async () => {
    const { userId, plan, log } = await runWithLog(undefined, { ratings: { breathing: 2 } });
    const { plannedSessionId: _, ...next } = loggedRun(userId, {
      id: log.id,
      date: "2026-01-14",
      sport: "other",
      sportName: "Padel",
      sessionType: "Match",
      minutes: 60,
      effort: 0,
      ratings: { legs: 0 },
    });

    const result = await changeLoggedSession(database.db, next, 1);

    // The link is not part of a change, so it stays.
    const stored = at(2, { ...next, plannedSessionId: plan.id });
    expect(result).toStrictEqual({ kind: "changed", session: stored });
    expect(await record(userId)).toStrictEqual({ planned: [at(1, plan)], logged: [stored] });
  });

  test("answers a repeat like the change, and refuses an older one that comes late", async () => {
    const { userId, log } = await runWithLog();
    const first = loggedAs(log, { minutes: 45 });
    const second = loggedAs(log, { minutes: 50 });
    await changeLoggedSession(database.db, first, 1);
    expect(await changeLoggedSession(database.db, first, 1)).toStrictEqual({
      kind: "changed",
      session: at(2, first),
    });

    await changeLoggedSession(database.db, second, 2);

    expect(await changeLoggedSession(database.db, first, 1)).toStrictEqual({
      kind: "overtaken",
      session: at(3, second),
    });
    expect((await record(userId)).logged).toStrictEqual([at(3, second)]);
  });

  test("finds no log that is another user's, unknown or deleted", async () => {
    const { userId, log } = await runWithLog();
    const deleted = loggedRun(userId, { date: "2026-01-06" });
    await saveLoggedSession(database.db, deleted);
    await deleteLoggedSession(database.db, userId, deleted.id, 1);

    for (const target of [
      { ...log, userId: newUser() },
      loggedRun(userId),
      loggedRun(userId, { id: "log-1" }),
      deleted,
    ]) {
      const change = loggedAs(target, { minutes: 99 });
      expect(await changeLoggedSession(database.db, change, 1)).toStrictEqual({
        kind: "not-found",
      });
    }
    expect((await record(userId)).logged).toStrictEqual([at(1, log)]);
  });
});

describe("changing a planned session", () => {
  test("replaces what it holds and keeps its confirmation", async () => {
    const userId = newUser();
    const plan = plannedRun(userId, {
      confirmation: { kind: "confirmed", confirmedAt: "2026-01-03T12:30:00.000Z" },
    });
    await savePlannedSession(database.db, plan);
    const next = plannedRun(userId, {
      id: plan.id,
      date: "2026-01-14",
      sport: "bouldering",
      sessionType: "Technique",
      minutes: 60,
      tier: "key",
    });

    const result = await changePlannedSession(database.db, next, 1);

    const stored = at(2, { ...next, confirmation: plan.confirmation });
    expect(result).toStrictEqual({ kind: "changed", session: stored });
    expect((await record(userId)).planned).toStrictEqual([stored]);
  });

  test("gives its log the new name when the log had the old one", async () => {
    const { userId, plan, log } = await runWithLog();
    const name = { sport: "other", sportName: "Hiking", sessionType: "Recovery" };
    const next = plannedRun(userId, { ...plan, ...name });

    const result = await changePlannedSession(database.db, next, 1);

    const renamed = at(2, loggedRun(userId, { ...log, ...name }));
    expect(result).toStrictEqual({ kind: "changed", session: at(2, next), log: renamed });
    expect(await record(userId)).toStrictEqual({ planned: [at(2, next)], logged: [renamed] });
  });

  test.each([
    { name: "a log with a name of its own", log: { sessionType: "Hill repeats" }, change: {} },
    { name: "a log when only the minutes change", log: {}, change: { sessionType: "Easy run" } },
  ])("leaves $name alone", async ({ log: named, change }) => {
    const { userId, plan, log } = await runWithLog(undefined, named);
    const next = plannedRun(userId, {
      ...plan,
      sessionType: "Recovery run",
      minutes: 55,
      ...change,
    });

    const result = await changePlannedSession(database.db, next, 1);

    expect(result).toStrictEqual({ kind: "changed", session: at(2, next) });
    expect((await record(userId)).logged).toStrictEqual([at(1, log)]);
  });

  test("leaves the logs of other planned sessions and unplanned ones alone", async () => {
    const { userId, plan } = await runWithLog();
    const other = await runWithLog(userId);
    const loose = loggedRun(userId, { date: "2026-01-06" });
    await saveLoggedSession(database.db, loose);

    await changePlannedSession(database.db, plannedAs(plan, { sessionType: "X" }), 1);

    const { logged } = await record(userId);
    expect(logged).toContainEqual(at(1, other.log));
    expect(logged).toContainEqual(at(1, loose));
  });

  test("answers a repeat like the change, and refuses an older one that comes late", async () => {
    const { userId, plan } = await runWithLog();
    const first = plannedAs(plan, { tier: "key" });
    const second = plannedAs(plan, { tier: "optional" });
    await changePlannedSession(database.db, first, 1);
    expect(await changePlannedSession(database.db, first, 1)).toStrictEqual({
      kind: "changed",
      session: at(2, first),
    });

    await changePlannedSession(database.db, second, 2);

    expect(await changePlannedSession(database.db, first, 1)).toStrictEqual({
      kind: "overtaken",
      session: at(3, second),
    });
    expect((await record(userId)).planned).toStrictEqual([at(3, second)]);
  });

  test("finds no planned session that is another user's, unconfirmed or unknown", async () => {
    const { userId, plan } = await runWithLog();
    const extracted = plannedRun(userId);
    await database.plantUnconfirmed(extracted);

    for (const target of [
      { ...plan, userId: newUser() },
      extracted,
      plannedRun(userId),
      plannedRun(userId, { id: "plan-1" }),
    ]) {
      expect(
        await changePlannedSession(database.db, plannedAs(target, { minutes: 99 }), 1),
      ).toStrictEqual({
        kind: "not-found",
      });
      expect(await deletePlannedSession(database.db, target.userId, target.id, 1)).toStrictEqual({
        kind: "not-found",
      });
    }
    expect((await record(userId)).planned).toStrictEqual([at(1, plan)]);
  });
});

describe("deleting a log", () => {
  test("leaves its planned session open for another log, and the other logs alone", async () => {
    const { userId, plan, log } = await runWithLog();
    const loose = loggedRun(userId, { date: "2026-01-06" });
    await saveLoggedSession(database.db, loose);

    expect(await deleteLoggedSession(database.db, userId, log.id, 1)).toStrictEqual({
      kind: "deleted",
    });

    expect(await record(userId)).toStrictEqual({ planned: [at(1, plan)], logged: [at(1, loose)] });
    const again = loggedRun(userId, { plannedSessionId: plan.id });
    expect(await saveLoggedSession(database.db, again)).toStrictEqual({ kind: "saved" });
  });

  test("refuses one that is another user's, unknown, or changed since", async () => {
    const { userId, log } = await runWithLog();
    const changed = loggedAs(log, { minutes: 50 });
    await changeLoggedSession(database.db, changed, 1);

    const remove = (owner: UserId, id = log.id, revision = 2) =>
      deleteLoggedSession(database.db, owner, id, revision);
    expect(await remove(newUser())).toStrictEqual({ kind: "not-found" });
    expect(await remove(userId, newLoggedSessionId())).toStrictEqual({ kind: "not-found" });
    expect(await remove(userId, loggedRun(userId, { id: "log-1" }).id)).toStrictEqual({
      kind: "not-found",
    });
    expect(await remove(userId, log.id, 1)).toStrictEqual({
      kind: "overtaken",
      session: at(2, changed),
    });
    expect((await record(userId)).logged).toStrictEqual([at(2, changed)]);
  });

  test("refuses one that was put on a planned session or taken off it since", async () => {
    const { userId, plan, log } = await runWithLog();
    const redo = loggedRun(userId, { date: "2026-01-06" });
    await saveLoggedSession(database.db, redo);
    await movePlanLink(database.db, userId, plan.id, redo.id, log.id);

    const now = [at(2, unplanned(log)), at(2, { ...redo, plannedSessionId: plan.id })];
    for (const [index, { id }] of [log, redo].entries()) {
      expect(await deleteLoggedSession(database.db, userId, id, 1)).toStrictEqual({
        kind: "overtaken",
        session: now[index],
      });
    }
    expect((await record(userId)).logged).toStrictEqual(now);
  });

  test("a save of it that comes late does not bring it back", async () => {
    const { userId, plan, log } = await runWithLog();
    const loose = loggedRun(userId, { date: "2026-01-06" });
    await saveLoggedSession(database.db, loose);
    for (const { id } of [log, loose]) await deleteLoggedSession(database.db, userId, id, 1);

    for (const late of [log, loose, loggedAs(loose, { minutes: 60 })]) {
      expect(await saveLoggedSession(database.db, late)).toStrictEqual({ kind: "deleted" });
    }

    expect(await record(userId)).toStrictEqual({ planned: [at(1, plan)], logged: [] });
  });

  test("another attempt that comes late does not come back, and the first log stays", async () => {
    const { userId, plan, log } = await runWithLog();
    const attempt = loggedRun(userId, { plannedSessionId: plan.id, date: "2026-01-06" });
    await saveAttempt(database.db, attempt, log.id);
    await deleteLoggedSession(database.db, userId, attempt.id, 1);
    await movePlanLink(database.db, userId, plan.id, log.id, attempt.id);
    const again = loggedRun(userId, { plannedSessionId: plan.id, date: "2026-01-07" });
    await saveLoggedSession(database.db, again);

    expect(await saveAttempt(database.db, attempt, again.id)).toStrictEqual({ kind: "deleted" });

    expect((await record(userId)).logged).toStrictEqual([at(2, unplanned(log)), at(1, again)]);
  });

  test("keeps the id for its own user alone", async () => {
    const { userId, log } = await runWithLog();
    await deleteLoggedSession(database.db, userId, log.id, 1);
    const other = newUser();
    const theirs = loggedRun(other, { id: log.id });

    expect(await saveLoggedSession(database.db, theirs)).toStrictEqual({ kind: "saved" });
    expect((await record(other)).logged).toStrictEqual([at(1, theirs)]);
  });
});

describe("deleting a planned session", () => {
  test("a repeat of a save on it is answered with the log that is stored", async () => {
    const { userId, plan, log } = await runWithLog();
    const attempt = loggedRun(userId, { plannedSessionId: plan.id, date: "2026-01-06" });
    await saveAttempt(database.db, attempt, log.id);
    await deletePlannedSession(database.db, userId, plan.id, 1);

    const [first, second] = (await record(userId)).logged;
    expect(await saveLoggedSession(database.db, log)).toStrictEqual({
      kind: "already-saved",
      session: first,
    });
    expect(await saveAttempt(database.db, attempt, log.id)).toStrictEqual({
      kind: "already-saved",
      session: second,
    });
    const other = loggedRun(userId, { plannedSessionId: plan.id });
    expect(await saveLoggedSession(database.db, other)).toStrictEqual({
      kind: "planned-session-not-usable",
    });

    // And once such a log was deleted, it stays deleted for both.
    await deleteLoggedSession(database.db, userId, attempt.id, 2);
    expect(await saveAttempt(database.db, attempt, log.id)).toStrictEqual({ kind: "deleted" });
    expect(await saveLoggedSession(database.db, attempt)).toStrictEqual({ kind: "deleted" });
  });

  test("keeps its log as unplanned, and answers with it", async () => {
    const { userId, plan, log } = await runWithLog();
    const other = await runWithLog(userId);

    expect(await deletePlannedSession(database.db, userId, plan.id, 1)).toStrictEqual({
      kind: "deleted",
      log: at(2, unplanned(log)),
    });

    const { planned, logged } = await record(userId);
    expect(planned).toStrictEqual([at(1, other.plan)]);
    expect(logged).toHaveLength(2);
    expect(logged).toContainEqual(at(2, unplanned(log)));
    expect(logged).toContainEqual(at(1, other.log));
  });

  test("deletes one with no log, and refuses one that was changed since", async () => {
    const userId = newUser();
    const plan = plannedRun(userId);
    await savePlannedSession(database.db, plan);
    const changed = plannedAs(plan, { minutes: 55 });
    await changePlannedSession(database.db, changed, 1);

    expect(await deletePlannedSession(database.db, userId, plan.id, 1)).toStrictEqual({
      kind: "overtaken",
      session: at(2, changed),
    });
    expect(await deletePlannedSession(database.db, userId, plan.id, 2)).toStrictEqual({
      kind: "deleted",
    });
    expect(await record(userId)).toStrictEqual({ planned: [], logged: [] });
  });
});

/** Waits until `tx` holds up this many requests, the ones that wait behind another one included. */
async function untilHeldUp(tx: Transaction, requests = 1) {
  const heldUp = sql`select 1 from pg_stat_activity
    where datname = current_database() and wait_event_type = 'Lock'`;
  const look = async () => {
    // A transaction keeps the first answer about the other connections until this clears it.
    await tx.execute(sql`select pg_stat_clear_snapshot()`);
    return tx.execute(heldUp);
  };
  await expect.poll(look, { interval: 10 }).toMatchObject({ rowCount: requests });
}

// PGlite has one connection, so nothing can wait for a lock there.
const onServer = test.skipIf(!process.env.RALLY_TEST_DATABASE_URL);

onServer("a save that waits for the delete of its log does not bring it back", async () => {
  const { db } = database;
  const { userId, plan, log } = await runWithLog();
  const late = await run(db, (driver) =>
    driver.transaction(async (tx) => {
      // What `deleteLoggedSession` does, held open.
      await tx.execute(
        sql`insert into deleted_logged_sessions (user_id, id) values (${userId}, ${log.id})`,
      );
      await tx.execute(sql`delete from logged_sessions where id = ${log.id}`);
      const save = saveLoggedSession(db, log);
      await untilHeldUp(tx);
      return [save] as const;
    }),
  );

  expect(await late[0]).toStrictEqual({ kind: "deleted" });
  expect(await record(userId)).toStrictEqual({ planned: [at(1, plan)], logged: [] });
});

onServer(
  "an attempt that waits while its log is saved and deleted does not bring it back",
  async () => {
    const { db } = database;
    const { userId, plan, log } = await runWithLog();
    const attempt = loggedRun(userId, { date: "2026-01-06" });
    const requests = await run(db, (driver) =>
      driver.transaction(async (tx) => {
        await tx.execute(sql`select id from logged_sessions where id = ${log.id} for update`);
        const late = saveAttempt(db, { ...attempt, plannedSessionId: plan.id }, log.id);
        await untilHeldUp(tx);
        const others = saveLoggedSession(db, attempt).then(() =>
          deleteLoggedSession(db, userId, attempt.id, 1),
        );
        // Long enough for both to be done, if nothing holds them up.
        await pause(100);
        return [late, others] as const;
      }),
    );

    const [, deleted] = await Promise.all(requests);
    expect(deleted).toStrictEqual({ kind: "deleted" });
    expect((await record(userId)).logged).toStrictEqual([at(2, unplanned(log))]);
  },
);

onServer("a first log and another attempt with one id both get an answer", async () => {
  const { db } = database;
  const { userId, plan, log } = await runWithLog();
  await deleteLoggedSession(db, userId, log.id, 1);
  const next = loggedRun(userId, { plannedSessionId: plan.id, minutes: 41 });
  const requests = await run(db, (driver) =>
    driver.transaction(async (tx) => {
      await tx.execute(sql`select id from planned_sessions where id = ${plan.id} for update`);
      // The attempt was sent before its first log was deleted, and the card kept its id.
      const attempt = saveAttempt(db, next, log.id);
      await untilHeldUp(tx);
      const first = saveLoggedSession(db, next);
      await untilHeldUp(tx, 2);
      return [attempt, first] as const;
    }),
  );

  const [attempt, first] = await Promise.all(requests);
  expect(attempt).toStrictEqual({ kind: "first-not-on-plan" });
  expect(first).toStrictEqual({ kind: "saved" });
  expect((await record(userId)).logged).toStrictEqual([at(1, next)]);
});

onServer("a deleted log stays deleted while its planned session is deleted too", async () => {
  const { db } = database;
  const { userId, plan, log } = await runWithLog();
  await deleteLoggedSession(db, userId, log.id, 1);
  const requests = await run(db, (driver) =>
    driver.transaction(async (tx) => {
      await tx.execute(sql`delete from planned_sessions where id = ${plan.id}`);
      const late = saveLoggedSession(db, log);
      await untilHeldUp(tx);
      return [late] as const;
    }),
  );

  expect(await requests[0]).toStrictEqual({ kind: "deleted" });
  expect(await record(userId)).toStrictEqual({ planned: [], logged: [] });
});

describe("finding a log by its id", () => {
  test("answers with it on any day, and says when it was deleted", async () => {
    const { userId, log } = await runWithLog();
    const far = loggedAs(log, { date: "2027-03-01" });
    await changeLoggedSession(database.db, far, 1);

    expect(await findLoggedSession(database.db, userId, log.id)).toStrictEqual({
      kind: "found",
      session: at(2, far),
    });
    await deleteLoggedSession(database.db, userId, log.id, 2);
    expect(await findLoggedSession(database.db, userId, log.id)).toStrictEqual({ kind: "deleted" });
  });

  test("says nothing about an unknown log or another user's", async () => {
    const [mine, theirs, gone] = [newUser(), await runWithLog(), await runWithLog()];
    await deleteLoggedSession(database.db, gone.userId, gone.log.id, 1);
    const unminted = loggedRun(mine, { id: "log-1" });

    for (const { id } of [loggedRun(mine), unminted, theirs.log, gone.log]) {
      expect(await findLoggedSession(database.db, mine, id)).toStrictEqual({ kind: "not-found" });
    }
  });
});

// PGlite runs one transaction at a time, so these only race on a server.
const rounds = Array.from({ length: 10 }, (_, round) => round + 1);

describe("requests that arrive at once", () => {
  test.each(rounds)("a save during the delete does not bring the log back, round %i", async () => {
    const { userId, log } = await runWithLog();

    const [save] = await Promise.all([
      saveLoggedSession(database.db, log),
      deleteLoggedSession(database.db, userId, log.id, 1),
      saveLoggedSession(database.db, log),
    ]);

    expect(["already-saved", "deleted"]).toContain(save.kind);
    expect((await record(userId)).logged).toStrictEqual([]);
  });

  test.each(rounds)("one of two changes of a log wins, round %i", async () => {
    const { userId, log } = await runWithLog();
    const changes = [45, 50].map((minutes) => loggedAs(log, { minutes }));

    const results = await Promise.all(
      changes.map((change) => changeLoggedSession(database.db, change, 1)),
    );

    const winner = changes[results.findIndex(({ kind }) => kind === "changed")];
    if (winner === undefined) throw new Error("no change was made");
    expect(results).toContainEqual({ kind: "overtaken", session: at(2, winner) });
    expect((await record(userId)).logged).toStrictEqual([at(2, winner)]);
  });

  test.each(rounds)("a log saved while its planned session is deleted, round %i", async () => {
    const userId = newUser();
    const plan = plannedRun(userId);
    await savePlannedSession(database.db, plan);
    const log = loggedRun(userId, { plannedSessionId: plan.id });

    const [save] = await Promise.all([
      saveLoggedSession(database.db, log),
      deletePlannedSession(database.db, userId, plan.id, 1),
    ]);

    // The log is saved and unplanned, or refused. It never names a session that is gone.
    const { planned, logged } = await record(userId);
    expect(planned).toStrictEqual([]);
    expect({ kind: save.kind, logged }).toStrictEqual(
      save.kind === "saved"
        ? { kind: "saved", logged: [at(2, unplanned(log))] }
        : { kind: "planned-session-not-usable", logged: [] },
    );
  });

  test.each(rounds)(
    "a rename and a move of the link end without a deadlock, round %i",
    async () => {
      const { userId, plan, log } = await runWithLog();
      const redo = loggedRun(userId, { date: "2026-01-06" });
      await saveLoggedSession(database.db, redo);

      const [renamed, moved] = await Promise.all([
        changePlannedSession(database.db, plannedAs(plan, { sessionType: "Recovery run" }), 1),
        movePlanLink(database.db, userId, plan.id, redo.id, log.id),
        changeLoggedSession(database.db, loggedAs(log, { minutes: 20 }), 1),
        changeLoggedSession(database.db, loggedAs(redo, { minutes: 25 }), 1),
      ]);

      expect(renamed.kind).toBe("changed");
      expect(moved.kind).toBe("linked");
    },
  );
});
