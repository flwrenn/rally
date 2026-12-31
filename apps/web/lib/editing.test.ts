import { expect, test } from "vitest";
import {
  confirmed,
  editingOf,
  enterField,
  followed,
  isChanged,
  landingOf,
  rebased,
  refreshed,
  switchTo,
} from "./editing";
import type { SessionField } from "./ground";
import { compareWeek, weekResponse } from "./week-record";

const PLAN = "5b1c7f0e-6a51-4d3c-9d6e-0f2b8a7e4c11";
const LOG = "0d9cdb41-bcf8-4423-846c-32127c86d596";
const [MON, TUE, THU] = ["2026-12-21", "2026-12-22", "2026-12-24"];
const run = { sport: "trail-running", sessionType: "Easy run", date: MON, revision: 1 };
const plan = { ...run, id: PLAN, minutes: 40, tier: "supporting" };
const log = { ...run, id: LOG, minutes: 35, effort: 8, ratings: { breathing: 0 } };
const linked = { ...log, plannedSessionId: PLAN };

function open(planned: unknown[], logged: unknown[]) {
  const [entry] = [...compareWeek(weekResponse.parse({ planned, logged })).values()].flat();
  if (entry === undefined) throw new Error("the test built no session");
  return editingOf(entry);
}
function enter(editing: ReturnType<typeof open>, fields: Partial<Record<SessionField, string>>) {
  return (Object.entries(fields) as [SessionField, string][]).reduce(
    (form, [field, value]) => enterField(form, field, value),
    editing,
  );
}
/** Where a week draws the form. Without lists, it is the week that the form was opened in. */
function landing(editing: ReturnType<typeof open>, planned?: unknown[], logged: unknown[] = []) {
  const own = { planned: [] as unknown[], logged: [] as unknown[] };
  for (const half of [editing.half, editing.other]) {
    if (half) own[half.kind === "plan" ? "planned" : "logged"].push(half.was);
  }
  const week = weekResponse.parse(planned ? { planned, logged } : own);
  return landingOf(editing, { days: [MON, TUE, THU], ...week });
}

test("a pair opens on its log, and the switch goes to the planned half and back", () => {
  const pair = open([plan], [linked]);
  expect([pair.half.kind, pair.other?.kind]).toEqual(["log", "plan"]);
  const planned = switchTo(pair, "plan");
  expect([planned.half.kind, planned.other?.kind]).toEqual(["plan", "log"]);
  expect(switchTo(planned, "log")).toEqual(pair);
  expect(switchTo(pair, "log")).toBe(pair);
});

test("a session with one half has nothing to switch to", () => {
  for (const [editing, kind] of [
    [open([plan], []), "plan"],
    [open([], [log]), "log"],
    [open([], [linked]), "log"],
  ] as const) {
    expect([editing.half.kind, editing.other]).toEqual([kind, undefined]);
  }
});

test("the form holds what is stored, with a zero apart from a blank rating", () => {
  expect(open([plan], [linked]).half.draft).toMatchObject({
    date: MON,
    minutes: "35",
    effort: "8",
    breathing: "0",
    legs: "",
    upperBody: "",
  });
  expect(open([plan], []).half.draft).toMatchObject({ minutes: "40", tier: "supporting" });
});

test("a half is changed while it holds another value than the one that is stored", () => {
  const pair = open([plan], [linked]);
  expect(isChanged(pair.half)).toBe(false);
  expect(isChanged(enter(pair, { effort: "3" }).half)).toBe(true);
  expect(isChanged(enter(pair, { breathing: "" }).half)).toBe(true);
  expect(isChanged(enter(enter(pair, { effort: "3" }), { effort: "8" }).half)).toBe(false);
});

test("spaces and the name of a sport that was left are no change", () => {
  const { half } = open([], [log]);
  const editing = { half, other: undefined, asking: false, stale: false };
  expect(isChanged(enter(editing, { sessionType: " Easy  run " }).half)).toBe(false);
  const left = enter(editing, { sport: "other", sportName: "Padel" });
  expect(isChanged(left.half)).toBe(true);
  expect(isChanged(enter(left, { sport: "trail-running" }).half)).toBe(false);
});

test("an entry that was set back to the old value is kept when the record has another one", () => {
  const { half } = enter(enter(open([], [log]), { effort: "3" }), { effort: "8" });
  const [stored] = weekResponse.parse({
    planned: [],
    logged: [{ ...log, effort: 3, revision: 2 }],
  }).logged;
  if (stored === undefined) throw new Error("the test built no log");
  const now = rebased(half, stored);
  expect(now.draft.effort).toBe("8");
  expect(isChanged(now)).toBe(true);
});

test("entries stay with their half when the switch is used", () => {
  const changed = switchTo(enter(open([plan], [linked]), { effort: "3" }), "plan");
  expect(isChanged(changed.half)).toBe(false);
  expect(changed.other?.draft.effort).toBe("3");
});

test("a half that was changed elsewhere keeps what was entered, and takes the rest", () => {
  const { half } = enter(open([], [log]), { effort: "3" });
  const [stored] = weekResponse.parse({
    planned: [],
    logged: [{ ...log, effort: 5, minutes: 50, ratings: {}, revision: 2 }],
  }).logged;
  if (stored === undefined) throw new Error("the test built no log");
  const now = rebased(half, stored);
  expect(now.was).toBe(stored);
  expect(now.draft).toMatchObject({ effort: "3", minutes: "50", breathing: "" });
});

test("a sport and its name stay together when the session was changed elsewhere", () => {
  const padel = { ...log, sport: "other", sportName: "Padel" };
  const gym = { ...log, sport: "gym", revision: 2 };
  const { half } = enter(open([], [padel]), { sportName: "Squash" });
  const [stored] = weekResponse.parse({ planned: [], logged: [gym] }).logged;
  if (stored === undefined) throw new Error("the test built no log");
  expect(rebased(half, stored).draft).toMatchObject({ sport: "other", sportName: "Squash" });
  expect(rebased(open([], [padel]).half, stored).draft).toMatchObject({
    sport: "gym",
    sportName: "",
  });
});

test("a half follows its own session in a week, and no other one", () => {
  const { half } = enter(open([], [log]), { effort: "3" });
  const { planned, logged } = weekResponse.parse({
    planned: [{ ...plan, id: "c3d9e2a4-1f7b-4e8a-b5c6-7d8e9f0a1b22" }],
    logged: [
      { ...log, id: "a6fbfd17-028b-490e-818a-e15e1295df16", minutes: 55 },
      { ...log, sessionType: "Recovery", revision: 2 },
    ],
  });
  expect(followed(half, [...planned, ...logged])).toMatchObject({
    was: { id: LOG, revision: 2 },
    draft: { sessionType: "Recovery", minutes: "35", effort: "3" },
  });
  expect(followed(half, [...planned, ...logged.slice(0, 1)])).toBe(half);
});

test("the form keeps to what belongs together once its session was changed elsewhere", () => {
  const other = { ...log, id: "a6fbfd17-028b-490e-818a-e15e1295df16", minutes: 55 };
  const replaced = weekResponse.parse({
    planned: [plan],
    logged: [
      { ...log, revision: 2 },
      { ...other, plannedSessionId: PLAN },
    ],
  });
  const pair = open([plan], [linked]);
  // The log is not on the plan any more, so the plan is no half of it.
  expect(refreshed(pair, replaced)).toMatchObject({
    half: { was: { id: LOG, revision: 2 } },
    other: undefined,
  });
  expect(refreshed(switchTo(pair, "plan"), replaced)).toMatchObject({
    half: { was: { id: PLAN } },
    other: { was: { id: other.id, minutes: 55 } },
  });
  expect(refreshed(pair, { planned: [], logged: [] })).toEqual(pair);
  // A half with entries stays until they are saved or dropped.
  const changed = switchTo(enter(pair, { effort: "3" }), "plan");
  expect(refreshed(changed, replaced).other).toMatchObject({
    was: { id: LOG, revision: 2 },
    draft: { effort: "3" },
  });
});

test("the hidden half keeps an entry that the record took, until another log is on the plan", () => {
  const week = (more: object) =>
    weekResponse.parse({ planned: [plan], logged: [{ ...linked, ...more }] });
  const entered = switchTo(enter(open([plan], [linked]), { effort: "3" }), "plan");
  // Another client saves the same effort, and later another one.
  const same = refreshed(entered, week({ effort: 3, revision: 2 }));
  expect(refreshed(same, week({ effort: 4, revision: 3 })).other).toMatchObject({
    was: { effort: 4, revision: 3 },
    draft: { effort: "3" },
  });
  const other = { id: "a6fbfd17-028b-490e-818a-e15e1295df16", effort: 4 };
  expect(refreshed(same, week(other)).other).toMatchObject({ draft: { effort: "4" } });
});

test("a change is drawn on its own layer while the session stays on its day", () => {
  const pair = open([plan], [linked]);
  expect(landing(pair)).toEqual({ day: MON, session: PLAN });
  expect(landing(enter(pair, { minutes: "50", effort: "3" }))).toEqual({
    day: MON,
    session: PLAN,
    unsaved: { minutes: 50, effort: 3, of: "log" },
  });
  expect(landing(enter(switchTo(pair, "plan"), { minutes: "50" }))).toEqual({
    day: MON,
    session: PLAN,
    unsaved: { minutes: 50, effort: 0, of: "plan" },
  });
});

test("a session that moves is drawn on its new day, and a log on a plan stays with the plan", () => {
  const moved = enter(open([], [log]), { date: THU });
  expect(landing(moved)).toEqual({
    day: THU,
    session: LOG,
    preview: { draft: moved.half.draft },
  });
  const planned = enter(switchTo(open([plan], [linked]), "plan"), { date: THU });
  expect(landing(planned)).toMatchObject({ day: THU, preview: { draft: { kind: "plan" } } });
  expect(landing(enter(open([plan], [linked]), { date: TUE }))).toEqual({
    day: TUE,
    session: PLAN,
    unsaved: { minutes: 35, effort: 8, of: "log" },
  });
  // Its plan is in another week, so it moves by itself and is not called unplanned.
  expect(landing(enter(open([], [linked]), { date: THU })).preview?.note).toBe(
    "plan not shown this week",
  );
});

test("a changed log that left its plan is drawn on itself, and the plan on the plan", () => {
  const week = weekResponse.parse({
    planned: [{ ...plan, revision: 2 }],
    logged: [
      { ...log, revision: 2 },
      { ...linked, id: "a6fbfd17-028b-490e-818a-e15e1295df16" },
    ],
  });
  const entered = switchTo(enter(open([plan], [linked]), { effort: "3" }), "plan");
  const apart = refreshed(entered, week);
  expect(landing(apart)).toEqual({
    day: MON,
    session: LOG,
    unsaved: { minutes: 35, effort: 3, of: "log" },
  });
  expect(landing(enter(apart, { minutes: "50" }))).toMatchObject({
    session: PLAN,
    unsaved: { minutes: 50, of: "plan" },
  });
  expect(landing(enter(switchTo(apart, "log"), { date: THU }))).toMatchObject({
    session: LOG,
    preview: { draft: { date: THU } },
  });
});

test("a changed log is drawn on the plan of the week that has it, unless it leaves the week", () => {
  const now = { ...log, plannedSessionId: "c3d9e2a4-1f7b-4e8a-b5c6-7d8e9f0a1b22", revision: 2 };
  const second = { ...plan, id: now.plannedSessionId, date: TUE, sessionType: "Recovery" };
  const planned = [{ ...plan, revision: 2 }, second];
  const entered = switchTo(enter(open([plan], [linked]), { date: THU }), "plan");
  const apart = refreshed(entered, weekResponse.parse({ planned, logged: [now] }));
  const onSecond = {
    day: MON,
    session: second.id,
    unsaved: { minutes: 35, effort: 8, of: "log" },
  };
  expect(landing(apart, planned, [now])).toEqual(onSecond);
  // The form can be older than the week, which was read again on the way back to it.
  expect(landing(entered, planned, [now])).toEqual(onSecond);
  // The week lists the plan and not the log, whose new date is in it.
  expect(landing(apart, planned)).toEqual(onSecond);
  const later = enter(switchTo(apart, "log"), { date: "2026-12-29" });
  expect(landing(later, planned)).toMatchObject({ session: LOG, preview: {} });
});

test("a log on a plan is drawn on its new day in a week without that plan", () => {
  const moved = enter(open([plan], [linked]), { date: THU });
  expect(landing(moved, [])).toEqual({
    day: THU,
    session: LOG,
    preview: { draft: moved.half.draft, note: "plan not shown this week" },
  });
});

test("an unplanned log that another client put on a plan is drawn there", () => {
  const entered = enter(open([], [log]), { effort: "3" });
  expect(landing(entered, [plan], [linked])).toMatchObject({
    session: PLAN,
    unsaved: { effort: 3, of: "log" },
  });
});

test("after a lost answer, an entry of the old value counts until the record is known", () => {
  const entered = enter(open([plan], [linked]), { effort: "8" });
  expect(isChanged(entered.half)).toBe(false);
  const unsure = { ...entered, half: { ...entered.half, unsure: true } };
  expect(isChanged(unsure.half)).toBe(true);
  expect(isChanged({ ...open([plan], [linked]).half, unsure: true })).toBe(false);

  // Neither a week without the log nor a change of the plan drops it.
  const hidden = switchTo(unsure, "plan");
  const without = weekResponse.parse({ planned: [{ ...plan, revision: 2 }], logged: [] });
  expect(refreshed(hidden, without).other).toMatchObject({ unsure: true, draft: { effort: "8" } });
  const known = (effort: number) =>
    refreshed(
      hidden,
      weekResponse.parse({ planned: [plan], logged: [{ ...linked, effort, revision: 2 }] }),
    ).other;
  expect([known(8), known(3)].map((half) => half && isChanged(half))).toEqual([false, true]);

  // A week that lists the log as it was settles it too. One with another revision does not.
  const read = (revision: number) =>
    confirmed(hidden, weekResponse.parse({ planned: [plan], logged: [{ ...linked, revision }] }));
  expect([read(1), read(2)].map(({ other }) => other?.unsure)).toEqual([false, true]);
  expect(confirmed(hidden, without).other?.unsure).toBe(true);
});

test("a changed log that left the week does not mark the one that took its place", () => {
  const entered = enter(open([plan], [linked]), { effort: "3" });
  const other = { ...linked, id: "a6fbfd17-028b-490e-818a-e15e1295df16", minutes: 25 };
  expect(landing(entered, [plan], [other])).toEqual({
    day: MON,
    session: LOG,
    preview: { draft: entered.half.draft },
  });
});

test("a half follows its own kind when a log has the id of its plan", () => {
  const twin = { ...linked, id: PLAN };
  const week = weekResponse.parse({
    planned: [{ ...plan, revision: 2 }],
    logged: [{ ...twin, minutes: 33, revision: 2 }],
  });
  expect(refreshed(open([plan], [twin]), week)).toMatchObject({
    half: { kind: "log", was: { minutes: 33 } },
    other: { kind: "plan", was: { minutes: 40, revision: 2 } },
  });
});

test("a change in the half that is hidden is still drawn", () => {
  const changed = switchTo(enter(open([plan], [linked]), { effort: "3" }), "plan");
  expect(landing(changed).unsaved).toEqual({ minutes: 35, effort: 3, of: "log" });
});
