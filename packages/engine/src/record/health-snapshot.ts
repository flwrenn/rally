import type { Issue, Parsed } from "./parsed.ts";
import { isCalendarDate } from "./time.ts";

/** Keep the original offsets. A diary day can differ from the UTC day. */
export type HealthSample = {
  readonly start: string;
  readonly end: string;
  readonly source: string;
  readonly value: string;
  readonly unit: string;
  readonly duration: string;
  readonly name: string;
};

/** One read of one Health type. Older shortcuts did not send their limit or read time. */
export type HealthSnapshot = {
  readonly type: string;
  readonly readAt: string;
  readonly receivedAt: string;
  readonly file: string;
  readonly limit: number | undefined;
  readonly samples: readonly HealthSample[];
};

// Date.parse alone assumes the machine's time zone for an absent offset and
// silently drops fractions smaller than a millisecond.
const timestamp =
  /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

function checkTime(issues: Issue[], field: string, value: string) {
  if (
    !timestamp.test(value) ||
    !isCalendarDate(value.slice(0, 10)) ||
    !Number.isFinite(Date.parse(value))
  ) {
    issues.push({
      field,
      problem: "must be an ISO timestamp with an offset and at most milliseconds",
    });
  }
}

export function toHealthSample(sample: HealthSample): Parsed<HealthSample> {
  const issues: Issue[] = [];
  checkTime(issues, "start", sample.start);
  checkTime(issues, "end", sample.end);
  if (!sample.source.trim()) issues.push({ field: "source", problem: "must name a source" });
  return issues.length ? { ok: false, issues } : { ok: true, value: sample };
}

export function toHealthSnapshot(input: HealthSnapshot): Parsed<HealthSnapshot> {
  const issues: Issue[] = [];
  const { type, file, readAt, receivedAt, limit, samples } = input;
  if (!type.trim()) issues.push({ field: "type", problem: "must name a Health type" });
  if (!file.trim()) issues.push({ field: "file", problem: "must name a receipt" });
  checkTime(issues, "readAt", readAt);
  checkTime(issues, "receivedAt", receivedAt);
  if (
    limit !== undefined &&
    (!Number.isSafeInteger(limit) || limit < 1 || samples.length > limit)
  ) {
    issues.push({
      field: "limit",
      problem: "must be a positive integer at least as large as the sample count",
    });
  }
  samples.forEach((sample, index) => {
    const parsed = toHealthSample(sample);
    if (!parsed.ok) {
      for (const { field, problem } of parsed.issues) {
        issues.push({ field: `samples[${index}].${field}`, problem });
      }
    }
  });
  return issues.length ? { ok: false, issues } : { ok: true, value: input };
}

type Coverage =
  | { kind: "window"; from: number; through: number; retainedStarts: number[] }
  | { kind: "tail"; after: number; retainedStarts: number[] };

// The shortcut reads the latest samples in 3650 days. At the limit the
// oldest start might be split across the cutoff, even for exact duplicates.
export function snapshotCoverage({ samples, readAt, limit }: HealthSnapshot): Coverage | undefined {
  const starts = samples.map((sample) => Date.parse(sample.start));
  if (limit !== undefined && samples.length < limit) {
    const through = Date.parse(readAt);
    const from = through - 3650 * 86_400_000;
    const retainedStarts = starts.filter((start) => start < from || start > through);
    return { kind: "window", from, through, retainedStarts };
  }
  if (starts.length === 0) return undefined;
  const after = starts.reduce((a, b) => Math.min(a, b));
  return { kind: "tail", after, retainedStarts: [after] };
}

function sampleKey(sample: HealthSample): string {
  return JSON.stringify([
    sample.source,
    Date.parse(sample.start),
    Date.parse(sample.end),
    sample.value,
  ]);
}

/** Health provides no id. Match each retained copy at most once. */
export function missingHealthSamples(
  samples: readonly HealthSample[],
  retained: readonly HealthSample[],
): HealthSample[] {
  const available = new Map<string, number>();
  for (const sample of retained) {
    const key = sampleKey(sample);
    available.set(key, (available.get(key) ?? 0) + 1);
  }
  return samples.filter((sample) => {
    const key = sampleKey(sample);
    const count = available.get(key) ?? 0;
    if (count === 0) return true;
    available.set(key, count - 1);
    return false;
  });
}
