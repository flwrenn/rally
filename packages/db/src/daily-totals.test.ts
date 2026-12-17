import {
  type DailyTotal,
  type HealthSample,
  isCalendarDate,
  isUserId,
  toHealthSnapshot,
  type UserId,
} from "@rally/engine";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  applyHealthSnapshot,
  DatabaseError,
  listDailyTotals,
  listHealthSamples,
  rebuildDailyTotals,
} from "./index.ts";
import { openTestDatabase, type TestDatabase } from "./testing.ts";

let database: TestDatabase;
beforeAll(async () => {
  database = await openTestDatabase();
});
afterAll(async () => {
  await database.close();
});

let nextUser = 0;
function user(): UserId {
  const id = `counter-${++nextUser}`;
  if (!isUserId(id)) throw new Error("invalid test user");
  return id;
}

function day(text: string) {
  if (!isCalendarDate(text)) throw new Error("invalid test day");
  return text;
}

const PHONE = "Example phone";

function sample(
  source: string,
  start: string,
  value: string,
  unit = "kcal",
  end = start,
): HealthSample {
  return { start, end, source, value, unit, duration: "0", name: value };
}

// Every read comes after the last one and after every sample, so each is applied.
let clock = Date.parse("2026-03-20T00:00:00Z");

/** A read that returned fewer samples than its limit replaces the whole type. */
async function apply(
  id: UserId,
  type: string,
  samples: HealthSample[],
  limit = samples.length + 1,
) {
  clock += 1000;
  const readAt = new Date(clock).toISOString();
  const parsed = toHealthSnapshot({
    type,
    readAt,
    receivedAt: readAt,
    file: `${clock}.json`,
    limit,
    samples,
  });
  if (!parsed.ok) throw new Error("invalid test snapshot");
  return applyHealthSnapshot(database.db, id, parsed.value);
}

function totals(id: UserId) {
  return listDailyTotals(database.db, id, { from: day("2026-03-01"), to: day("2026-03-31") });
}

function total(
  type: string,
  date: string,
  source: string,
  value: string,
  samples: number,
  unit = "kcal",
): DailyTotal {
  return { type, day: day(date), source, value, unit, samples };
}

test("active energy sums Suunto alone, and the phone on a day without Suunto", async () => {
  const id = user();
  const type = "Active Calories";
  await apply(id, type, [
    sample("Suunto", "2026-03-10T09:00:00+01:00", "100.5"),
    sample("Suunto", "2026-03-10T18:00:00+01:00", "50"),
    sample("Yazio", "2026-03-10T12:00:00+01:00", "300"),
    sample(PHONE, "2026-03-10T09:00:00+01:00", "80"),
    sample(PHONE, "2026-03-10T12:00:00+01:00", "90"),
    sample(PHONE, "2026-03-10T18:00:00+01:00", "70"),
    sample(PHONE, "2026-03-11T09:00:00+01:00", "40"),
    sample(PHONE, "2026-03-11T10:00:00+01:00", "60"),
    sample("Yazio", "2026-03-11T12:00:00+01:00", "500"),
    sample("Yazio", "2026-03-11T13:00:00+01:00", "500"),
    sample("Yazio", "2026-03-11T14:00:00+01:00", "500"),
  ]);
  expect(await totals(id)).toEqual([
    total(type, "2026-03-10", "Suunto", "150.5", 2),
    total(type, "2026-03-11", PHONE, "100", 2),
  ]);
});

test("steps without Suunto come from the source with more samples that day", async () => {
  const id = user();
  await apply(id, "Steps", [
    sample(PHONE, "2026-03-10T09:00:00+01:00", "1000", "count"),
    sample(PHONE, "2026-03-10T12:00:00+01:00", "2000", "count"),
    sample(PHONE, "2026-03-10T18:00:00+01:00", "500", "count"),
    sample("Example ring", "2026-03-10T10:00:00+01:00", "4000", "count"),
    sample("Example ring", "2026-03-10T17:00:00+01:00", "4000", "count"),
  ]);
  expect(await totals(id)).toEqual([total("Steps", "2026-03-10", PHONE, "3500", 3, "count")]);
});

const type = "Dietary Calories";
const lunch = sample("Yazio", "2026-03-10T12:00:00+01:00", "500");
const dinner = sample("Yazio", "2026-03-10T20:00:00+01:00", "250");
const nextLunch = sample("Yazio", "2026-03-11T12:00:00+01:00", "400");

test("a late entry, an edit and a removal each recompute the day they touch", async () => {
  const id = user();
  await apply(id, type, [lunch]);
  expect(await totals(id)).toEqual([total(type, "2026-03-10", "Yazio", "500", 1)]);

  // Logged the next day, stamped on the day it was eaten.
  await apply(id, type, [nextLunch, dinner, lunch]);
  expect(await totals(id)).toEqual([
    total(type, "2026-03-10", "Yazio", "750", 2),
    total(type, "2026-03-11", "Yazio", "400", 1),
  ]);

  await apply(id, type, [nextLunch, { ...dinner, value: "300" }, lunch]);
  expect(await totals(id)).toEqual([
    total(type, "2026-03-10", "Yazio", "800", 2),
    total(type, "2026-03-11", "Yazio", "400", 1),
  ]);

  await apply(id, type, [nextLunch, lunch]);
  expect(await totals(id)).toEqual([
    total(type, "2026-03-10", "Yazio", "500", 1),
    total(type, "2026-03-11", "Yazio", "400", 1),
  ]);

  // The read holds nothing of that day, so only the removal names it.
  await apply(id, type, [nextLunch]);
  expect(await totals(id)).toEqual([total(type, "2026-03-11", "Yazio", "400", 1)]);

  const phone = sample(PHONE, "2026-03-10T12:00:00+01:00", "500");
  await apply(id, type, [nextLunch, phone]);
  expect(await totals(id)).toEqual([total(type, "2026-03-11", "Yazio", "400", 1)]);
});

test("a read that reaches its limit leaves the days before its oldest start alone", async () => {
  const id = user();
  await apply(id, type, [nextLunch, lunch]);
  const later = sample("Yazio", "2026-03-12T12:00:00+01:00", "600");
  expect(await apply(id, type, [later, nextLunch], 2)).toBe("applied");
  expect(await totals(id)).toEqual([
    total(type, "2026-03-10", "Yazio", "500", 1),
    total(type, "2026-03-11", "Yazio", "400", 1),
    total(type, "2026-03-12", "Yazio", "600", 1),
  ]);
});

test("a day is the date the phone wrote, whatever the offset, and a span counts on its start", async () => {
  const id = user();
  const samples = [
    // 2026-03-09 in UTC.
    sample("Yazio", "2026-03-10T00:30:00+01:00", "1"),
    sample("Yazio", "2026-03-10T00:00:00+14:00", "2"),
    // 2026-03-11 in UTC.
    sample("Yazio", "2026-03-10T23:59:00-12:00", "4"),
    sample("Yazio", "2026-03-10T23:30:00+01:00", "8", "kcal", "2026-03-11T01:30:00+01:00"),
  ];
  await apply(id, type, samples);
  expect(await totals(id)).toEqual([total(type, "2026-03-10", "Yazio", "15", 4)]);
  // Only 2026-03-10 is recomputed this time, and it still finds every sample.
  await apply(id, type, [...samples, sample("Yazio", "2026-03-10T12:00:00+01:00", "16")]);
  expect(await totals(id)).toEqual([total(type, "2026-03-10", "Yazio", "31", 5)]);
});

test("heart rate has no daily totals", async () => {
  const id = user();
  await apply(id, "Heart Rate", [
    sample("Suunto", "2026-03-10T09:00:00+01:00", "60", "count/min"),
    sample("Suunto", "2026-03-10T09:10:00+01:00", "62", "count/min"),
  ]);
  expect(await listHealthSamples(database.db, id, "Heart Rate")).toHaveLength(2);
  expect(await totals(id)).toEqual([]);
});

test("a skipped read changes no totals", async () => {
  const id = user();
  const older = clock + 1000;
  clock += 2000;
  await apply(id, type, [lunch]);
  const parsed = toHealthSnapshot({
    type,
    readAt: new Date(older).toISOString(),
    receivedAt: new Date(older).toISOString(),
    file: "older.json",
    limit: 5,
    samples: [dinner, nextLunch],
  });
  if (!parsed.ok) throw new Error("invalid test snapshot");
  expect(await applyHealthSnapshot(database.db, id, parsed.value)).toBe("skipped");
  expect(await totals(id)).toEqual([total(type, "2026-03-10", "Yazio", "500", 1)]);
});

test("a rebuild restores the totals from the stored samples and converges", async () => {
  const id = user();
  const other = user();
  await apply(id, type, [nextLunch, dinner, lunch]);
  await apply(id, "Active Calories", [
    sample(PHONE, "2026-03-10T09:00:00+01:00", "40"),
    sample("Suunto", "2026-03-11T09:00:00+01:00", "300"),
  ]);
  await apply(id, "Heart Rate", [sample("Suunto", "2026-03-10T09:00:00+01:00", "60", "count/min")]);
  await apply(other, type, [lunch]);
  const before = [
    total("Active Calories", "2026-03-10", PHONE, "40", 1),
    total(type, "2026-03-10", "Yazio", "750", 2),
    total("Active Calories", "2026-03-11", "Suunto", "300", 1),
    total(type, "2026-03-11", "Yazio", "400", 1),
  ];
  expect(await totals(id)).toEqual(before);

  await database.execute(`delete from daily_totals where user_id = '${id}'`);
  // A total no sample supports, as a write outside this package could leave.
  await database.execute(
    `insert into daily_totals values ('${id}', 'Steps', '2026-03-15', '${PHONE}', 5, 'count', 1)`,
  );
  // A type the rule no longer totals, as after a change to the rule.
  await database.execute(
    `insert into daily_totals values ('${id}', 'Resting Calories', '2026-03-15', '${PHONE}', 5, 'kcal', 1)`,
  );
  expect(await rebuildDailyTotals(database.db, id)).toBe(4);
  expect(await totals(id)).toEqual(before);
  expect(await rebuildDailyTotals(database.db, id)).toBe(4);
  expect(await totals(id)).toEqual(before);
  expect(await totals(other)).toEqual([total(type, "2026-03-10", "Yazio", "500", 1)]);
});

test("a failed write rolls back the samples and the totals together", async () => {
  for (const [table, refused] of [
    ["health_samples", "value <> '9'"],
    ["daily_totals", "value <> 509"],
  ]) {
    const id = user();
    await apply(id, type, [lunch]);
    await database.execute(
      `alter table ${table} add constraint refuse_edit check (${refused}) not valid`,
    );
    try {
      const rejected = apply(id, type, [sample("Yazio", "2026-03-10T21:00:00+01:00", "9"), lunch]);
      await expect(rejected).rejects.toBeInstanceOf(DatabaseError);
      expect(await listHealthSamples(database.db, id, type)).toEqual([lunch]);
      expect(await totals(id)).toEqual([total(type, "2026-03-10", "Yazio", "500", 1)]);
    } finally {
      await database.execute(`alter table ${table} drop constraint refuse_edit`);
    }
  }
});

test("a stored total the record cannot hold is refused without its values", async () => {
  const id = user();
  await database.execute(
    `insert into daily_totals values ('${id}', 'Protein', '2026-03-10', 'Yazio', 12.50, 'g', 1)`,
  );
  const refused = await totals(id).catch((error: unknown) => error);
  expect(refused).toBeInstanceOf(DatabaseError);
  expect(String(refused)).not.toContain("12.5");
});

test("a read recomputes a day whatever offset the phone wrote", async () => {
  const id = user();
  // Date.parse accepts offsets beyond any real zone's -12:00 to +14:00.
  await apply(id, type, [sample("Yazio", "2026-03-10T00:30:00+23:00", "7")]);
  expect(await totals(id)).toEqual([total(type, "2026-03-10", "Yazio", "7", 1)]);
});

test("a value too long for a stored total leaves the read applied and that day without a total", async () => {
  const id = user();
  // PostgreSQL's numeric holds at most 16383 digits after the point.
  const long = `1.${"1".repeat(16_384)}`;
  const nextDay = sample("Yazio", "2026-03-11T12:00:00+01:00", "400");
  expect(await apply(id, type, [nextDay, sample("Yazio", "2026-03-10T12:00:00+01:00", long)])).toBe(
    "applied",
  );
  expect(await totals(id)).toEqual([total(type, "2026-03-11", "Yazio", "400", 1)]);
});

test("a rebuild stores more totals of one type than one statement can bind", async () => {
  const id = user();
  // 9363 days of 7 parameters each pass PostgreSQL's 65535 per statement.
  await database.execute(`insert into health_samples
      (user_id, type, started_at, start, "end", source, value, unit, duration, name)
    select '${id}', 'Steps', d, to_char(d, 'YYYY-MM-DD') || 'T12:00:00+00:00',
      to_char(d, 'YYYY-MM-DD') || 'T12:00:00+00:00', 'Suunto', '1', 'count', '0', '1'
    from generate_series(timestamptz '2000-01-01 12:00+00', timestamptz '2000-01-01 12:00+00' + interval '9362 days', interval '1 day') as d`);
  expect(await rebuildDailyTotals(database.db, id)).toBe(9363);
  const stored = await listDailyTotals(database.db, id, {
    from: day("2000-01-01"),
    to: day("2025-08-21"),
  });
  expect(stored).toHaveLength(9363);
});
