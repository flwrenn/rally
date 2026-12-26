import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { emptyDraft, type LogDraft } from "../lib/ground";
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
      revision: 1,
    },
  ],
  logged: [],
}).planned;
if (strength === undefined) throw new Error("the test built no plan");
const plan = strength;

const render = (entered: Partial<LogDraft> = {}) =>
  renderToStaticMarkup(
    createElement(LoggingCard, {
      plan,
      draft: { ...emptyDraft(plan), ...entered },
      saving: false,
      onDraft: () => {},
      onLog: async () => undefined,
    }),
  );
const card = render();

function inputs(name: string, html = card) {
  return html.match(new RegExp(`<input [^>]*name="${name}"[^>]*>`, "g")) ?? [];
}
function input(name: string) {
  const [found, ...others] = inputs(name);
  if (found === undefined || others.length > 0) throw new Error(`expected one ${name} input`);
  return found;
}
function lit(html: string) {
  return html.split('class="on"').length - 1;
}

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

test("effort is required, starts blank and offers 0 to 10", () => {
  const efforts = inputs("effort");
  expect(efforts.map((effort) => effort.match(/value="(\d+)"/)?.[1])).toEqual(
    Array.from({ length: 11 }, (_, effort) => `${effort}`),
  );
  for (const effort of efforts) {
    expect(effort).toContain("required");
    expect(effort).not.toContain("checked");
  }
});

test("a blank effort lights no step, and a chosen one lights the steps up to it", () => {
  expect(lit(card)).toBe(0);
  expect(lit(render({ effort: "7" }))).toBe(8);
  const zero = render({ effort: "0" });
  expect(inputs("effort", zero).filter((effort) => effort.includes("checked"))).toHaveLength(1);
  expect(zero).toContain("45 min, effort 0");
});

test("one closed panel holds the three optional ratings, each blank", () => {
  const panels = card.match(/<details.*?<\/details>/g) ?? [];
  expect(panels).toHaveLength(1);
  expect(panels[0]).toMatch(/^<details class="areas"><summary>/);
  for (const question of [
    "How hard were you breathing?",
    "How hard did your legs work?",
    "How hard did your upper body work?",
  ]) {
    expect(panels[0]).toContain(question);
  }
  for (const area of ["breathing", "legs", "upperBody"]) {
    expect(panels[0]).toContain(input(area));
    expect(input(area)).toContain('value=""');
    expect(input(area)).not.toContain("required");
    expect(input(area)).toContain('min="0"');
  }
});

test("entries that were not saved come back when the card opens again", () => {
  const html = render({ minutes: "30", effort: "4", date: "2026-12-17", legs: "0" });
  expect(inputs("minutes", html)[0]).toContain('value="30"');
  expect(inputs("date", html)[0]).toContain('value="2026-12-17"');
  expect(inputs("legs", html)[0]).toContain('value="0"');
  expect(html).toContain("30 min, effort 4");
});

test("the panel opens with the card when it holds a rating, so none is saved unseen", () => {
  expect(render({ legs: "0" })).toMatch(/<details class="areas" open="">/);
});
