// Identifiers are opaque: the database chooses record identifiers (T5) and
// the sign-in library of milestone 6 brings its own user identifiers (T8).
// The engine checks only that one is usable as a key and can be stored as
// text: no whitespace, no control character, no half of a surrogate pair.

export type UserId = string & { readonly __brand: "UserId" };
export type PlannedSessionId = string & { readonly __brand: "PlannedSessionId" };
export type LoggedSessionId = string & { readonly __brand: "LoggedSessionId" };

const opaqueId = /^[^\s\p{Cc}\p{Cs}]+$/u;

function isOpaqueId(value: unknown): boolean {
  return typeof value === "string" && opaqueId.test(value);
}

export function isUserId(value: unknown): value is UserId {
  return isOpaqueId(value);
}

export function isPlannedSessionId(value: unknown): value is PlannedSessionId {
  return isOpaqueId(value);
}

export function isLoggedSessionId(value: unknown): value is LoggedSessionId {
  return isOpaqueId(value);
}
