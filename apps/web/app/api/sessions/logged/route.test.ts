import { afterEach, expect, test, vi } from "vitest";
import { DELETE, GET, PATCH, POST, PUT } from "./route";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const urls = [undefined, "mysql://demo:invented-password@db.rally.test/rally"];

test.each([
  ...urls.map((url) => ({ method: "GET", handler: GET, url })),
  ...urls.map((url) => ({ method: "POST", handler: POST, url })),
  ...urls.map((url) => ({ method: "PATCH", handler: PATCH, url })),
  ...urls.map((url) => ({ method: "PUT", handler: PUT, url })),
  ...urls.map((url) => ({ method: "DELETE", handler: DELETE, url })),
])(
  "$method on a logged session requires a configured database, not $url",
  async ({ method, handler, url }) => {
    vi.stubEnv("DATABASE_URL", url);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await handler(
      new Request("http://rally.test/api/sessions/logged", { method }),
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toStrictEqual({ error: "database not configured" });
    const printed = logged.mock.calls.flat().join(" ");
    expect(printed).toContain(`${method} /api/sessions/logged`);
    expect(printed).toContain("DATABASE_URL");
    expect(printed).not.toContain("invented-password");
  },
);
