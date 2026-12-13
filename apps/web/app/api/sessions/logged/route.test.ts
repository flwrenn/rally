import { afterEach, expect, test, vi } from "vitest";
import { POST } from "./route";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test.each([undefined, "mysql://demo:invented-password@db.rally.test/rally"])(
  "logging a session requires a configured database",
  async (url) => {
    vi.stubEnv("DATABASE_URL", url);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await POST(
      new Request("http://rally.test/api/sessions/logged", { method: "POST" }),
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toStrictEqual({ error: "database not configured" });
    const printed = logged.mock.calls.flat().join(" ");
    expect(printed).toContain("DATABASE_URL");
    expect(printed).not.toContain("invented-password");
  },
);
