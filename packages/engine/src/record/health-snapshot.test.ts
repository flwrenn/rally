import { expect, test } from "vitest";
import {
  type HealthSample,
  type HealthSnapshot,
  missingHealthSamples,
  snapshotCoverage,
  toHealthSnapshot,
} from "./health-snapshot.ts";

const start = "2026-03-10T01:00:00+01:00";
const sample: HealthSample = {
  start,
  end: start,
  source: "Example",
  value: "2.5",
  unit: "g",
  duration: "0",
  name: "2.5 g",
};
const read: HealthSnapshot = {
  type: "Protein",
  readAt: "2026-03-10T02:00:00+01:00",
  receivedAt: "2026-03-10T01:00:04.010Z",
  file: "a.json",
  limit: 1,
  samples: [sample],
};

test("the snapshot preserves the phone's timestamps and refuses ambiguous instants", () => {
  expect(toHealthSnapshot(read)).toEqual({ ok: true, value: read });
  for (const invalid of [
    "2026-03-10T00:00:00",
    "2026-02-29T12:00:00Z",
    "2026-03-10T00:00:00.0001Z",
    "2026-03-10T00:00:00+25:00",
  ]) {
    const result = toHealthSnapshot({
      ...read,
      readAt: invalid,
      receivedAt: invalid,
      samples: [{ ...sample, start: invalid, end: invalid }],
    });
    expect(result.ok ? [] : result.issues.map((issue) => issue.field)).toEqual([
      "readAt",
      "receivedAt",
      "samples[0].start",
      "samples[0].end",
    ]);
  }
});

test("an unknown limit is allowed, but a known limit must fit the sample count", () => {
  expect(toHealthSnapshot({ ...read, limit: undefined }).ok).toBe(true);
  for (const limit of [0, -1, 1, 2.5, Number.POSITIVE_INFINITY]) {
    expect(toHealthSnapshot({ ...read, limit, samples: [sample, sample] }).ok).toBe(false);
  }
});

test("only a known short read covers the entire 3650 day window", () => {
  const empty = { ...read, samples: [] };
  expect(snapshotCoverage({ ...empty, limit: undefined })).toBeUndefined();
  expect(snapshotCoverage(empty)).toMatchObject({
    kind: "window",
    from: Date.parse("2016-03-12T01:00:00Z"),
    through: Date.parse(read.readAt),
  });
  for (const limit of [1, undefined]) {
    expect(snapshotCoverage({ ...read, limit })).toMatchObject({
      kind: "tail",
      after: Date.parse(start),
    });
  }
});

test("a limited read adds only excess copies at a tie, comparing instants across offsets", () => {
  const utc = "2026-03-10T00:00:00Z";
  const same = { ...sample, start: utc, end: utc, name: "another label" };
  const changed = [
    { ...sample, end: read.readAt },
    { ...sample, source: "Second" },
    { ...sample, value: "3" },
  ];
  expect(missingHealthSamples([same, same, ...changed], [sample])).toEqual([same, ...changed]);
  expect(missingHealthSamples([same], [sample, sample])).toEqual([]);
});
