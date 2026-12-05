import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { BridgeConfig } from "./config";
import { receiveBridgePost } from "./receive";

const token = "invented-token-for-tests-0123456789abcdef";
const now = new Date("2026-01-02T03:04:05.000Z");
let config: BridgeConfig;

beforeEach(async () => {
  config = { token, dir: await mkdtemp(join(tmpdir(), "rally-bridge-test-")) };
});

afterEach(async () => {
  await rm(config.dir, { recursive: true });
});

function post(body: string, authorization?: string): Request {
  return new Request("http://rally.test/api/bridge/apple-health", {
    method: "POST",
    headers: authorization ? { authorization } : {},
    body,
  });
}

// Invented values in the shape the automation sends.
const dataBody = JSON.stringify({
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
});

async function storedReceipts(): Promise<Record<string, unknown>[]> {
  const files = await readdir(config.dir);
  return Promise.all(
    files.map(async (file) => JSON.parse(await readFile(join(config.dir, file), "utf8"))),
  );
}

test("a request without the token is refused and nothing is stored", async () => {
  for (const authorization of [undefined, "Bearer wrong", token, `Bearer ${token}x`]) {
    const response = await receiveBridgePost(post(dataBody, authorization), config, now);

    expect(response.status).toBe(401);
  }
  expect(await readdir(config.dir)).toEqual([]);
});

test("a data post is stored byte for byte and answered with its counts", async () => {
  const response = await receiveBridgePost(post(dataBody, `Bearer ${token}`), config, now);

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

  const response = await receiveBridgePost(post(body, `Bearer ${token}`), config, now);

  expect(await response.json()).toEqual({ stage: "start", samples: 0 });
  expect(await storedReceipts()).toHaveLength(1);
});

test("two posts in the same millisecond are both kept", async () => {
  await receiveBridgePost(post(dataBody, `Bearer ${token}`), config, now);
  await receiveBridgePost(post(dataBody, `Bearer ${token}`), config, now);

  expect(await storedReceipts()).toHaveLength(2);
});

test("a body the schema rejects is answered 422 and still stored", async () => {
  const body = JSON.stringify({ run: "r", stage: "data", type: "Protein" });

  const response = await receiveBridgePost(post(body, `Bearer ${token}`), config, now);

  expect(response.status).toBe(422);
  const [receipt] = await storedReceipts();
  expect(receipt).toMatchObject({ verdict: "rejected", body });
  expect(receipt?.issues).toContainEqual(expect.stringContaining("source"));
});

test("a body that is not JSON is answered 422 and still stored", async () => {
  const response = await receiveBridgePost(post("not json", `Bearer ${token}`), config, now);

  expect(response.status).toBe(422);
  expect(await storedReceipts()).toMatchObject([{ verdict: "rejected", body: "not json" }]);
});
