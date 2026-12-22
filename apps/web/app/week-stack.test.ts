import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { compareWeek, weekResponse } from "../lib/week-record";
import { DayEntries } from "./week-entries";
import { WeekStack } from "./week-stack";

const DAYS = ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"];
const TODAY = "2026-12-22";
const run = { sport: "trail-running", sessionType: "Easy run" };
const past = {
  ...run,
  id: "5b1c7f0e-6a51-4d3c-9d6e-0f2b8a7e4c11",
  date: "2026-12-21",
  minutes: 40,
  tier: "key",
};
const ahead = {
  ...past,
  id: "c3d9e2a4-1f7b-4e8a-b5c6-7d8e9f0a1b22",
  date: "2026-12-23",
  minutes: 30,
};
const log = {
  ...run,
  id: "0d9cdb41-bcf8-4423-846c-32127c86d596",
  date: "2026-12-21",
  minutes: 35,
  effort: 3,
  ratings: {},
};

function render(planned: unknown[], logged: unknown[]) {
  const entries = compareWeek(weekResponse.parse({ planned, logged }));
  return renderToStaticMarkup(createElement(WeekStack, { days: DAYS, today: TODAY, entries }));
}
function names(html: string) {
  return [...html.matchAll(/aria-label="([^"]*)"/g)].map(([, name]) => name).slice(1);
}
function count(html: string, className: string) {
  return html.split(`class="${className}"`).length - 1;
}

test("a layer's link says the session, its minutes, its effort and its sport", () => {
  expect(names(render([past], [{ ...log, plannedSessionId: past.id }]))).toEqual([
    "Easy run, 35 of 40 min, effort 3, Trail running",
  ]);
  expect(names(render([past, ahead], []))).toEqual([
    "Easy run, 40 min, no log this week, Trail running",
    "Easy run, 30 min planned, Trail running",
  ]);
});

test("a plan without a log shows its box and no effort", () => {
  const html = render([past], []);
  expect([count(html, "box-planned"), count(html, "box-logged"), count(html, "ledge")]).toEqual([
    1, 0, 0,
  ]);
});

test("an effort of zero has no ledge and is still named", () => {
  const html = render([], [{ ...log, effort: 0 }]);
  expect(count(html, "ledge")).toBe(0);
  expect(names(html)).toEqual(["Easy run, 35 min, unplanned, effort 0, Trail running"]);
});

test("two Easy runs on one day stay two layers, and each leads to its own entry", () => {
  const second = { ...past, id: ahead.id, minutes: 20 };
  const planned = [past, second];
  const links = [...render(planned, []).matchAll(/href="#(plan-[^"]*)"/g)].map(([, id]) => id);
  expect(links).toEqual([`plan-${past.id}`, `plan-${second.id}`]);

  const list = renderToStaticMarkup(
    createElement(DayEntries, {
      day: past.date,
      entries: compareWeek(weekResponse.parse({ planned, logged: [] })).get(past.date) ?? [],
      saving: false,
      notice: undefined,
      onTierChange: () => {},
      onLog: async () => undefined,
    }),
  );
  for (const id of links) expect(list).toContain(`id="${id}"`);
});

test("a day shows the time logged up to today, and the time planned after today", () => {
  const html = render([past, ahead], [{ ...log, plannedSessionId: past.id }]);
  const times = [...html.matchAll(/<p class="time">(.*?)<\/p>/g)].map(([, time = ""]) =>
    time.replace(/<[^>]+>/g, ""),
  );
  expect(times).toEqual(["35 min logged", "30 min planned"]);
});

test("only today is marked, and an empty day says so", () => {
  const html = render([past], []);
  expect(html.match(/aria-current="date"/g)).toHaveLength(1);
  expect(html).toMatch(/href="#day-2026-12-22" aria-current="date"/);
  expect(html.match(/No sessions/g)).toHaveLength(3);
});
