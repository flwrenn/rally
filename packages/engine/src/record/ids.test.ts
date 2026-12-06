import { expect, test } from "vitest";
import {
  isLoggedSessionId,
  isPlannedSessionId,
  isUserId,
  type LoggedSessionId,
  type UserId,
} from "./ids.ts";

const guards = [isUserId, isPlannedSessionId, isLoggedSessionId];

test("an identifier is any non-empty text without whitespace, whatever made it", () => {
  const ids = [
    "1",
    "4f9c2b1e-8d3a-4c5b-9e7f-0a1b2c3d4e5f",
    "usr_2Nf8kqZ",
    "auth0|5f7c8ec7",
    "\ud83e\uddd7",
  ];
  for (const guard of guards) {
    for (const id of ids) expect(guard(id)).toBe(true);
  }
});

test("an empty identifier, or one with whitespace or control characters, is rejected", () => {
  for (const guard of guards) {
    // A lone surrogate is half a character and has no UTF-8 form to store.
    for (const id of ["", " ", "a b", " a", "a\n", "a\u0000b", "a\ud800"]) {
      expect(guard(id)).toBe(false);
    }
  }
});

test("a value that is not text is not an identifier", () => {
  for (const guard of guards) {
    for (const id of [undefined, null, 42, ["a"]]) expect(guard(id)).toBe(false);
  }
});

test("one kind of identifier cannot stand in for another", () => {
  const text = "4f9c2b1e";
  if (!isPlannedSessionId(text)) throw new Error("fixture is not an identifier");
  const takesLogged = (id: LoggedSessionId) => id;
  const takesUser = (id: UserId) => id;
  // @ts-expect-error a planned session's identifier is not a logged session's
  takesLogged(text);
  // @ts-expect-error a planned session's identifier is not a user's
  takesUser(text);
  // @ts-expect-error unchecked text is not an identifier
  takesUser("4f9c2b1e");
});
