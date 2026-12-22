import type { Verdict } from "../index.ts";

/** A verdict as one line of text. The order of breaks, and of the sessions in one, does not count. */
export function verdictText({ kind, breaks }: Verdict): string {
  const each = breaks.map(({ rule, sessionIds }) => [rule, ...[...sessionIds].sort()].join(" "));
  return [kind, ...[...new Set(each)].sort()].join(", ");
}
