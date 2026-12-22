import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { weekResponse } from "../lib/week-record";
import { LoggingCard } from "./logging-card";

const [strength] = weekResponse.parse({
  planned: [
    {
      id: "a6fbfd17-028b-490e-818a-e15e1295df16",
      date: "2026-12-16",
      sport: "gym",
      sessionType: "Strength",
      minutes: 45,
      tier: "optional",
    },
  ],
  logged: [],
}).planned;
if (strength === undefined) throw new Error("the test built no plan");

const card = renderToStaticMarkup(
  createElement(LoggingCard, {
    plan: strength,
    plannedDay: "Wed 16 Dec",
    sport: "Gym",
    saving: false,
    onLog: async () => undefined,
  }),
);

function input(name: string) {
  const [found, ...others] = card.match(new RegExp(`<input [^>]*name="${name}"[^>]*>`, "g")) ?? [];
  if (found === undefined || others.length > 0) throw new Error(`expected one ${name} input`);
  return found;
}

test("the card starts closed", () => {
  expect(card).toMatch(/^<details class="log"><summary>/);
});

test("minutes start at the planned duration and can be edited", () => {
  expect(input("minutes")).toContain('value="45"');
  expect(input("minutes")).toContain("required");
  expect(input("minutes")).not.toMatch(/readonly|disabled/i);
});

test("the date starts at the planned day and can be edited", () => {
  expect(input("date")).toContain('value="2026-12-16"');
  expect(input("date")).toContain("required");
  expect(input("date")).not.toMatch(/readonly|disabled/i);
});

test("effort is required, starts blank and accepts zero", () => {
  expect(input("effort")).toContain("required");
  expect(input("effort")).not.toContain("value=");
  expect(input("effort")).toContain('min="0"');
  expect(input("effort")).toContain('max="10"');
});

test("one closed panel holds the three optional ratings, each blank", () => {
  const panels = card.match(/<details>.*?<\/details>/g) ?? [];
  expect(panels).toHaveLength(1);
  for (const area of ["breathing", "legs", "upperBody"]) {
    expect(panels[0]).toContain(input(area));
    expect(input(area)).not.toMatch(/required|value=/);
    expect(input(area)).toContain('min="0"');
  }
  expect(card.match(/<input /g)).toHaveLength(6);
});
