import { expect, test } from "vitest";
import { parseBridgeBody } from "./apple-health-bridge.ts";

// Invented values in the shape the Shortcuts app sent from an iOS 26.1 simulator.
const data = {
  run: "2026-01-02T04:04:00+01:00",
  stage: "data",
  type: "Protein",
  value: "12.5\n34",
  unit: "g\ng",
  start: "2026-01-01T19:30:00+01:00\n2026-01-01T12:10:00+01:00",
  end: "2026-01-01T19:30:00+01:00\n2026-01-01T12:10:00+01:00",
  duration: "0\n0",
  source: "Invented App\nInvented App",
  name: "12.5 g\n34 g",
};

test("a data body becomes one sample per line, each labelled by source app", () => {
  expect(parseBridgeBody(JSON.stringify(data))).toEqual({
    ok: true,
    payload: {
      stage: "data",
      run: "2026-01-02T04:04:00+01:00",
      type: "Protein",
      samples: [
        {
          value: "12.5",
          unit: "g",
          start: "2026-01-01T19:30:00+01:00",
          end: "2026-01-01T19:30:00+01:00",
          duration: "0",
          source: "Invented App",
          name: "12.5 g",
        },
        {
          value: "34",
          unit: "g",
          start: "2026-01-01T12:10:00+01:00",
          end: "2026-01-01T12:10:00+01:00",
          duration: "0",
          source: "Invented App",
          name: "34 g",
        },
      ],
    },
  });
});

test("a start body lists the types the run will read, in order", () => {
  const body = JSON.stringify({ run: "r", stage: "start", types: "Protein\nHeart Rate" });

  expect(parseBridgeBody(body)).toEqual({
    ok: true,
    payload: { stage: "start", run: "r", types: ["Protein", "Heart Rate"] },
  });
});

test("an end body is accepted", () => {
  expect(parseBridgeBody(JSON.stringify({ run: "r", stage: "end" }))).toEqual({
    ok: true,
    payload: { stage: "end", run: "r" },
  });
});

test("columns with different numbers of lines are rejected, and the issue names them", () => {
  const body = JSON.stringify({ ...data, source: "Invented App", unit: "g" });

  expect(parseBridgeBody(body)).toEqual({
    ok: false,
    issues: ["unit, source: not the same number of lines as value (2)"],
  });
});

test("a sample with no source app is rejected", () => {
  const body = JSON.stringify({ ...data, source: "Invented App\n" });

  expect(parseBridgeBody(body)).toEqual({ ok: false, issues: ["source line 2: empty"] });
});

test("a date in another format is rejected, and the issue names the line", () => {
  const body = JSON.stringify({ ...data, start: "2026-01-01T19:30:00+01:00\n1 Jan 2026 at 12:10" });

  expect(parseBridgeBody(body)).toEqual({
    ok: false,
    issues: ["start line 2: not an ISO 8601 date with a time and an offset"],
  });
});

test("a data body with a missing column is rejected", () => {
  const { source: _source, ...rest } = data;

  expect(parseBridgeBody(JSON.stringify(rest))).toEqual({
    ok: false,
    issues: [expect.stringContaining("source")],
  });
});

test("an unknown stage is rejected", () => {
  expect(parseBridgeBody(JSON.stringify({ run: "r", stage: "later" }))).toMatchObject({
    ok: false,
  });
});

test("a body that is not JSON is rejected", () => {
  expect(parseBridgeBody("{")).toEqual({ ok: false, issues: ["body: not JSON"] });
});
