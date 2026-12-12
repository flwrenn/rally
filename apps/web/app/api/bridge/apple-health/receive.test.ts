import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listHealthSamples } from "@rally/db";
import { openTestDatabase, type TestDatabase } from "@rally/db/testing";
import { isUserId, type UserId } from "@rally/engine";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { importBridgeReceipts } from "../../../../lib/bridge-import";
import type { CurrentUser } from "../../../../lib/current-user";
import type { BridgeConfig } from "./config";
import { receiveBridgePost } from "./receive";

const token = "invented-token-for-tests-0123456789abcdef";
const now = new Date("2026-01-02T03:04:05.000Z");
let config: BridgeConfig;
let database: TestDatabase;
let userId: UserId;

beforeAll(async () => {
  database = await openTestDatabase();
});

afterAll(async () => {
  await database.close();
});

async function signedIn(): Promise<CurrentUser> {
  return { kind: "signed-in", userId };
}

function noDatabase(): never {
  throw new Error("this post must not need a database");
}

beforeEach(async () => {
  config = { token, dir: await mkdtemp(join(tmpdir(), "rally-bridge-test-")) };
  const id = randomUUID();
  if (!isUserId(id)) throw new Error("invalid test user id");
  userId = id;
});

afterEach(async () => {
  await rm(config.dir, { recursive: true });
});

function receiveFileOnly(request: Request) {
  return receiveBridgePost(request, config, now, signedIn, noDatabase);
}

function post(body: string, authorization?: string): Request {
  return new Request("http://rally.test/api/bridge/apple-health", {
    method: "POST",
    headers: authorization ? { authorization } : {},
    body,
  });
}

// Invented values in the shape the automation sends.
const data = {
  run: "2026-01-02T04:04:00+01:00",
  stage: "data",
  type: "Protein",
  value: "12.5\n34",
  unit: "g\ng",
  start: "2026-01-01T19:30:00+01:00\n2026-01-01T12:10:00+01:00",
  end: "2026-01-01T19:30:00+01:00\n2026-01-01T12:10:00+01:00",
  duration: "0\n0",
  source: "Invented App\nInvented App",
  name: "12.5 g\n34 g",
};
const dataBody = JSON.stringify(data);
const liveBody = JSON.stringify({ ...data, limit: "50", readAt: "2026-01-02T04:04:03+01:00" });

async function storedReceipts(): Promise<Record<string, unknown>[]> {
  const files = await readdir(config.dir);
  return Promise.all(
    files.map(async (file) => JSON.parse(await readFile(join(config.dir, file), "utf8"))),
  );
}

test("a request without the token is refused and nothing is stored", async () => {
  for (const authorization of [undefined, "Bearer wrong", token, `Bearer ${token}x`]) {
    const response = await receiveFileOnly(post(dataBody, authorization));

    expect(response.status).toBe(401);
  }
  expect(await readdir(config.dir)).toEqual([]);
});

test("a data post is stored byte for byte and answered with its counts", async () => {
  const response = await receiveFileOnly(post(dataBody, `Bearer ${token}`));

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ stage: "data", samples: 2 });
  expect(await storedReceipts()).toEqual([
    {
      receivedAt: "2026-01-02T03:04:05.000Z",
      userAgent: null,
      verdict: "accepted",
      issues: [],
      body: dataBody,
    },
  ]);
});

test("the start post of a run is stored with no records", async () => {
  const body = JSON.stringify({ run: "2026-01-02T04:04:00+01:00", stage: "start" });

  const response = await receiveFileOnly(post(body, `Bearer ${token}`));

  expect(await response.json()).toEqual({ stage: "start", samples: 0 });
  expect(await storedReceipts()).toHaveLength(1);
});

test("two posts in the same millisecond are both kept", async () => {
  await receiveFileOnly(post(dataBody, `Bearer ${token}`));
  await receiveFileOnly(post(dataBody, `Bearer ${token}`));

  expect(await storedReceipts()).toHaveLength(2);
});

test("a body the schema rejects is answered 422 and still stored", async () => {
  const body = JSON.stringify({ run: "r", stage: "data", type: "Protein" });

  const response = await receiveFileOnly(post(body, `Bearer ${token}`));

  expect(response.status).toBe(422);
  const [receipt] = await storedReceipts();
  expect(receipt).toMatchObject({ verdict: "rejected", body });
  expect(receipt?.issues).toContainEqual(expect.stringContaining("source"));
});

test("a body that is not JSON is answered 422 and still stored", async () => {
  const response = await receiveFileOnly(post("not json", `Bearer ${token}`));

  expect(response.status).toBe(422);
  expect(await storedReceipts()).toMatchObject([{ verdict: "rejected", body: "not json" }]);
});

test.each([
  { format: "trial", metadata: {} },
  { format: "live", metadata: { limit: 50, readAt: now.toISOString() } },
])("an invalid $format snapshot cannot be stored as an accepted receipt", async ({ metadata }) => {
  const body = JSON.stringify({ ...data, ...metadata, type: " " });
  const response = await receiveFileOnly(post(body, `Bearer ${token}`));
  expect(response.status).toBe(422);
  expect(await storedReceipts()).toMatchObject([{ verdict: "rejected", body }]);
  expect(await importBridgeReceipts(database.db, userId, config.dir)).toEqual({
    applied: 0,
    skipped: 0,
  });
});

test("signed-out data cannot be saved or replayed", async () => {
  const response = await receiveBridgePost(
    post(liveBody, `Bearer ${token}`),
    config,
    now,
    async () => ({ kind: "signed-out" }),
    noDatabase,
  );
  expect(response.status).toBe(401);
  expect(await readdir(config.dir)).toEqual([]);
});

test("a live post writes its samples before answering and its receipt replays as a no-op", async () => {
  const response = await receiveBridgePost(
    post(liveBody, `Bearer ${token}`),
    config,
    now,
    signedIn,
    () => ({ ok: true, db: database.db }),
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ stage: "data", samples: 2 });
  const rows = await listHealthSamples(database.db, userId, "Protein");
  expect(rows.map((row) => row.value).sort()).toEqual(["12.5", "34"]);
  expect(await importBridgeReceipts(database.db, userId, config.dir)).toEqual({
    applied: 0,
    skipped: 1,
  });
  expect(await listHealthSamples(database.db, userId, "Protein")).toEqual(rows);
});

test("a storage failure returns no private details and leaves the receipt recoverable", async () => {
  const response = await receiveBridgePost(
    post(liveBody, `Bearer ${token}`),
    config,
    now,
    signedIn,
    () => {
      throw new Error(liveBody);
    },
  );
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "bridge storage unavailable" });
  expect(await storedReceipts()).toMatchObject([{ verdict: "accepted", body: liveBody }]);
  expect(await importBridgeReceipts(database.db, userId, config.dir)).toEqual({
    applied: 1,
    skipped: 0,
  });
  expect(await listHealthSamples(database.db, userId, "Protein")).toHaveLength(2);
});

test("missing database configuration cannot give a live data post a false success", async () => {
  const response = await receiveBridgePost(
    post(liveBody, `Bearer ${token}`),
    config,
    now,
    signedIn,
    () => ({ ok: false, problems: [liveBody] }),
  );
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "database not configured" });
  expect(await storedReceipts()).toMatchObject([{ verdict: "accepted", body: liveBody }]);
});
