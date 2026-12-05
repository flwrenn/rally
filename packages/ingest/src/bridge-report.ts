import { type BridgeReceipt, type BridgeSample, parseBridgeBody } from "./apple-health-bridge.ts";

// Reduces stored bridge receipts to counts and names, for milestone 1's
// questions: what arrived, from which app, how reliably, and what repeats.
// It prints no sample value, so its output can be read into docs/.

export type BridgeRunSummary = {
  run: string;
  startedAt: string;
  // Types whose data body arrived, of the types the start body announced.
  arrived: number;
  announced: number;
  ended: boolean;
  // "Find Health Samples" ends the run when it finds nothing, so a run with no
  // end stopped while reading the type after the last one that arrived.
  stoppedAt: string | null;
  seconds: number | null;
};

export type BridgeSourceSummary = {
  type: string;
  source: string;
  units: string[];
  // Distinct samples. The same sample sent again by a later run counts once.
  samples: number;
  days: number;
  maxPerDay: number;
  medianPerDay: number;
  // More than one start time on a day means the app writes more than a daily total.
  maxStartTimesPerDay: number;
  maxPerHour: number;
  // Samples that cover a span of time instead of an instant.
  withDuration: number;
};

export type BridgeOverlapSummary = {
  type: string;
  sources: string[];
  // Days on which more than one app wrote this type: candidates for counting twice.
  sharedDays: number;
  // Samples with the same start, end and value under two source names.
  identicalSamples: number;
};

export type BridgeSummary = {
  receipts: number;
  rejected: { receivedAt: string; issues: string[] }[];
  runs: BridgeRunSummary[];
  sources: BridgeSourceSummary[];
  overlaps: BridgeOverlapSummary[];
  // Samples delivered more than once across runs, removed by the identity below.
  resent: number;
};

// The Shortcuts app exposes no sample identifier, so a sample is identified by
// everything that distinguishes it.
function identity(type: string, sample: BridgeSample): string {
  return [type, sample.source, sample.start, sample.end, sample.value].join("|");
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0;
}

function countBy<T>(items: T[], key: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) group.push(item);
    else groups.set(key(item), [item]);
  }
  return groups;
}

const day = (sample: BridgeSample) => sample.start.slice(0, 10);
const hour = (sample: BridgeSample) => sample.start.slice(0, 13);

export function summarizeBridge(receipts: BridgeReceipt[]): BridgeSummary {
  const ordered = [...receipts].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  const rejected: BridgeSummary["rejected"] = [];
  const runs = new Map<string, BridgeRunSummary & { types: string[]; got: string[] }>();
  const distinct = new Map<string, { type: string; sample: BridgeSample }>();
  let delivered = 0;

  for (const receipt of ordered) {
    const parsed = parseBridgeBody(receipt.body);
    if (!parsed.ok) {
      rejected.push({ receivedAt: receipt.receivedAt, issues: parsed.issues });
      continue;
    }
    const { payload } = parsed;
    let run = runs.get(payload.run);
    if (!run) {
      run = {
        run: payload.run,
        startedAt: receipt.receivedAt,
        arrived: 0,
        announced: 0,
        ended: false,
        stoppedAt: null,
        seconds: null,
        types: [],
        got: [],
      };
      runs.set(payload.run, run);
    }
    if (payload.stage === "start") {
      run.types = payload.types;
    } else if (payload.stage === "end") {
      run.ended = true;
      run.seconds = (Date.parse(receipt.receivedAt) - Date.parse(run.startedAt)) / 1000;
    } else {
      run.got.push(payload.type);
      for (const sample of payload.samples) {
        delivered++;
        distinct.set(identity(payload.type, sample), { type: payload.type, sample });
      }
    }
  }

  const runSummaries = [...runs.values()].map(({ types, got, ...run }): BridgeRunSummary => {
    const arrived = types.filter((type) => got.includes(type));
    return {
      ...run,
      announced: types.length,
      arrived: arrived.length,
      stoppedAt: run.ended ? null : (types[arrived.length] ?? null),
    };
  });

  const samples = [...distinct.values()];
  const sources = [...groupBy(samples, ({ type, sample }) => `${type}|${sample.source}`).values()]
    .map((group): BridgeSourceSummary => {
      const own = group.map(({ sample }) => sample);
      const perDay = [...countBy(own, day).values()];
      const startTimes = [...groupBy(own, day).values()].map(
        (onDay) => new Set(onDay.map((sample) => sample.start)).size,
      );
      return {
        type: group[0]?.type ?? "",
        source: own[0]?.source ?? "",
        units: [...new Set(own.map((sample) => sample.unit))],
        samples: own.length,
        days: perDay.length,
        maxPerDay: Math.max(...perDay),
        medianPerDay: median(perDay),
        maxStartTimesPerDay: Math.max(...startTimes),
        maxPerHour: Math.max(...countBy(own, hour).values()),
        withDuration: own.filter((sample) => sample.start !== sample.end).length,
      };
    })
    .sort((a, b) => a.type.localeCompare(b.type) || a.source.localeCompare(b.source));

  const overlaps = [...groupBy(samples, ({ type }) => type).entries()]
    .map(([type, group]): BridgeOverlapSummary => {
      const own = group.map(({ sample }) => sample);
      const sourcesByDay = [...groupBy(own, day).values()].map(
        (onDay) => new Set(onDay.map((sample) => sample.source)).size,
      );
      const sourcesBySample = [
        ...groupBy(own, (sample) => [sample.start, sample.end, sample.value].join("|")).values(),
      ].map((same) => new Set(same.map((sample) => sample.source)).size);
      return {
        type,
        sources: [...new Set(own.map((sample) => sample.source))].sort(),
        sharedDays: sourcesByDay.filter((count) => count > 1).length,
        identicalSamples: sourcesBySample.filter((count) => count > 1).length,
      };
    })
    .filter((overlap) => overlap.sources.length > 1)
    .sort((a, b) => a.type.localeCompare(b.type));

  return {
    receipts: receipts.length,
    rejected,
    runs: runSummaries,
    sources,
    overlaps,
    resent: delivered - distinct.size,
  };
}

function table(header: string[], rows: (string | number)[][]): string {
  const line = (cells: (string | number)[]) => `| ${cells.join(" | ")} |`;
  return [line(header), line(header.map(() => "---")), ...rows.map(line)].join("\n");
}

export function renderBridgeSummary(summary: BridgeSummary): string {
  const complete = summary.runs.filter((run) => run.ended).length;
  return [
    `Receipts: ${summary.receipts}. Rejected: ${summary.rejected.length}.`,
    `Runs: ${summary.runs.length}. Reached the end: ${complete}.`,
    `Samples delivered more than once: ${summary.resent}.`,
    "",
    table(
      ["Run", "Types arrived", "Ended", "Stopped at", "Seconds"],
      summary.runs.map((run) => [
        run.run,
        `${run.arrived} of ${run.announced}`,
        run.ended ? "yes" : "no",
        run.stoppedAt ?? "",
        run.seconds ?? "",
      ]),
    ),
    "",
    table(
      [
        "Type",
        "Source app",
        "Units",
        "Samples",
        "Days",
        "Per day, median",
        "Per day, max",
        "Start times per day, max",
        "Per hour, max",
        "With a duration",
      ],
      summary.sources.map((source) => [
        source.type,
        source.source,
        source.units.join(", "),
        source.samples,
        source.days,
        source.medianPerDay,
        source.maxPerDay,
        source.maxStartTimesPerDay,
        source.maxPerHour,
        source.withDuration,
      ]),
    ),
    "",
    table(
      ["Type written by more than one app", "Source apps", "Shared days", "Identical samples"],
      summary.overlaps.map((overlap) => [
        overlap.type,
        overlap.sources.join(", "),
        overlap.sharedDays,
        overlap.identicalSamples,
      ]),
    ),
    ...summary.rejected.map(
      (rejected) => `\nRejected at ${rejected.receivedAt}: ${rejected.issues.join("; ")}`,
    ),
    "",
  ].join("\n");
}
