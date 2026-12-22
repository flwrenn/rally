import {
  type HealthSample,
  type HealthSnapshot,
  isUserId,
  toHealthSnapshot,
  type UserId,
} from "@rally/engine";
import { afterAll, beforeAll, expect, test } from "vitest";
import { applyHealthSnapshot, DatabaseError, listHealthSamples } from "./index.ts";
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
  const id = `reader-${++nextUser}`;
  if (!isUserId(id)) throw new Error("invalid test user");
  return id;
}

const start = "2026-03-10T01:00:00+01:00";
const first: HealthSample = {
  value: "8",
  start,
  end: start,
  unit: "g",
  duration: "0",
  source: "Invented diary",
  name: "Protein",
};
const second = { ...first, start: "2026-03-10T00:01:00Z", end: "2026-03-10T00:01:00Z" };
const edited = { ...second, value: "9" };
const third = { ...first, start: "2026-03-10T00:02:00Z", end: "2026-03-10T00:02:00Z" };

function read(sequence: number, samples: HealthSample[], overrides: Partial<HealthSnapshot> = {}) {
  const parsed = toHealthSnapshot({
    type: "Protein",
    readAt: `2026-03-10T01:00:0${sequence}Z`,
    receivedAt: `2026-03-10T01:00:0${sequence}.012Z`,
    file: `${sequence}.json`,
    limit: 2,
    samples,
    ...overrides,
  });
  if (!parsed.ok) throw new Error("invalid test snapshot");
  return parsed.value;
}

function apply(id: UserId, snapshot: HealthSnapshot) {
  return applyHealthSnapshot(database.db, id, snapshot);
}

function list(id: UserId, type = "Protein") {
  return listHealthSamples(database.db, id, type);
}

test("an edit replaces a diary entry, and sliding or repeating the read adds no copies", async () => {
  const id = user();
  await apply(id, read(1, [first, second]));
  await apply(id, read(2, [edited, first]));
  expect(await list(id)).toEqual([edited, first]);
  const next = read(3, [third, edited]);
  expect(await apply(id, next)).toBe("applied");
  expect(await apply(id, next)).toBe("skipped");
  await apply(id, read(4, [third, edited]));
  expect(await list(id)).toEqual([third, edited, first]);
});

test("an edit at the oldest start keeps both values until a wider read covers the tie", async () => {
  const id = user();
  await apply(id, read(1, [third, second]));
  await apply(id, read(2, [third, edited]));
  expect(await list(id)).toEqual([third, second, edited]);
  await apply(id, read(3, [third, edited, first], { limit: 3 }));
  expect(await list(id)).toEqual([third, edited, first]);
});

test("an unknown limit preserves older rows and matches tied samples by instant", async () => {
  const id = user();
  const same = { ...second, start: "2026-03-10T02:01:00+02:00", end: "2026-03-10T02:01:00+02:00" };
  await apply(id, read(1, [second, first]));
  await apply(id, read(2, [same, same], { limit: undefined }));
  await apply(id, read(3, [same], { limit: undefined }));
  expect(await apply(id, read(5, [], { limit: undefined }))).toBe("skipped");
  expect(await apply(id, read(4, [same, same]))).toBe("applied");
  expect(await list(id)).toEqual([second, same, first]);
});

test("a short read replaces the full window including deletions, but keeps older rows", async () => {
  const id = user();
  const old = { ...first, start: "2016-03-12T01:00:01Z", end: "2016-03-12T01:00:01Z" };
  const edge = { ...first, start: "2016-03-12T01:00:02Z", end: "2016-03-12T01:00:02Z" };
  await apply(id, read(1, [second, first, old, edge], { limit: 4 }));
  await apply(id, read(2, [edited]));
  expect(await list(id)).toEqual([edited, old]);
  await apply(id, read(3, []));
  expect(await list(id)).toEqual([old]);
});

test("clock skew cannot duplicate an out-of-window sample on the next short read", async () => {
  const id = user();
  const future = { ...first, start: "2026-03-10T01:00:10Z", end: "2026-03-10T01:00:10Z" };
  await apply(id, read(1, [future]));
  await apply(id, read(2, [future]));
  await apply(id, read(3, [first]));
  expect(await list(id)).toEqual([future, first]);
});

test("a nutrition-only read leaves equal-time resting energy samples and another user alone", async () => {
  const id = user();
  const other = user();
  const type = "Resting Calories";
  const energy = { ...first, unit: "kcal", source: "Example phone", name: type };
  const rest = [energy, { ...energy, value: "3" }];
  await apply(id, read(1, rest, { type }));
  await apply(other, read(1, [first]));
  await apply(id, read(1, [second]));
  await apply(id, read(2, [edited]));
  expect(await list(id, type)).toEqual(rest);
  expect(await list(other)).toEqual([first]);
  expect(await list(id)).toEqual([edited]);
});

test("the read instant wins over arrival, then receipt time and bytewise filename break ties", async () => {
  const id = user();
  const newer = read(2, [second], { file: "Z.json" });
  await apply(id, newer);
  const late = read(3, [first], { readAt: "2026-03-10T02:00:01+01:00" });
  expect(await apply(id, late)).toBe("skipped");
  const early = read(1, [first], { readAt: newer.readAt });
  expect(await apply(id, early)).toBe("skipped");
  const tie = read(2, [edited], { readAt: "2026-03-10T02:00:02+01:00", file: "a.json" });
  expect(await apply(id, tie)).toBe("applied");
  expect(await apply(id, newer)).toBe("skipped");
  expect(await list(id)).toEqual([edited]);
});

test("a read of a long history is stored whole", async () => {
  const id = user();
  // Ten columns a sample, so 7000 samples need more than the 65535 parameters
  // that one PostgreSQL statement can bind.
  const oldest = Date.parse("2016-03-20T12:00:00Z");
  const samples = Array.from({ length: 7000 }, (_, i): HealthSample => {
    const time = new Date(oldest + (6999 - i) * 12 * 3_600_000).toISOString();
    return { ...first, value: String(i), start: time, end: time };
  });
  expect(await apply(id, read(1, samples, { limit: 20_000 }))).toBe("applied");
  expect(await list(id)).toEqual(samples);
});

test("concurrent first writes leave only the newer snapshot", async () => {
  const id = user();
  await Promise.all([apply(id, read(2, [edited])), apply(id, read(1, [second]))]);
  expect(await list(id)).toEqual([edited]);
});

test("a failed insert rolls back both the replacement and the read order", async () => {
  const id = user();
  const change = read(2, [edited]);
  await apply(id, read(1, [second]));
  await database.execute(
    "alter table health_samples add constraint refuse_edit check (value <> '9') not valid",
  );
  try {
    await expect(apply(id, change)).rejects.toBeInstanceOf(DatabaseError);
    expect(await list(id)).toEqual([second]);
  } finally {
    await database.execute("alter table health_samples drop constraint refuse_edit");
  }
  expect(await apply(id, change)).toBe("applied");
  expect(await list(id)).toEqual([edited]);
});
