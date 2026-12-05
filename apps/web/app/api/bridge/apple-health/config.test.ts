import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parseBridgeConfig } from "./config";

const token = "invented-token-for-tests-0123456789abcdef";
const outside = join(tmpdir(), "rally-bridge-config-test");

test("a long token and an absolute folder outside git are accepted", () => {
  expect(parseBridgeConfig({ RALLY_BRIDGE_TOKEN: token, RALLY_BRIDGE_DIR: outside })).toEqual({
    ok: true,
    config: { token, dir: outside },
  });
});

test("missing variables are named", () => {
  const result = parseBridgeConfig({});

  expect(result).toMatchObject({ ok: false });
  expect(result.ok ? [] : result.problems).toEqual([
    expect.stringContaining("RALLY_BRIDGE_TOKEN"),
    expect.stringContaining("RALLY_BRIDGE_DIR"),
  ]);
});

test("a short token is refused without echoing it", () => {
  const result = parseBridgeConfig({ RALLY_BRIDGE_TOKEN: "short", RALLY_BRIDGE_DIR: outside });

  expect(result.ok ? [] : result.problems).toEqual([
    "RALLY_BRIDGE_TOKEN: must be at least 32 characters",
  ]);
});

test("a relative folder is refused", () => {
  const result = parseBridgeConfig({ RALLY_BRIDGE_TOKEN: token, RALLY_BRIDGE_DIR: "payloads" });

  expect(result.ok ? [] : result.problems).toContain("RALLY_BRIDGE_DIR: must be an absolute path");
});

test("a folder inside a git checkout is refused, even one that does not exist yet", () => {
  // The tests run inside this repository's checkout.
  const inside = join(process.cwd(), "not-created", "payloads");

  const result = parseBridgeConfig({ RALLY_BRIDGE_TOKEN: token, RALLY_BRIDGE_DIR: inside });

  expect(result.ok ? [] : result.problems).toEqual([
    "RALLY_BRIDGE_DIR: must be outside every git checkout",
  ]);
});
