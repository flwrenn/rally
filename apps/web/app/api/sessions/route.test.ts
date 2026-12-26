import { afterEach, expect, test, vi } from "vitest";
import { DELETE, GET, POST, PUT } from "./route";

test.each([
  { method: "POST", handler: POST },
  { method: "PUT", handler: PUT },
  { method: "DELETE", handler: DELETE },
])("$method needs a configured database", async ({ method, handler }) => {
  vi.stubEnv("DATABASE_URL", undefined);
  const response = await handler(new Request("http://rally.test/api/sessions", { method }));
  expect(response.status).toBe(503);
  expect(await response.json()).toStrictEqual({ error: "database not configured" });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function getWeek(): Request {
  return new Request("http://rally.test/api/sessions?from=2026-01-05&to=2026-01-11");
}

test("without DATABASE_URL the endpoint answers 503 and the log names the variable", async () => {
  vi.stubEnv("DATABASE_URL", undefined);
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});

  const response = await GET(getWeek());

  expect(response.status).toBe(503);
  expect(await response.json()).toStrictEqual({ error: "database not configured" });
  expect(logged.mock.calls.flat().join(" ")).toContain("DATABASE_URL");
});

test("a DATABASE_URL that is not a PostgreSQL URL answers 503 and its value is not logged", async () => {
  vi.stubEnv("DATABASE_URL", "mysql://rally:invented-password@db.rally.test/rally");
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});

  const response = await GET(getWeek());

  expect(response.status).toBe(503);
  expect(await response.json()).toStrictEqual({ error: "database not configured" });
  const printed = logged.mock.calls.flat().join(" ");
  expect(printed).toContain("DATABASE_URL");
  expect(printed).not.toContain("invented-password");
  expect(printed).not.toContain("db.rally.test");
});
