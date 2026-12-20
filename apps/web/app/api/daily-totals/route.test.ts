import { afterEach, expect, test, vi } from "vitest";
import { GET } from "./route";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test("without DATABASE_URL the endpoint answers 503 and the log names the variable", async () => {
  vi.stubEnv("DATABASE_URL", undefined);
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});

  const response = await GET(
    new Request("http://rally.test/api/daily-totals?from=2026-01-05&to=2026-01-11"),
  );

  expect(response.status).toBe(503);
  expect(await response.json()).toStrictEqual({ error: "database not configured" });
  expect(logged.mock.calls.flat().join(" ")).toContain("DATABASE_URL");
});
