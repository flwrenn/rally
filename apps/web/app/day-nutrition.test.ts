import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { totalsResponse } from "../lib/week-record";
import { DayNutrition, WeekNutrition } from "./day-nutrition";

const DAY = "2026-12-15";

type Row = [type: string, value: string, unit: string];

function renderDay(upcoming: boolean, rows: Row[]) {
  const { totals } = totalsResponse.parse({
    totals: rows.map(([type, value, unit]) => ({ type, day: DAY, value, unit })),
  });
  return renderToStaticMarkup(createElement(DayNutrition, { day: DAY, totals, upcoming }));
}

const render = (...rows: Row[]) => renderDay(false, rows);

function text(markup: string) {
  return markup
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

test("each total shows its label, its value and its unit", () => {
  const markup = render(
    ["Dietary Calories", "2140", "kcal"],
    ["Carbohydrates", "260", "g"],
    ["Protein", "120", "g"],
    ["Total Fat", "70", "g"],
  );

  expect(text(markup)).toBe("Calories 2,140 kcal Carbohydrate 260 g Protein 120 g Fat 70 g");
  expect(markup).toContain("<dt>Calories</dt><dd>2,140 kcal</dd>");
});

test("a total of zero shows 0, and a missing total shows no total", () => {
  const markup = render(["Dietary Calories", "1800", "kcal"], ["Protein", "0", "g"]);

  expect(text(markup)).toBe("Calories 1,800 kcal Carbohydrate no total Protein 0 g Fat no total");
});

test("a value with many decimals is rounded to one place", () => {
  const markup = render(["Carbohydrates", "212.4567", "g"], ["Total Fat", "0.06", "g"]);

  expect(text(markup)).toBe("Calories no total Carbohydrate 212.5 g Protein no total Fat 0.1 g");
});

test("a value just under a rounding boundary rounds down, as its exact decimal does", () => {
  const markup = render(["Carbohydrates", "212.44999999999999999", "g"]);

  expect(text(markup)).toBe("Calories no total Carbohydrate 212.4 g Protein no total Fat no total");
});

test("a total too large for a double shows every digit", () => {
  const markup = render(["Protein", `1${"0".repeat(309)}.25`, "g"]);

  expect(text(markup)).toContain(`Protein 1${",000".repeat(103)}.3 g`);
});

test("a day with only totals of other types shows that it has no nutrition totals", () => {
  expect(text(render(["Steps", "8000", "count"]))).toBe("No nutrition totals");
});

test("a day with no totals shows that it has no nutrition totals", () => {
  expect(text(render())).toBe("No nutrition totals");
});

test("a day still to come shows nothing until it has a total", () => {
  expect(renderDay(true, [])).toBe("");
  expect(text(renderDay(true, [["Protein", "40", "g"]]))).toBe(
    "Calories no total Carbohydrate no total Protein 40 g Fat no total",
  );
});

test("the week shows each day up to today, and a later day only when it has a total", () => {
  const { totals } = totalsResponse.parse({
    totals: [{ type: "Protein", day: "2026-12-18", value: "40", unit: "g" }],
  });
  const days = ["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"];
  const markup = renderToStaticMarkup(
    createElement(WeekNutrition, { days, today: "2026-12-16", totals }),
  );
  expect(text(markup)).toBe(
    "Tue 15 No nutrition totals Wed 16 No nutrition totals " +
      "Fri 18 Calories no total Carbohydrate no total Protein 40 g Fat no total",
  );
});
