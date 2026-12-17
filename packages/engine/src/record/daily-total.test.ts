import { expect, test } from "vitest";
import {
  type DailyTotal,
  dailyTotals,
  isTotalledType,
  sampleDay,
  toDailyTotal,
} from "./daily-total.ts";
import type { HealthSample } from "./health-snapshot.ts";
import { isCalendarDate } from "./time.ts";

function sample(
  source: string,
  start: string,
  value: string,
  overrides: Partial<HealthSample> = {},
): HealthSample {
  return {
    start,
    end: start,
    source,
    value,
    unit: "kcal",
    duration: "0",
    name: value,
    ...overrides,
  };
}

function day(text: string) {
  if (!isCalendarDate(text)) throw new Error("invalid test day");
  return text;
}

const morning = "2026-03-10T08:00:00+01:00";
const noon = "2026-03-10T12:00:00+01:00";
const evening = "2026-03-10T20:00:00+01:00";
const nextMorning = "2026-03-11T08:00:00+01:00";

test("only nutrition and activity types have totals", () => {
  for (const type of [
    "Dietary Calories",
    "Carbohydrates",
    "Protein",
    "Total Fat",
    "Saturated Fat",
    "Fiber",
    "Sugar",
    "Sodium",
    "Steps",
    "Walking + Running Distance",
    "Active Calories",
  ]) {
    expect(isTotalledType(type)).toBe(true);
  }
  for (const type of [
    "Resting Calories",
    "Flights Climbed",
    "Heart Rate",
    "protein",
    "",
    "toString",
  ]) {
    expect(isTotalledType(type)).toBe(false);
  }
  const heartRate = [sample("Suunto", morning, "60", { unit: "count/min" })];
  expect(dailyTotals("Heart Rate", heartRate)).toEqual([]);
  expect(dailyTotals("Resting Calories", [sample("Example phone", morning, "1500")])).toEqual([]);
});

test("a sample's day is the date of its start as the phone wrote it", () => {
  expect(sampleDay(sample("Yazio", "2026-03-10T00:30:00+01:00", "1"))).toBe("2026-03-10");
  expect(sampleDay(sample("Yazio", "2026-03-09T23:30:00-05:00", "1"))).toBe("2026-03-09");
  expect(sampleDay(sample("Yazio", "2026-03-10T23:59:00Z", "1"))).toBe("2026-03-10");
});

test("nutrition sums Yazio alone, and a day without Yazio has no total", () => {
  const samples = [
    sample("Yazio", morning, "0.1", { unit: "g" }),
    sample("Example phone", noon, "50", { unit: "g" }),
    sample("Yazio", evening, "0.2", { unit: "g" }),
    sample("Example phone", nextMorning, "30", { unit: "g" }),
    sample("Suunto", nextMorning, "30", { unit: "g" }),
  ];
  expect(dailyTotals("Protein", samples)).toEqual([
    { type: "Protein", day: "2026-03-10", source: "Yazio", value: "0.3", unit: "g", samples: 2 },
  ]);
});

test("activity takes Suunto whenever the day has a Suunto sample of the type", () => {
  const samples = [
    sample("Example phone", morning, "100"),
    sample("Example phone", noon, "200"),
    sample("Example phone", evening, "300"),
    sample("Yazio", noon, "999"),
    sample("Suunto", noon, "150.5"),
  ];
  expect(dailyTotals("Active Calories", samples)).toEqual([
    {
      type: "Active Calories",
      day: "2026-03-10",
      source: "Suunto",
      value: "150.5",
      unit: "kcal",
      samples: 1,
    },
  ]);
});

test("without Suunto, activity takes the other source with the most samples, never Yazio", () => {
  const steps = (source: string, start: string, value: string) =>
    sample(source, start, value, { unit: "count" });
  const samples = [
    steps("Example phone", morning, "1000"),
    steps("Example phone", noon, "2000"),
    steps("Example ring", evening, "5000"),
    steps("Yazio", morning, "1"),
    steps("Yazio", noon, "1"),
    steps("Yazio", evening, "1"),
    // A tie goes to the name that sorts first.
    steps("b ring", nextMorning, "7"),
    steps("B phone", nextMorning, "8"),
    steps("Yazio", "2026-03-12T08:00:00+01:00", "9"),
  ];
  expect(dailyTotals("Steps", samples)).toEqual([
    {
      type: "Steps",
      day: "2026-03-10",
      source: "Example phone",
      value: "3000",
      unit: "count",
      samples: 2,
    },
    { type: "Steps", day: "2026-03-11", source: "B phone", value: "8", unit: "count", samples: 1 },
  ]);
});

test("sums are exact decimal text in canonical form", () => {
  const total = (values: string[]) =>
    dailyTotals(
      "Dietary Calories",
      values.map((value) => sample("Yazio", morning, value)),
    )[0]?.value;
  expect(total(["0.1", "0.2"])).toBe("0.3");
  expect(total(["1.50", "2.50"])).toBe("4");
  expect(total(["007", "3"])).toBe("10");
  expect(total(["0", "0.000"])).toBe("0");
  expect(total(["0.0000000000000000001", "0.0000000000000000002"])).toBe("0.0000000000000000003");
  expect(total(["12345678901234567890.5", "1.5", "0.0000000000000000001"])).toBe(
    "12345678901234567892.0000000000000000001",
  );
});

test("a chosen source with an unreadable value or two units gives its day no total", () => {
  const tooLong = [`1.${"1".repeat(1001)}`, "1".repeat(1001)];
  for (const bad of ["1e3", "-1", ".5", "1.", "", " 1", "1,5", "NaN", ...tooLong]) {
    const samples = [
      sample("Suunto", morning, "10"),
      sample("Suunto", noon, bad),
      sample("Example phone", noon, "20"),
      sample("Suunto", nextMorning, "5"),
    ];
    expect(dailyTotals("Active Calories", samples).map((total) => total.day)).toEqual([
      "2026-03-11",
    ]);
  }
  const mixed = [
    sample("Yazio", morning, "1", { unit: "g" }),
    sample("Yazio", noon, "1", { unit: "mg" }),
    sample("Yazio", nextMorning, "1", { unit: "g" }),
    sample("Example phone", nextMorning, "1", { unit: "mg" }),
  ];
  expect(dailyTotals("Sodium", mixed)).toEqual([
    { type: "Sodium", day: "2026-03-11", source: "Yazio", value: "1", unit: "g", samples: 1 },
  ]);
});

test("days follow the local date of each start, a span counts whole on its start day", () => {
  const samples = [
    sample("Yazio", "2026-03-11T00:30:00+01:00", "4"),
    sample("Yazio", "2026-03-09T23:30:00+01:00", "1", { end: "2026-03-10T01:30:00+01:00" }),
    sample("Yazio", "2026-03-10T23:30:00Z", "2"),
  ];
  expect(dailyTotals("Dietary Calories", samples)).toEqual([
    {
      type: "Dietary Calories",
      day: "2026-03-09",
      source: "Yazio",
      value: "1",
      unit: "kcal",
      samples: 1,
    },
    {
      type: "Dietary Calories",
      day: "2026-03-10",
      source: "Yazio",
      value: "2",
      unit: "kcal",
      samples: 1,
    },
    {
      type: "Dietary Calories",
      day: "2026-03-11",
      source: "Yazio",
      value: "4",
      unit: "kcal",
      samples: 1,
    },
  ]);
});

const stored: DailyTotal = {
  type: "Protein",
  day: day("2026-03-10"),
  source: "Yazio",
  value: "12.5",
  unit: "g",
  samples: 3,
};

test("a stored total reads back only in the form dailyTotals writes", () => {
  expect(toDailyTotal(stored)).toEqual({ ok: true, value: stored });
  for (const value of ["0", "10", "0.05", "123456789012345678901234.0000000000000000001"]) {
    expect(toDailyTotal({ ...stored, value }).ok).toBe(true);
  }
  for (const value of ["01", "1.0", "1.", ".5", "-1", "1e3", "", "0.0", "00"]) {
    const result = toDailyTotal({ ...stored, value });
    expect(result.ok ? [] : result.issues.map((issue) => issue.field)).toEqual(["value"]);
  }
  const refused = toDailyTotal({
    ...stored,
    type: "Heart Rate",
    day: "2026-02-30",
    samples: 0,
  });
  expect(refused.ok ? [] : refused.issues.map((issue) => issue.field)).toEqual([
    "type",
    "day",
    "samples",
  ]);
  for (const samples of [1.5, -1, Number.NaN]) {
    expect(toDailyTotal({ ...stored, samples }).ok).toBe(false);
  }
});

test("a stored total is refused when the rule never counts its source", () => {
  for (const [type, source] of [
    ["Protein", "Suunto"],
    ["Protein", "Example phone"],
    ["Steps", "Yazio"],
    ["Active Calories", "Yazio"],
  ] as const) {
    const result = toDailyTotal({ ...stored, type, source });
    expect(result.ok ? [] : result.issues.map((issue) => issue.field)).toEqual(["source"]);
  }
  for (const source of ["Suunto", "Example phone"]) {
    expect(toDailyTotal({ ...stored, type: "Steps", source, unit: "count" }).ok).toBe(true);
  }
});

test("every total dailyTotals writes reads back unchanged", () => {
  const totals = dailyTotals("Total Fat", [
    sample("Yazio", morning, "0.10", { unit: "g" }),
    sample("Yazio", noon, "0", { unit: "g" }),
    sample("Yazio", nextMorning, "0", { unit: "g" }),
  ]);
  expect(totals.map((total) => total.value)).toEqual(["0.1", "0"]);
  for (const total of totals) expect(toDailyTotal(total)).toEqual({ ok: true, value: total });
});
