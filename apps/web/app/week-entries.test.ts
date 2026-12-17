import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { compareWeek, weekResponse } from "../lib/week-record";
import { DayEntries } from "./week-entries";

const plan = {
  id: "5b1c7f0e-6a51-4d3c-9d6e-0f2b8a7e4c11",
  date: "2026-12-14",
  sport: "trail-running",
  sessionType: "Easy run",
  minutes: 40,
  tier: "supporting",
};
const log = {
  id: "0d9cdb41-bcf8-4423-846c-32127c86d596",
  date: "2026-12-14",
  sport: "trail-running",
  sessionType: "Easy run",
  minutes: 35,
  effort: 3,
  ratings: {},
};

function render(body: unknown, date = "2026-12-14") {
  const entries = compareWeek(weekResponse.parse(body)).get(date) ?? [];
  return renderToStaticMarkup(
    createElement(DayEntries, {
      day: date,
      entries,
      saving: false,
      notice: undefined,
      onTierChange: () => {},
    }),
  );
}

function day(body: unknown, date = "2026-12-14") {
  // Text in reading order, so an assertion can say which session a status belongs to.
  return render(body, date)
    .replace(/<option[^>]*>[^<]*<\/option>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

test("each of two similar plans shows its own outcome", () => {
  const second = { ...plan, id: "c3d9e2a4-1f7b-4e8a-b5c6-7d8e9f0a1b22", minutes: 50 };
  const text = day({ planned: [plan, second], logged: [{ ...log, plannedSessionId: second.id }] });
  expect(text).toBe(
    "Easy run Trail running, 40 min planned No log this week " +
      "Easy run Trail running, 50 min planned Logged: 35 min, effort 3",
  );
});

test("an unplanned log is marked as unplanned", () => {
  const padel = { ...log, sport: "other", sportName: "Padel", sessionType: "Match", effort: 0 };
  expect(day({ planned: [], logged: [padel] })).toBe("Match Padel, 35 min, effort 0 Unplanned");
});

test("a pair logged on another day names that day", () => {
  const late = { ...log, date: "2026-12-15", plannedSessionId: plan.id };
  expect(day({ planned: [plan], logged: [late] })).toBe(
    "Easy run Trail running, 40 min planned Logged: 35 min, effort 3, on Tue 15 Dec",
  );
});

test("a log whose plan the week does not list claims nothing about that plan", () => {
  const linked = { ...log, plannedSessionId: "9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b10" };
  expect(day({ planned: [], logged: [linked] })).toBe(
    "Easy run Trail running, 35 min, effort 3 Logged for a plan not shown this week",
  );
});

test("a day with nothing planned or logged says so", () => {
  expect(day({ planned: [], logged: [] })).toBe("No sessions");
});

test("each tier choice is described by its own plan", () => {
  const second = { ...plan, id: "c3d9e2a4-1f7b-4e8a-b5c6-7d8e9f0a1b22" };
  const html = render({ planned: [plan, second], logged: [] });
  for (const { id } of [plan, second]) {
    expect(html).toContain(`id="plan-${id}"`);
    expect(html).toMatch(new RegExp(`<select[^>]*aria-describedby="plan-${id}"`));
  }
});
