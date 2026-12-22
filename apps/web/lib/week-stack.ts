import type { WeekEntry } from "./week-record";

/** The minutes and effort a layer draws. A half that is missing draws nothing and counts 0. */
export function measuresOf(entry: WeekEntry) {
  return {
    planned: entry.kind === "plan" ? entry.plan.minutes : 0,
    logged: entry.log?.minutes ?? 0,
    effort: entry.log?.effort ?? 0,
  };
}

export function totalsOf(entries: Iterable<WeekEntry>) {
  const totals = { planned: 0, logged: 0 };
  for (const entry of entries) {
    const { planned, logged } = measuresOf(entry);
    totals.planned += planned;
    totals.logged += logged;
  }
  return totals;
}

type DayHeight = { entries: readonly WeekEntry[]; extra?: number };

/**
 * The minutes the plot has room for. Two hours at least, so a light week does not look heavy.
 * `extra` is what unsaved entries add to a day.
 */
export function tallestDay(days: Iterable<DayHeight>): number {
  const heights = Array.from(days, ({ entries, extra = 0 }) =>
    entries.reduce((sum, entry) => {
      const { planned, logged } = measuresOf(entry);
      return sum + Math.max(planned, logged);
    }, extra),
  );
  return Math.max(120, ...heights);
}

/** The hours that get a line: four at most, however long a session is. */
export function hourLines(tallest: number): number[] {
  let step = 1;
  while (tallest / 60 / step >= 5) step *= 2;
  return Array.from({ length: Math.floor(tallest / 60 / step) }, (_, index) => (index + 1) * step);
}

export function duration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest === 0 ? "" : ` ${rest} min`}`;
}

type LayerWords = {
  /** For a layer with one line of room. */
  short: string;
  minutes: string;
  /** What the minutes alone do not say. A layer shows it whole or leaves it out. */
  note?: string;
};

export function layerWords(entry: WeekEntry, past: boolean): LayerWords {
  if (entry.kind !== "plan") {
    const { minutes } = entry.log;
    return {
      short: `${minutes}`,
      minutes: `${minutes} min`,
      note: entry.kind === "unplanned" ? "unplanned" : "plan not shown this week",
    };
  }
  const { minutes } = entry.plan;
  if (entry.log !== undefined) {
    return {
      short: `${entry.log.minutes}/${minutes}`,
      minutes: `${entry.log.minutes} of ${minutes} min`,
    };
  }
  return {
    short: `${minutes}`,
    minutes: `${minutes} min`,
    ...(past && { note: "no log this week" }),
  };
}
