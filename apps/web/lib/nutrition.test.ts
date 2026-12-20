import { expect, test } from "vitest";
import { nutritionOf } from "./nutrition";
import { totalsResponse } from "./week-record";

// Invented totals in the shape GET /api/daily-totals returns.
function totals(...rows: [type: string, day: string, value: string, unit: string][]) {
  return totalsResponse.parse({
    totals: rows.map(([type, day, value, unit]) => ({
      type,
      day,
      source: "Yazio",
      value,
      unit,
      samples: 1,
    })),
  }).totals;
}

test("a day lists calories, carbohydrate, protein and fat in that order", () => {
  const week = totals(
    ["Total Fat", "2026-12-15", "70", "g"],
    ["Protein", "2026-12-15", "120.5", "g"],
    ["Dietary Calories", "2026-12-15", "2140", "kcal"],
    ["Carbohydrates", "2026-12-15", "260", "g"],
  );

  expect(nutritionOf(week, "2026-12-15")).toStrictEqual({
    kind: "totals",
    items: [
      { label: "Calories", total: { value: "2140", unit: "kcal" } },
      { label: "Carbohydrate", total: { value: "260", unit: "g" } },
      { label: "Protein", total: { value: "120.5", unit: "g" } },
      { label: "Fat", total: { value: "70", unit: "g" } },
    ],
  });
});

test("a missing type stays apart from a total of zero", () => {
  const week = totals(
    ["Dietary Calories", "2026-12-15", "1800", "kcal"],
    ["Total Fat", "2026-12-15", "0", "g"],
  );

  expect(nutritionOf(week, "2026-12-15")).toStrictEqual({
    kind: "totals",
    items: [
      { label: "Calories", total: { value: "1800", unit: "kcal" } },
      { label: "Carbohydrate", total: undefined },
      { label: "Protein", total: undefined },
      { label: "Fat", total: { value: "0", unit: "g" } },
    ],
  });
});

test("a day takes only its own totals", () => {
  const week = totals(
    ["Protein", "2026-12-14", "90", "g"],
    ["Protein", "2026-12-15", "110", "g"],
    ["Protein", "2026-12-16", "130", "g"],
  );

  const day = nutritionOf(week, "2026-12-15");

  expect(day.kind === "totals" && day.items.map(({ total }) => total)).toStrictEqual([
    undefined,
    undefined,
    { value: "110", unit: "g" },
    undefined,
  ]);
});

test("a day with no total has no nutrition", () => {
  expect(nutritionOf([], "2026-12-15")).toStrictEqual({ kind: "none" });
});

test("a day with only other totals has no nutrition", () => {
  const week = totals(
    ["Steps", "2026-12-15", "8000", "count"],
    ["Sugar", "2026-12-15", "40", "g"],
    ["Protein", "2026-12-16", "110", "g"],
  );

  expect(nutritionOf(week, "2026-12-15")).toStrictEqual({ kind: "none" });
});
