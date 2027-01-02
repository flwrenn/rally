/**
 * The sports rally has, plus "other" for any sport logged by hand under the
 * user's own name for it (D5). A sport joins this list when it gets its own
 * metrics, so code that switches on it is told where the new sport needs them.
 */
export const SPORTS = ["trail-running", "gym", "bouldering", "other"] as const;

export type Sport = (typeof SPORTS)[number];
export type KnownSport = Exclude<Sport, "other">;

/** The name the user gives a sport that is not in `SPORTS`, such as "padel". */
export type SportName = string & { readonly __brand: "SportName" };

/**
 * A descriptive label within a sport, such as "easy run" or "limit
 * bouldering". The pair of sport and session type is the lookup key for the
 * expected profile (D14).
 */
export type SessionType = string & { readonly __brand: "SessionType" };

/** The sport of a session, with the user's name for it when rally has none. */
export type SessionSport =
  | { readonly sport: KnownSport; readonly sportName?: never }
  | { readonly sport: "other"; readonly sportName: SportName };

// One line, no leading or trailing space, no runs of spaces. Labels are
// compared as text, so "easy  run" must not become a second session type.
const label = /^[^\s\p{Cc}\p{Cs}]+( [^\s\p{Cc}\p{Cs}]+)*$/u;

export function isSport(value: unknown): value is Sport {
  return SPORTS.some((sport) => sport === value);
}

export function isSessionType(value: unknown): value is SessionType {
  return typeof value === "string" && label.test(value);
}

export function isSportName(value: unknown): value is SportName {
  if (typeof value !== "string" || !label.test(value)) return false;
  const asSport = value.toLowerCase().replaceAll(" ", "-");
  return !SPORTS.some((sport) => sport === asSport);
}

/** Trims a label and collapses its whitespace, before the guard checks it. */
export function normalizeLabel(value: string): string {
  return value.trim().replace(/\s+/gu, " ");
}

/**
 * A label as rally compares it: letter case and accents do not count (D65). The
 * vowel signs of Hindi and the voicing marks of Japanese are no accents. They
 * tell words apart, so they stay.
 */
export function foldLabel(label: string): string {
  return label
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/gu, "");
}

export function isSameSport(a: SessionSport, b: SessionSport): boolean {
  if (a.sport !== "other" || b.sport !== "other") return a.sport === b.sport;
  return foldLabel(a.sportName) === foldLabel(b.sportName);
}

/** The sport of a session and nothing else that its object carries. */
export function sportOf(session: SessionSport): SessionSport {
  return session.sport === "other"
    ? { sport: session.sport, sportName: session.sportName }
    : { sport: session.sport };
}
