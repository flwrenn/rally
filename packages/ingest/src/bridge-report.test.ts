import { expect, test } from "vitest";
import type { BridgeReceipt } from "./apple-health-bridge.ts";
import { renderBridgeSummary, summarizeBridge } from "./bridge-report.ts";

// Invented receipts: one run that ends, then one that stops at the second type.
function receipt(receivedAt: string, body: Record<string, string>): BridgeReceipt {
  return {
    receivedAt,
    userAgent: null,
    verdict: "accepted",
    issues: [],
    body: JSON.stringify(body),
  };
}

function data(run: string, type: string, rows: [start: string, source: string, value: string][]) {
  const column = (pick: (row: [string, string, string]) => string) => rows.map(pick).join("\n");
  return {
    run,
    stage: "data",
    type,
    value: column(([, , value]) => value),
    unit: column(() => "u"),
    start: column(([start]) => start),
    end: column(([start]) => start),
    duration: column(() => "0"),
    source: column(([, source]) => source),
    name: column(([, , value]) => `${value} u`),
  };
}

const types = "Protein\nHeart Rate";
const receipts = [
  receipt("2026-01-02T03:00:00.000Z", { run: "run-1", stage: "start", types }),
  receipt(
    "2026-01-02T03:00:01.000Z",
    data("run-1", "Protein", [
      ["2026-01-01T12:00:00+01:00", "Food App", "30"],
      ["2026-01-01T19:00:00+01:00", "Food App", "40"],
    ]),
  ),
  receipt(
    "2026-01-02T03:00:02.000Z",
    data("run-1", "Heart Rate", [
      ["2026-01-01T08:00:00+01:00", "Watch App", "150"],
      ["2026-01-01T08:00:05+01:00", "Watch App", "152"],
      ["2026-01-01T08:00:00+01:00", "Phone", "150"],
    ]),
  ),
  receipt("2026-01-02T03:00:04.000Z", { run: "run-1", stage: "end" }),
  receipt("2026-01-03T03:00:00.000Z", { run: "run-2", stage: "start", types }),
  receipt(
    "2026-01-03T03:00:01.000Z",
    data("run-2", "Protein", [
      ["2026-01-01T19:00:00+01:00", "Food App", "40"],
      ["2026-01-02T12:30:00+01:00", "Food App", "25"],
    ]),
  ),
  { ...receipt("2026-01-03T04:00:00.000Z", {}), body: "not json" },
];

test("a run with no end is reported as stopped at the type after the last that arrived", () => {
  expect(summarizeBridge(receipts).runs).toEqual([
    {
      run: "run-1",
      startedAt: "2026-01-02T03:00:00.000Z",
      announced: 2,
      arrived: 2,
      ended: true,
      stoppedAt: null,
      seconds: 4,
    },
    {
      run: "run-2",
      startedAt: "2026-01-03T03:00:00.000Z",
      announced: 2,
      arrived: 1,
      ended: false,
      stoppedAt: "Heart Rate",
      seconds: null,
    },
  ]);
});

test("a sample sent again by a later run counts once", () => {
  const summary = summarizeBridge(receipts);

  expect(summary.resent).toBe(1);
  expect(summary.sources).toContainEqual({
    type: "Protein",
    source: "Food App",
    units: ["u"],
    samples: 3,
    days: 2,
    medianPerDay: 1,
    maxPerDay: 2,
    maxStartTimesPerDay: 2,
    maxPerHour: 1,
    withDuration: 0,
  });
});

test("a type written by two apps is listed with its shared days and identical samples", () => {
  expect(summarizeBridge(receipts).overlaps).toEqual([
    { type: "Heart Rate", sources: ["Phone", "Watch App"], sharedDays: 1, identicalSamples: 1 },
  ]);
});

test("a rejected receipt is counted and named, and the report prints no sample value", () => {
  const summary = summarizeBridge(receipts);
  const report = renderBridgeSummary(summary);

  expect(summary.rejected).toEqual([
    { receivedAt: "2026-01-03T04:00:00.000Z", issues: ["body: not JSON"] },
  ]);
  expect(report).toContain("Rejected at 2026-01-03T04:00:00.000Z: body: not JSON");
  expect(report).not.toMatch(/\b(30|40|25|150|152)\b/);
});
