import type { Verdict } from "../index.ts";

/**
 * A verdict as one line of text. The order of breaks, and of the sessions in one, does not count.
 * Their number does, because two pairs of sessions can give two breaks that read the same.
 */
export function verdictText({ kind, noteMentions, breaks }: Verdict): string {
  const each = breaks.map(({ rule, sessionIds }) => [rule, ...[...sessionIds].sort()].join(" "));
  return [kind, `the note mentions ${noteMentions}`, ...each.sort()].join(", ");
}
