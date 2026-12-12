import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listHealthSamples } from "@rally/db";
import { openTestDatabase, type TestDatabase } from "@rally/db/testing";
import { isUserId, type UserId } from "@rally/engine";
import type { BridgeReceipt } from "@rally/ingest";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { importBridgeReceipts } from "./bridge-import";

let database: TestDatabase;
let userId: UserId;
let dir: string;

beforeAll(async () => {
  database = await openTestDatabase();
});

afterAll(async () => {
  await database.close();
});

beforeEach(async () => {
  const id = randomUUID();
  if (!isUserId(id)) throw new Error("invalid test user id");
  userId = id;
  dir = await mkdtemp(join(tmpdir(), "rally-bridge-import-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const trial1 = [
  "Dietary Calories",
  "Carbohydrates",
  "Protein",
  "Total Fat",
  "Saturated Fat",
  "Fiber",
  "Sugar",
  "Sodium",
  "Flights Climbed",
  "Walking + Running Distance",
  "Active Calories",
  "Resting Calories",
  "Steps",
].join("\n");
const trial2 = `${trial1}\nHeart Rate`;
const run = "2026-03-04T09:00:00+01:00";

function data(value: string, count = 1) {
  const column = (text: string) => Array(count).fill(text).join("\n");
  const time = column("2026-03-04T07:00:00Z");
  return {
    run,
    stage: "data",
    type: "Protein",
    value: column(value),
    unit: column("g"),
    source: column("Example"),
    start: time,
    end: time,
    duration: column("0"),
    name: column("Protein"),
  };
}

async function receipt(
  file: string,
  second: number,
  body: object,
  verdict: BridgeReceipt["verdict"] = "accepted",
) {
  const record: BridgeReceipt = {
    receivedAt: new Date(Date.parse(run) + second * 1000).toISOString(),
    body: JSON.stringify(body),
    verdict,
    issues: [],
    userAgent: null,
  };
  await writeFile(join(dir, file), JSON.stringify(record));
}

test.each([
  { name: "first trial", starts: [trial1], expected: 50 },
  { name: "second trial", starts: [trial2], expected: 51 },
  { name: "missing start", starts: [], expected: 51 },
  { name: "ambiguous start", starts: [trial2, trial1], expected: 51 },
])(
  "a 50-sample read replaces the type only when the limit is known to be higher ($name)",
  async ({ starts, expected }) => {
    const older = "2026-03-03T07:00:00Z";
    await receipt("z.json", 0, { ...data("2"), run: "earlier", start: older, end: older });
    for (const [i, types] of starts.entries()) {
      await receipt(`start-${i}.json`, i + 1, { run, stage: "start", types });
    }
    await receipt("a.json", 3, data("3", 50));
    expect(await importBridgeReceipts(database.db, userId, dir)).toEqual({
      applied: 2,
      skipped: 0,
    });
    expect(await listHealthSamples(database.db, userId, "Protein")).toHaveLength(expected);
  },
);

test("receipt ties break by filename in byte order and replay leaves the last value intact", async () => {
  await receipt("a.json", 3, data("4"));
  await receipt("Z.json", 3, data("3"));
  await receipt("start.json", 2, { stage: "start", run, types: trial2 });
  await receipt("end.json", 4, { stage: "end", run });
  await receipt("bad.json", 5, { invalid: true }, "rejected");
  await writeFile(join(dir, "partial.json.tmp"), "{");
  expect(await importBridgeReceipts(database.db, userId, dir)).toEqual({ applied: 2, skipped: 0 });
  expect(await importBridgeReceipts(database.db, userId, dir)).toEqual({ applied: 0, skipped: 2 });
  expect(await listHealthSamples(database.db, userId, "Protein")).toMatchObject([{ value: "4" }]);
});

test("a delayed earlier read still contributes samples before the newer limited read", async () => {
  const older = "2026-03-03T07:00:00Z";
  await receipt("early-arrival.json", 1, { ...data("5"), readAt: run, limit: 1 });
  await receipt("late-arrival.json", 2, {
    ...data("2"),
    start: older,
    end: older,
    readAt: "2026-03-04T09:59:59+02:00",
    limit: 1,
  });
  expect(await importBridgeReceipts(database.db, userId, dir)).toEqual({ applied: 2, skipped: 0 });
  expect(await listHealthSamples(database.db, userId, "Protein")).toMatchObject([
    { value: "5" },
    { value: "2" },
  ]);
});

test("an invalid trial snapshot cannot block a later valid receipt", async () => {
  await receipt("invalid.json", 1, { ...data("1"), type: " " });
  await receipt("valid.json", 2, data("2"));
  expect(await importBridgeReceipts(database.db, userId, dir)).toEqual({ applied: 1, skipped: 1 });
  expect(await listHealthSamples(database.db, userId, "Protein")).toMatchObject([{ value: "2" }]);
});

test("corrupt accepted data fails without exposing its contents", async () => {
  await receipt("body.json", 1, { run, stage: "data", value: "private value" });
  await expect(importBridgeReceipts(database.db, userId, dir)).rejects.toThrow(
    /^could not import bridge receipts$/,
  );
  expect(await listHealthSamples(database.db, userId, "Protein")).toEqual([]);
});
