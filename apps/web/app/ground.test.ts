import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { attemptDraft, type Draft, type Open } from "../lib/ground";
import { compareWeek, weekResponse } from "../lib/week-record";
import { Ground } from "./ground";

const DAY = "2026-12-14";
const plan = {
  id: "5b1c7f0e-6a51-4d3c-9d6e-0f2b8a7e4c11",
  date: DAY,
  sport: "trail-running",
  sessionType: "Easy run",
  minutes: 40,
  tier: "supporting",
  revision: 1,
};
const second = { ...plan, id: "c3d9e2a4-1f7b-4e8a-b5c6-7d8e9f0a1b22", minutes: 50 };
const log = {
  id: "0d9cdb41-bcf8-4423-846c-32127c86d596",
  date: DAY,
  sport: "trail-running",
  sessionType: "Easy run",
  minutes: 35,
  effort: 3,
  ratings: {},
  revision: 1,
};

type Body = { planned: unknown[]; logged: unknown[] };

function render(
  body: Body,
  open: Open | undefined,
  today = DAY,
  drafts: Record<string, Draft> = {},
) {
  const record = weekResponse.parse(body);
  return renderToStaticMarkup(
    createElement(Ground, {
      days: compareWeek(record),
      logged: record.logged,
      open,
      today,
      saving: false,
      notice: undefined,
      drafts,
      onOpen: () => {},
      onClose: () => {},
      onAdd: () => {},
      onTierChange: () => {},
      onDraft: () => {},
      onLog: async () => undefined,
      onAttempt: async () => undefined,
      onMove: () => {},
      onEdit: () => {},
    }),
  );
}

/** Text in reading order, without the logging card, the choices of the tier and Edit. */
function words(html: string) {
  return html
    .replace(/<form class="log">.*?<\/form>/g, "[card]")
    .replace(/<ul class="tabs.*?<\/ul>/g, "")
    .replace(/<button type="button" class="edit.*?<\/button>/g, "")
    .replace(/<option[^>]*>[^<]*<\/option>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ,/g, ",")
    .trim();
}

test("each of two similar plans shows its own outcome", () => {
  const body = { planned: [plan, second], logged: [{ ...log, plannedSessionId: second.id }] };
  expect(words(render(body, { day: DAY, session: plan.id }))).toBe(
    "Today, Mon 14 1 of 2 Easy run Trail running 40 min planned [card] Add session",
  );
  expect(words(render(body, { day: DAY, session: second.id }))).toBe(
    "Today, Mon 14 2 of 2 Easy run Trail running 50 min planned Logged 35 min Effort 3 of 10 " +
      "Log another attempt Add session",
  );
});

test("the sport of an open Key session has a star", () => {
  const stars = (tier: string) => {
    const body = { planned: [{ ...plan, tier }], logged: [] };
    return render(body, { day: DAY, session: plan.id }).split('class="star"').length - 1;
  };
  expect(["key", "supporting", "optional"].map(stars)).toEqual([1, 0, 0]);
});

test("an unplanned log is marked as unplanned, and states an effort of zero", () => {
  const padel = { ...log, sport: "other", sportName: "Padel", sessionType: "Match", effort: 0 };
  expect(words(render({ planned: [], logged: [padel] }, { day: DAY, session: log.id }))).toBe(
    "Today, Mon 14 Match Padel Unplanned Logged 35 min Effort 0 of 10 Add session",
  );
});

test("a pair logged on another day names that day", () => {
  const late = { ...log, date: "2026-12-15", plannedSessionId: plan.id };
  expect(
    words(render({ planned: [plan], logged: [late] }, { day: DAY, session: plan.id })),
  ).toContain("40 min planned Logged 35 min on Tue 15 Dec Effort 3 of 10");
});

const aborted = { ...log, minutes: 10, effort: 2, plannedSessionId: plan.id };
const redo = {
  ...log,
  id: "9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b10",
  date: "2026-12-16",
  minutes: 40,
  effort: 7,
  ratings: { legs: 0 },
};
const onPlan = { day: DAY, session: plan.id };
/** The logs offered for the plan, and whether each one is pressed. */
const choices = (html: string) =>
  [...html.matchAll(/<button type="button" aria-pressed="(\w+)".*?>(.*?)<\/button>/g)].map(
    ([, pressed, text = ""]) => [text.replace(/<[^>]+>/g, " ").trim(), pressed],
  );

test("a plan with two logs to choose from shows both, and which one is on it", () => {
  const before = render({ planned: [plan], logged: [aborted, redo] }, onPlan);
  expect(choices(before)).toEqual([
    ["10 min, effort 2  Mon 14, on the plan", "true"],
    ["40 min, effort 7  Wed 16, unplanned", "false"],
  ]);
  expect(words(before)).toContain("Log on the plan");
  expect(words(before)).not.toContain("Legs");

  const { plannedSessionId, ...first } = aborted;
  const moved = render({ planned: [plan], logged: [first, { ...redo, plannedSessionId }] }, onPlan);
  expect(choices(moved)).toEqual([
    ["10 min, effort 2  Mon 14, unplanned", "false"],
    ["40 min, effort 7  Wed 16, on the plan", "true"],
  ]);
  expect(words(moved)).toContain("Breathing Unrated Legs 0 Upper body Unrated");
});

test("an unplanned log of another kind is not offered for the plan", () => {
  const strength = { ...redo, sport: "gym", sessionType: "Strength" };
  expect(choices(render({ planned: [plan], logged: [aborted, strength] }, onPlan))).toEqual([]);
});

test("the card of another attempt says what happens to the first log", () => {
  const body = { planned: [plan], logged: [aborted] };
  const { planned, logged } = weekResponse.parse(body);
  if (!planned[0] || !logged[0]) throw new Error("the test built no pair");
  const drafts = { [plan.id]: attemptDraft(planned[0], logged[0], "2026-12-16") };
  const html = render(body, onPlan, "2026-12-16", drafts);
  expect(words(html)).toBe(
    "Mon 14 Easy run Trail running 40 min planned Another attempt. 10 min on Mon 14 stays, " +
      "as unplanned. Cancel [card] Add session",
  );
  expect(html).toMatch(/type="date"[^>]*value="2026-12-16"/);

  // The first log can have been put on another plan since.
  const moved = { planned: [plan, second], logged: [{ ...aborted, plannedSessionId: second.id }] };
  expect(words(render(moved, onPlan, "2026-12-16", drafts))).toContain(
    "Another attempt. Cancel [card]",
  );
});

test("only a planned session offers another attempt", () => {
  const { plannedSessionId: _, ...unplanned } = aborted;
  const html = render({ planned: [], logged: [unplanned] }, { day: DAY, session: log.id });
  expect(words(html)).not.toContain("Log another attempt");
});

test("a log whose plan the week does not list claims nothing about that plan", () => {
  const linked = { ...log, plannedSessionId: "9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b10" };
  const html = render({ planned: [], logged: [linked] }, { day: DAY, session: log.id });
  expect(words(html)).toBe(
    "Today, Mon 14 Easy run Trail running Logged for a plan not shown this week Logged 35 min " +
      "Effort 3 of 10 Add session",
  );
  expect(html).not.toContain("<select");
});

test("ratings show a zero apart from a missing one, and none show when none were given", () => {
  const open = { day: DAY, session: log.id };
  const rated = { ...log, ratings: { breathing: 2, upperBody: 0 } };
  expect(words(render({ planned: [], logged: [rated] }, open))).toContain(
    "Breathing 2 Legs Unrated Upper body 0",
  );
  expect(words(render({ planned: [], logged: [log] }, open))).not.toContain("Breathing");
});

test("a past plan without a log says so and offers the card", () => {
  const html = render({ planned: [plan], logged: [] }, { day: DAY }, "2026-12-16");
  expect(words(html)).toBe(
    "Mon 14 Easy run Trail running 40 min planned No log this week [card] Add session",
  );
});

test("a plan after today offers the card behind a button", () => {
  const html = render({ planned: [plan], logged: [] }, { day: DAY }, "2026-12-12");
  expect(words(html)).toBe("Mon 14 Easy run Trail running 40 min planned Log session Add session");
});

test("the tier belongs to the open plan", () => {
  const body = { planned: [plan, { ...second, tier: "key" }], logged: [] };
  const html = render(body, { day: DAY, session: second.id });
  expect(html.match(/<select/g)).toHaveLength(1);
  expect(html).toContain('aria-label="Tier for Easy run on Mon 14 Dec"');
  expect(html).toContain('<option value="key" selected="">Key</option>');
});

test("a sport the user added keeps its name", () => {
  const padel = { ...plan, sport: "other", sportName: "Padel", sessionType: "Match" };
  expect(words(render({ planned: [padel], logged: [] }, { day: DAY }))).toContain(
    "Match Padel 40 min planned",
  );
});

test("a day with nothing planned or logged says so", () => {
  expect(words(render({ planned: [], logged: [] }, { day: DAY }, "2026-12-16"))).toBe(
    "Mon 14 No sessions Add session",
  );
});

test("an empty today leads to the latest session with no log and the next planned one", () => {
  const week = {
    planned: [
      { ...plan, sessionType: "Core" },
      { ...second, date: "2026-12-15", sessionType: "Strength" },
      { ...plan, id: "a6fbfd17-028b-490e-818a-e15e1295df16", date: "2026-12-18" },
    ],
    logged: [],
  };
  expect(words(render(week, { day: "2026-12-16" }, "2026-12-16"))).toBe(
    "Today, Wed 16 No sessions Strength, Tue 15, no log this week " +
      "Easy run, Fri 18, planned Add session",
  );
});

test("a day with every session logged shows each of them", () => {
  const body = { planned: [plan], logged: [{ ...log, plannedSessionId: plan.id }] };
  expect(words(render(body, { day: DAY }))).toBe(
    "Today, Mon 14 All logged 35 min logged, 40 min planned Easy run 35 of 40 min Effort 3 Add session",
  );
});

test("with nothing open, the week lists the sessions so far that have no log", () => {
  const ahead = { ...second, date: "2026-12-18", sessionType: "Core" };
  const html = render({ planned: [plan, ahead], logged: [] }, undefined, "2026-12-16");
  expect(words(html)).toBe(
    "0 of 2 planned sessions have a log this week Easy run, Mon 14, no log this week Add session",
  );
  expect(html).not.toContain('class="close"');
});

test("an open session offers Edit, planned or logged, and a day or a week does not", () => {
  const edits = (body: Body, open?: Open) =>
    [...render(body, open).matchAll(/class="edit (\w+)" aria-label="Edit session"/g)].map(
      ([, width]) => width,
    );
  const session = { day: DAY, session: plan.id };
  // One for each width of the ground. The stylesheet shows one of them.
  expect(edits({ planned: [plan], logged: [] }, session)).toEqual(["narrow", "wide"]);
  expect(edits({ planned: [], logged: [log] }, { day: DAY, session: log.id })).toHaveLength(2);
  const paired = { planned: [plan], logged: [{ ...log, plannedSessionId: plan.id }] };
  expect(edits(paired, session)).toHaveLength(2);
  expect(edits(paired, { day: DAY })).toEqual([]);
  expect(edits(paired)).toEqual([]);
});
