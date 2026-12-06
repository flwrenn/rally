import { expect, test } from "vitest";
import { currentUser } from "./current-user";

function get(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`http://rally.test${path}`, { headers });
}

// Stored sessions carry this id, so a change to it would orphan them.
test("a request is from the one user, signed in", async () => {
  const user = await currentUser(get("/api/sessions"));

  expect(user).toStrictEqual({ kind: "signed-in", userId: "first-user" });
});

test("every request is from the same user", async () => {
  const first = await currentUser(get("/api/sessions"));
  const second = await currentUser(get("/api/health", { cookie: "session=invented" }));

  expect(second).toStrictEqual(first);
});
