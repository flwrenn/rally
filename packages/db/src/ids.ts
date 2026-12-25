import { randomUUID } from "node:crypto";
import {
  isLoggedSessionId,
  isPlannedSessionId,
  type LoggedSessionId,
  type PlannedSessionId,
} from "@rally/engine";

// The engine takes any text without whitespace as an id (T5). This package
// stores an id as a uuid, and mints the id of every planned session. A client
// can mint the id of a log, so that a request it sends twice saves one log, and
// one that arrives after the log was deleted saves none.

export function newPlannedSessionId(): PlannedSessionId {
  const id = randomUUID();
  if (!isPlannedSessionId(id)) throw new Error("the engine refused a UUID as a planned session id");
  return id;
}

export function newLoggedSessionId(): LoggedSessionId {
  const id = randomUUID();
  if (!isLoggedSessionId(id)) throw new Error("the engine refused a UUID as a logged session id");
  return id;
}

// The form `randomUUID` writes: a version 4 uuid in lower case, which is also
// the one form PostgreSQL writes a uuid in. PostgreSQL reads others, such as
// upper case, and would hand back a different text than the id it was given.
const mintedId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Whether an id has the form this package mints. Any other id names no stored session. */
export function isMintedId(id: string): boolean {
  return mintedId.test(id);
}
