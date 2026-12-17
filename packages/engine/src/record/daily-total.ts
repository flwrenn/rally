import type { HealthSample } from "./health-snapshot.ts";
import { check, type Issue, type Parsed } from "./parsed.ts";
import { type CalendarDate, isCalendarDate } from "./time.ts";

/** The sum of one source's samples of one Health type on one diary day. */
export type DailyTotal = {
  readonly type: string;
  readonly day: CalendarDate;
  readonly source: string;
  /** Exact decimal text with no exponent and no leading or trailing zeros. */
  readonly value: string;
  readonly unit: string;
  /** How many samples of the source were summed. */
  readonly samples: number;
};

export type DailyTotalInput = {
  type: string;
  day: string;
  source: string;
  value: string;
  unit: string;
  samples: number;
};

type SourceRule = {
  /** Names the one source to sum, given how many samples each source has that day. */
  readonly choose: (counts: ReadonlyMap<string, number>) => string | undefined;
  /** Whether the rule can ever choose this source. */
  readonly counts: (source: string) => boolean;
};

const YAZIO = "Yazio";
const SUUNTO = "Suunto";

const yazioOnly: SourceRule = {
  choose: (counts) => (counts.has(YAZIO) ? YAZIO : undefined),
  counts: (source) => source === YAZIO,
};

// Without the watch, the device that recorded most of the day. A tie goes to
// the name that sorts first, so the same samples always give the same total.
const suuntoElseBusiest: SourceRule = {
  choose: (counts) => {
    if (counts.has(SUUNTO)) return SUUNTO;
    let chosen: { source: string; count: number } | undefined;
    for (const [source, count] of counts) {
      if (source === YAZIO) continue;
      if (
        chosen === undefined ||
        count > chosen.count ||
        (count === chosen.count && source < chosen.source)
      ) {
        chosen = { source, count };
      }
    }
    return chosen?.source;
  },
  counts: (source) => source !== YAZIO,
};

// Never add up all sources: their samples overlap in time, up to three
// times for active energy.
// T1 in docs/APPLE-HEALTH-BRIDGE.md. A type missing here has no totals.
const SOURCE_RULES: ReadonlyMap<string, SourceRule> = new Map([
  ["Dietary Calories", yazioOnly],
  ["Carbohydrates", yazioOnly],
  ["Protein", yazioOnly],
  ["Total Fat", yazioOnly],
  ["Saturated Fat", yazioOnly],
  ["Fiber", yazioOnly],
  ["Sugar", yazioOnly],
  ["Sodium", yazioOnly],
  ["Steps", suuntoElseBusiest],
  ["Walking + Running Distance", suuntoElseBusiest],
  ["Active Calories", suuntoElseBusiest],
]);

export function isTotalledType(type: string): boolean {
  return SOURCE_RULES.has(type);
}

/**
 * The date of the start in the phone's own offset, so a meal just after local
 * midnight counts on the local day. A span that crosses midnight counts whole
 * on the day it started.
 */
export function sampleDay(sample: Pick<HealthSample, "start">): CalendarDate {
  const day = sample.start.slice(0, 10);
  // toHealthSample refuses a start that does not begin with a real day.
  if (!isCalendarDate(day)) throw new Error("a Health sample's start does not begin with a day");
  return day;
}

// A stored total is a PostgreSQL numeric, which holds at most 16383 digits
// after the point. Health writes up to 19, so a far longer value is not a
// reading, and refusing it here keeps an unstorable sum from failing the read.
const decimal = /^\d{1,1000}(?:\.\d{1,1000})?$/;
const canonicalDecimal = /^(?:0|[1-9]\d*)(?:\.\d*[1-9])?$/;

// Health writes values as decimal text. Floats would turn 0.1 + 0.2 into
// 0.30000000000000004, so the digits are summed as integers at a common scale.
function sum(values: readonly string[]): string | undefined {
  if (!values.every((value) => decimal.test(value))) return undefined;
  const parts = values.map((value) => {
    const [whole = "", fraction = ""] = value.split(".");
    return { whole, fraction };
  });
  const scale = parts.reduce((most, { fraction }) => Math.max(most, fraction.length), 0);
  const total = parts.reduce(
    (acc, { whole, fraction }) => acc + BigInt(whole + fraction.padEnd(scale, "0")),
    0n,
  );
  const digits = total.toString().padStart(scale + 1, "0");
  const whole = digits.slice(0, digits.length - scale);
  const fraction = digits.slice(digits.length - scale).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

function totalOfDay(
  type: string,
  rule: SourceRule,
  day: CalendarDate,
  samples: readonly HealthSample[],
): DailyTotal | undefined {
  const counts = new Map<string, number>();
  for (const { source } of samples) counts.set(source, (counts.get(source) ?? 0) + 1);
  const source = rule.choose(counts);
  if (source === undefined) return undefined;
  const chosen = samples.filter((sample) => sample.source === source);
  // No fallback to another source: its total would silently mean something else.
  const [unit, ...otherUnits] = new Set(chosen.map((sample) => sample.unit));
  const value = sum(chosen.map((sample) => sample.value));
  if (unit === undefined || otherUnits.length > 0 || value === undefined) return undefined;
  return { type, day, source, value, unit, samples: chosen.length };
}

/** One total per day that has one, in day order. */
export function dailyTotals(type: string, samples: readonly HealthSample[]): DailyTotal[] {
  const rule = SOURCE_RULES.get(type);
  if (rule === undefined) return [];
  const byDay = new Map<CalendarDate, HealthSample[]>();
  for (const sample of samples) {
    const day = sampleDay(sample);
    const ofDay = byDay.get(day);
    if (ofDay === undefined) byDay.set(day, [sample]);
    else ofDay.push(sample);
  }
  return [...byDay.keys()]
    .sort()
    .flatMap((day) => totalOfDay(type, rule, day, byDay.get(day) ?? []) ?? []);
}

export function toDailyTotal(input: DailyTotalInput): Parsed<DailyTotal> {
  const issues: Issue[] = [];
  const { type, source, value, unit, samples } = input;
  const rule = SOURCE_RULES.get(type);
  if (rule === undefined) {
    issues.push({ field: "type", problem: "must be a Health type that has daily totals" });
  }
  const day = check(issues, "day", input.day, isCalendarDate, "must be a real day as YYYY-MM-DD");
  if (!source.trim()) issues.push({ field: "source", problem: "must name a source" });
  else if (rule !== undefined && !rule.counts(source)) {
    issues.push({ field: "source", problem: "must be a source the rule counts for this type" });
  }
  if (!canonicalDecimal.test(value)) {
    issues.push({
      field: "value",
      problem: "must be a decimal of zero or more with no exponent and no extra zeros",
    });
  }
  if (!Number.isSafeInteger(samples) || samples < 1) {
    issues.push({ field: "samples", problem: "must be a whole number of at least one" });
  }
  if (issues.length > 0 || day === undefined) return { ok: false, issues };
  return { ok: true, value: { type, day, source, value, unit, samples } };
}
