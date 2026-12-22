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
      onLog: async () => undefined,
    }),
  );
}

function words(html: string) {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function day(body: unknown, date = "2026-12-14") {
  // Text in reading order, so an assertion can say which session a status belongs to.
  // The logging card of a plan without a log has its own tests below.
  return words(
    render(body, date)
      .replace(/<details class="log">.*?<\/form><\/details>/g, "")
      .replace(/<option[^>]*>[^<]*<\/option>/g, ""),
  );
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

test("a plan without a log offers a card that shows the plan it carries out", () => {
  const strength = {
    ...plan,
    id: "a6fbfd17-028b-490e-818a-e15e1295df16",
    date: "2026-12-16",
    sport: "gym",
    sessionType: "Strength",
    minutes: 45,
    tier: "optional",
  };
  const html = render({ planned: [strength], logged: [] }, "2026-12-16");
  const cards = html.match(/<details class="log">.*?<\/form><\/details>/g) ?? [];
  expect(cards).toHaveLength(1);
  expect(words(cards[0] ?? "")).toBe(
    "Log session Sport Gym Session type Strength Plan Linked, Wed 16 Dec, 45 min planned " +
      "Minutes Effort, 0 to 10 Date Body-area ratings, optional, 0 to 10 " +
      "How hard were you breathing? How hard did your legs work? " +
      "How hard did your upper body work? Save log",
  );
});

test("a card names a sport the user added", () => {
  const padel = { ...plan, sport: "other", sportName: "Padel", sessionType: "Match" };
  expect(render({ planned: [padel], logged: [] })).toMatch(/<dt>Sport<\/dt><dd>Padel<\/dd>/);
});

test("only a plan without a log offers a card", () => {
  const second = { ...plan, id: "c3d9e2a4-1f7b-4e8a-b5c6-7d8e9f0a1b22" };
  const elsewhere = { ...log, plannedSessionId: "9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b10" };
  const html = render({
    planned: [plan, second],
    logged: [{ ...log, plannedSessionId: plan.id }, log, elsewhere],
  });
  expect(html.match(/<details class="log">/g)).toHaveLength(1);
  expect(html.indexOf('<details class="log">')).toBeGreaterThan(html.indexOf(`plan-${second.id}`));
});
