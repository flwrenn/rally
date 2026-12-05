/** One field the record cannot hold. Reads as a sentence: `${field} ${problem}`. */
export type Issue = { field: string; problem: string };

/**
 * What a record constructor returns. On failure it lists every issue at once,
 * so a form can mark all of its fields in one round trip.
 */
export type Parsed<T> = { ok: true; value: T } | { ok: false; issues: Issue[] };

export function check<T>(
  issues: Issue[],
  field: string,
  value: unknown,
  isValid: (value: unknown) => value is T,
  problem: string,
): T | undefined {
  if (isValid(value)) return value;
  issues.push({ field, problem });
  return undefined;
}
