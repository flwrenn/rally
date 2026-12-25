import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { editingOf, switchTo } from "../lib/editing";
import { compareWeek, weekResponse } from "../lib/week-record";
import { EditForm } from "./edit-form";

const run = { date: "2026-12-21", sport: "trail-running", sessionType: "Easy run", revision: 1 };
const plan = {
  ...run,
  id: "5b1c7f0e-6a51-4d3c-9d6e-0f2b8a7e4c11",
  minutes: 40,
  tier: "supporting",
};
const log = {
  ...run,
  id: "0d9cdb41-bcf8-4423-846c-32127c86d596",
  minutes: 35,
  effort: 8,
  ratings: { legs: 0 },
};
const linked = { ...log, plannedSessionId: plan.id };

function render(
  planned: unknown[],
  logged: unknown[],
  { half, asking = false }: { half?: "plan" | "log"; asking?: boolean } = {},
) {
  const [entry] = [...compareWeek(weekResponse.parse({ planned, logged })).values()].flat();
  if (entry === undefined) throw new Error("the test built no session");
  const editing = editingOf(entry);
  return renderToStaticMarkup(
    createElement(EditForm, {
      editing: { ...(half ? switchTo(editing, half) : editing), asking },
      saving: false,
      onSwitch: () => {},
      onEnter: () => {},
      onSave: async () => undefined,
      onAsk: () => {},
      onKeep: () => {},
      onDelete: async () => undefined,
    }),
  );
}
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const value = (html: string, name: string) =>
  html.match(new RegExp(`<input [^>]*name="${name}"[^>]*>`))?.[0].match(/value="([^"]*)"/)?.[1];

test("the form of a log is filled in, with its ratings in sight", () => {
  const html = render([plan], [linked]);
  expect(
    ["minutes", "date", "sessionType", "legs", "breathing"].map((name) => value(html, name)),
  ).toEqual(["35", "2026-12-21", "Easy run", "0", ""]);
  expect(html).toMatch(/<details class="areas" open="">/);
  expect(words(html)).toContain("Save log 35 min, effort 8");
  expect(words(html)).toMatch(/Delete log$/);
});

test("the form of a planned session is filled in, with its tier", () => {
  const html = render([plan], [linked], { half: "plan" });
  expect(value(html, "minutes")).toBe("40");
  const chosen = html
    .match(/<input [^>]*name="tier"[^>]*>/g)
    ?.filter((one) => one.includes("checked"));
  expect(chosen?.map((one) => one.match(/value="(\w+)"/)?.[1])).toEqual(["supporting"]);
  expect(words(html)).toMatch(/Save session Delete planned session$/);
});

test("only a planned session with its log has a switch", () => {
  const isSwitch = (html: string) => html.includes('name="kind"');
  expect(isSwitch(render([plan], [linked]))).toBe(true);
  expect(isSwitch(render([plan], []))).toBe(false);
  expect(words(render([plan], []))).toMatch(/^Planned Sport/);
  expect(words(render([], [log]))).toMatch(/^Logged, unplanned Sport/);
  expect(words(render([], [linked]))).toMatch(/^Logged for a plan not shown this week Sport/);
});

test.each([
  {
    shown: render([plan], [linked], { asking: true }),
    text: "Delete this log? 35 min, effort 8, on Mon 21 Dec. The planned session stays, with no log. Keep Delete log",
  },
  {
    shown: render([], [log], { asking: true }),
    text: "Delete this log? 35 min, effort 8, on Mon 21 Dec. Keep Delete log",
  },
  {
    shown: render([], [linked], { asking: true }),
    text: "Delete this log? 35 min, effort 8, on Mon 21 Dec. The planned session stays, with no log. Keep Delete log",
  },
  {
    shown: render([plan], [linked], { half: "plan", asking: true }),
    text: "Delete this planned session? 40 min on Mon 21 Dec. Its log of 35 min stays, as unplanned. Keep Delete planned session",
  },
  {
    shown: render([plan], [], { asking: true }),
    text: "Delete this planned session? 40 min on Mon 21 Dec. A log in another week stays, as unplanned. Keep Delete planned session",
  },
])("the question says what goes and what stays: $text", ({ shown, text }) => {
  expect(words(shown)).toBe(text);
});
