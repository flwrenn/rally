import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { editingOf, enterField, type Landing, landingOf } from "../lib/editing";
import { emptySession, type NewSession, type Open, type Unsaved } from "../lib/ground";
import { weekOf } from "../lib/week";
import { compareWeek, weekResponse } from "../lib/week-record";
import { WeekStack } from "./week-stack";

const DAYS = ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"];
const TODAY = "2026-12-22";
const run = { sport: "trail-running", sessionType: "Easy run" };
const past = {
  ...run,
  id: "5b1c7f0e-6a51-4d3c-9d6e-0f2b8a7e4c11",
  date: "2026-12-21",
  minutes: 40,
  tier: "supporting",
  revision: 1,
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
  revision: 1,
};

type Shown = {
  open?: Open;
  adding?: NewSession;
  editing?: Landing;
  unsaved?: Record<string, Unsaved>;
};

function render(planned: unknown[], logged: unknown[], shown: Shown = {}) {
  const { open, adding, editing, unsaved = {} } = shown;
  return renderToStaticMarkup(
    createElement(WeekStack, {
      days: DAYS,
      today: TODAY,
      entries: compareWeek(weekResponse.parse({ planned, logged })),
      open,
      adding,
      editing,
      unsavedOf: (plan) => unsaved[plan.id],
      onDay: () => {},
      onSession: () => {},
    }),
  );
}
function names(html: string) {
  return [...html.matchAll(/aria-label="([^"]*)"/g)].map(([, name]) => name).slice(1);
}
function count(html: string, className: string) {
  return html.split(`class="${className}"`).length - 1;
}

test("a layer's button says the session, its minutes, its effort and its sport", () => {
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

test("of two Easy runs on one day, only the open one is marked", () => {
  const second = { ...past, id: ahead.id, minutes: 20 };
  const layers = (open: Open) =>
    [
      ...render([past, second], [], { open }).matchAll(
        /<button type="button"( aria-current="true")? aria-label="([^"]*)"/g,
      ),
    ].map(([, current, name]) => [name, current !== undefined]);
  expect(layers({ day: past.date, session: second.id })).toEqual([
    ["Easy run, 40 min, no log this week, Trail running", false],
    ["Easy run, 20 min, no log this week, Trail running", true],
  ]);
});

test("a planned session that is Key has a star on its sport, with a log and without", () => {
  const key = { ...past, tier: "key" };
  const linked = { ...log, plannedSessionId: past.id };
  for (const logs of [[], [linked]]) {
    const html = render([key], logs);
    expect([count(html, "sport-icon"), count(html, "star")]).toEqual([1, 1]);
    expect(names(html)[0]).toMatch(/, Trail running, key session$/);
  }
  for (const [plans, logs] of [
    [[past], []],
    [[past], [linked]],
    [[{ ...past, tier: "optional" }], []],
    [[], [log]],
    // Its plan is in another week, which says whether it is Key.
    [[], [linked]],
  ]) {
    const html = render(plans ?? [], logs ?? []);
    expect([count(html, "sport-icon"), count(html, "star")]).toEqual([1, 0]);
    expect(names(html)[0]).not.toContain("key session");
  }
});

test("only the open day is expanded", () => {
  const expanded = (open?: Open) =>
    [
      ...render([past], [], open && { open }).matchAll(/id="date-([^"]*)" aria-expanded="true"/g),
    ].map(([, day]) => day);
  expect(expanded()).toEqual([]);
  expect(expanded({ day: "2026-12-24" })).toEqual(["2026-12-24"]);
});

test("minutes and effort that are not saved look and read differently from a log", () => {
  const html = render([past], [], { unsaved: { [past.id]: { minutes: 45, effort: 7 } } });
  expect([count(html, "box-unsaved"), count(html, "ledge unsaved")]).toEqual([1, 1]);
  expect([count(html, "box-logged"), count(html, "ledge")]).toEqual([0, 0]);
  expect(names(html)).toEqual([
    "Easy run, 40 min, no log this week, Trail running, entered, not saved",
  ]);
});

test("another attempt is drawn beside the log that is saved, and both keep their size", () => {
  const html = render([past], [{ ...log, plannedSessionId: past.id }], {
    unsaved: { [past.id]: { minutes: 90, effort: 7 } },
  });
  const drawn = [
    ...html.matchAll(
      /class="(box-\w+|ledge[ \w]*)" style="--logged-minutes:(\d+);--effort:(\d+)"/g,
    ),
  ].map(([, name, minutes, effort]) => [name, Number(minutes), Number(effort)]);
  expect(drawn).toEqual([
    ["box-unsaved", 90, 0],
    ["ledge unsaved", 90, 7],
    ["box-logged", 35, 0],
    ["ledge", 35, 3],
  ]);
  // The layer itself is as tall as the longest of the three.
  expect(html).toContain('class="layer" style="--planned-minutes:40;--logged-minutes:90"');
  expect(names(html)).toEqual([
    "Easy run, 35 of 40 min, effort 3, Trail running, another attempt entered, not saved",
  ]);
});

test("the saved log never hides an attempt", () => {
  const boxes = (minutes: number) =>
    [
      ...render([past], [{ ...log, plannedSessionId: past.id }], {
        unsaved: { [past.id]: { minutes, effort: 7 } },
      }).matchAll(/class="(box-logged|box-unsaved)"/g),
    ].map(([, name]) => name);
  expect(boxes(20)).toEqual(["box-logged", "box-unsaved"]);
  expect(boxes(log.minutes)).toEqual(["box-logged", "box-unsaved"]);
});

test("a long attempt makes room for itself on its day", () => {
  const html = render([past], [{ ...log, plannedSessionId: past.id }], {
    unsaved: { [past.id]: { minutes: 300, effort: 0 } },
  });
  expect(html).toContain("--tallest:300");
});

test("a new session is drawn on its day once it has minutes", () => {
  const adding = { ...emptySession("2026-12-24", TODAY), ...run };
  expect(count(render([], [], { adding }), "layer preview")).toBe(0);
  const html = render([], [], { adding: { ...adding, minutes: "45" } });
  expect(count(html, "layer preview")).toBe(1);
  expect(html.match(/No sessions/g)).toHaveLength(3);
});

test("a new session is drawn as the kind it will be", () => {
  const draft = { ...emptySession(TODAY, TODAY), ...run, minutes: "55", effort: "8" };
  const marks = (html: string) =>
    ["box-planned", "box-logged", "ledge unsaved"].map((name) => count(html, name));
  const logged = render([], [], { adding: draft });
  expect(marks(logged)).toEqual([0, 1, 1]);
  expect(logged).toContain("--planned-minutes:0;--logged-minutes:55;--effort:8");
  expect(logged.replace(/<[^>]+>/g, "")).toContain("Easy run55 min, unplanned");

  const planned = render([], [], { adding: { ...draft, kind: "plan" } });
  expect(marks(planned)).toEqual([1, 0, 0]);
  expect([count(planned, "sport-icon"), count(planned, "star")]).toEqual([1, 0]);
  const key = { ...draft, tier: "key" };
  expect(count(render([], [], { adding: { ...key, kind: "plan" } }), "star")).toBe(1);
  // A log has no tier, whatever was chosen before the switch. No sport is chosen at first.
  expect(count(render([], [], { adding: key }), "star")).toBe(0);
  expect(count(render([], [], { adding: { ...key, sport: "" } }), "sport-icon")).toBe(0);
  expect(planned).toContain("--planned-minutes:55;--logged-minutes:0;--effort:0");
});

/** The week while the open pair is changed on the Edit form. */
function renderChanged(change: Partial<NewSession>, half: "plan" | "log" = "log") {
  const linked = { ...log, plannedSessionId: past.id };
  const record = weekResponse.parse({ planned: [past], logged: half === "log" ? [linked] : [] });
  const [entry] = [...compareWeek(record).values()].flat();
  if (entry === undefined) throw new Error("the test built no session");
  let editing = editingOf(entry);
  for (const [field, value] of Object.entries(change)) {
    editing = enterField(editing, field as "minutes", `${value}`);
  }
  return render(record.planned, record.logged, {
    open: { day: past.date, session: past.id },
    editing: landingOf(editing, { days: weekOf(past.date).days, ...record }),
  });
}

test("a changed effort takes the place of the saved ledge, so a lower one shows", () => {
  const html = renderChanged({ effort: "1" });
  expect([count(html, "ledge"), count(html, "ledge unsaved")]).toEqual([0, 1]);
  expect([count(html, "box-logged"), count(html, "box-unsaved")]).toEqual([1, 1]);
  expect(names(html)).toEqual([
    "Easy run, 35 of 40 min, effort 3, Trail running, changed, not saved",
  ]);
  expect(count(renderChanged({}), "ledge")).toBe(1);
});

test("a planned session that moves is drawn on both days until it is saved", () => {
  const html = renderChanged({ date: "2026-12-24" }, "plan");
  expect(count(html, "layer preview")).toBe(1);
  expect(names(html)).toEqual(["Easy run, 40 min, no log this week, Trail running"]);
  expect(html).toContain('id="date-2026-12-24" aria-expanded="true"');
  expect(html).toContain("Go to Edit session");
  expect(html).not.toContain("Go to Easy run");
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
  expect(html).toMatch(/id="date-2026-12-22" aria-expanded="false" aria-current="date"/);
  expect(html.match(/No sessions/g)).toHaveLength(3);
});
