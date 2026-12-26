import { expect, test } from "vitest";
import {
  attemptDraft,
  choose,
  draftOn,
  drawnMinutes,
  emptyDraft,
  emptySession,
  enter,
  enterLog,
  firstDraft,
  idOf,
  logsFor,
  placeOf,
  settleDrafts,
  typesIn,
  unlogged,
  unsavedIn,
  viewOf,
} from "./ground";
import { compareWeek, weekResponse } from "./week-record";

const WED = "2026-12-23";
const ids = [
  "5b1c7f0e-6a51-4d3c-9d6e-0f2b8a7e4c11",
  "c3d9e2a4-1f7b-4e8a-b5c6-7d8e9f0a1b22",
  "a6fbfd17-028b-490e-818a-e15e1295df16",
] as const;
const LOG = "0d9cdb41-bcf8-4423-846c-32127c86d596";
const base = { sport: "gym", sessionType: "Core" };
const plan = (id: string, date = WED) => ({
  ...base,
  id,
  date,
  minutes: 20,
  tier: "key",
  revision: 1,
});
const log = (plannedSessionId?: string) => ({
  ...base,
  id: LOG,
  date: WED,
  minutes: 15,
  effort: 4,
  ratings: {},
  plannedSessionId,
  revision: 1,
});
const week = (planned: unknown[], logged: unknown[] = []) =>
  compareWeek(weekResponse.parse({ planned, logged }));

function sessionIn(view: ReturnType<typeof viewOf>) {
  if (view.kind !== "session") throw new Error(`expected a session, got ${view.kind}`);
  return [idOf(view.entry), view.index];
}

test("a day opens on its first session with no log", () => {
  const days = week([plan(ids[0]), plan(ids[1])], [log(ids[0])]);
  expect(sessionIn(viewOf(days, { day: WED }))).toEqual([ids[1], 1]);
});

test("a session that was asked for opens, and stays open once it is logged", () => {
  const open = { day: WED, session: ids[0] };
  const planned = [plan(ids[0]), plan(ids[1])];
  expect(sessionIn(viewOf(week(planned), open))).toEqual([ids[0], 0]);
  expect(sessionIn(viewOf(week(planned, [log(ids[0])]), open))).toEqual([ids[0], 0]);
});

test("a day with every session logged, or with none, opens as a day", () => {
  expect(viewOf(week([plan(ids[0])], [log(ids[0])]), { day: WED })).toMatchObject({
    kind: "day",
    entries: [{ log: { id: LOG } }],
  });
  expect(viewOf(week([plan(ids[0])]), { day: "2026-12-24" })).toEqual({ kind: "day", entries: [] });
});

test("a log that was put on a plan opens on the day of that plan", () => {
  const record = weekResponse.parse({
    planned: [plan(ids[0], "2026-12-22"), plan(ids[1])],
    logged: [log(ids[0])],
  });
  const open = placeOf({ day: WED, session: LOG }, record);
  expect(open).toEqual({ day: "2026-12-22", session: ids[0] });
  expect(sessionIn(viewOf(compareWeek(record), open))).toEqual([ids[0], 0]);

  const unplanned = weekResponse.parse({ planned: [plan(ids[0])], logged: [log()] });
  for (const same of [undefined, { day: WED }, { day: WED, session: LOG }]) {
    expect(placeOf(same, unplanned)).toBe(same);
  }
});

test("the week shows when nothing is open", () => {
  expect(viewOf(week([plan(ids[0])]), undefined)).toEqual({ kind: "week" });
});

test("sessions with no log are listed by day", () => {
  const days = week(
    [plan(ids[2], "2026-12-25"), plan(ids[0], "2026-12-21"), plan(ids[1])],
    [log(ids[1])],
  );
  expect(unlogged(days).map(({ id }) => id)).toEqual([ids[0], ids[2]]);
});

const [core] = weekResponse.parse({ planned: [plan(ids[0])], logged: [] }).planned;
if (core === undefined) throw new Error("the test built no plan");
const [onPlan, spare] = weekResponse.parse({
  planned: [],
  logged: [log(core.id), { ...log(), id: ids[1] }],
}).logged;
if (onPlan === undefined || spare === undefined) throw new Error("the test built no logs");

test("an untouched card has nothing unsaved", () => {
  expect(unsavedIn(undefined, core)).toBeUndefined();
  expect(unsavedIn(emptyDraft(core), core)).toBeUndefined();
});

test("another attempt starts like the card, dated today, and is drawn at once", () => {
  const { fields, first } = attemptDraft(core, onPlan, WED);
  expect(fields).toEqual({ ...emptyDraft(core), date: WED });
  expect(first).toBe(onPlan);
  expect(unsavedIn(fields, core, true)).toEqual({ minutes: 20, effort: 0 });
});

test("the card of a first log is over once the plan has a log", () => {
  const drafts = {
    [core.id]: enterLog(firstDraft(core, ids[2]), { ...emptyDraft(core), effort: "4" }),
  };
  expect(settleDrafts(drafts, [])).toEqual({ open: drafts, saved: [] });
  expect(settleDrafts(drafts, [{ ...onPlan, minutes: 20 }])).toEqual({ open: {}, saved: [] });
  expect(settleDrafts(drafts, [onPlan])).toEqual({
    open: {},
    saved: [{ log: onPlan, changed: true }],
  });
  const untouched = { [core.id]: firstDraft(core, ids[2]) };
  expect(settleDrafts(untouched, [onPlan])).toEqual({ open: {}, saved: [] });
});

test("a first log is saved once its id is listed, wherever the plan has moved since", () => {
  const fields = { ...emptyDraft(core), minutes: "15", effort: "4" };
  const draft = enterLog(firstDraft(core, spare.id), fields);
  expect(settleDrafts({ [core.id]: draft }, [onPlan, spare])).toEqual({
    open: {},
    saved: [{ log: spare, changed: false }],
  });
});

test("a card follows its plan where nothing was entered", () => {
  const plan = { ...core, minutes: 45, date: "2026-12-25" };
  const card = enterLog(firstDraft(core, ids[2]), { ...emptyDraft(core), effort: "4" });
  expect(draftOn(plan, card)).toMatchObject({ plan, fields: { ...emptyDraft(plan), effort: "4" } });
  expect(settleDrafts({ [core.id]: card }, [], [plan]).open[core.id]?.fields.minutes).toBe("45");
  // Another attempt is dated on the day it is done, whatever day the plan is on.
  const again = attemptDraft(core, onPlan, core.date);
  expect(draftOn(plan, again).fields).toMatchObject({ minutes: "45", date: core.date });
});

test("what was entered stays, also when the plan has the same value for a while", () => {
  const start = firstDraft(core, ids[2]);
  const entered = { ...start.fields, minutes: "45", date: "2026-12-25" };
  const same = { ...core, minutes: 45, date: "2026-12-25" };
  const card = draftOn(same, enterLog(start, entered));
  expect(draftOn({ ...core, minutes: 60, date: "2026-12-26" }, card).fields).toEqual(entered);
});

const blank = attemptDraft(core, onPlan, "2026-12-24");
const entered = { ...blank, fields: { ...blank.fields, effort: "7" } };
const [saved] = weekResponse.parse({
  planned: [],
  logged: [{ ...log(), id: blank.id, date: "2026-12-24", minutes: 20, effort: 7 }],
}).logged;
if (saved === undefined) throw new Error("the test built no log");

test.each([
  { change: {}, changed: false },
  { change: { legs: "0" }, changed: true },
  { change: { minutes: "25" }, changed: true },
])("an attempt is saved once its log is listed, on the plan or not: %j", ({ change, changed }) => {
  const draft = { ...entered, fields: { ...entered.fields, ...change } };
  expect(settleDrafts({ [core.id]: draft }, [onPlan, saved])).toEqual({
    open: {},
    saved: [{ log: saved, changed }],
  });
});

test("an attempt that is not listed stays open and takes the place of the log on the plan", () => {
  const drafts = { [core.id]: entered };
  expect(settleDrafts(drafts, [onPlan])).toEqual({ open: drafts, saved: [] });
  expect(settleDrafts(drafts, [])).toEqual({ open: drafts, saved: [] });
  // A log with the same values is another log.
  const other = { ...saved, id: spare.id, plannedSessionId: core.id };
  expect(settleDrafts(drafts, [other])).toEqual({
    open: { [core.id]: { ...entered, first: other } },
    saved: [],
  });
});

test("a plan can take its own log and the unplanned ones of its kind, by date", () => {
  const [linked, later, earlier] = [LOG, ids[1], ids[2]];
  const { logged } = weekResponse.parse({
    planned: [],
    logged: [
      log(core.id),
      { ...log(), id: later, date: "2026-12-24" },
      { ...log(), id: earlier, date: "2026-12-22" },
      {
        ...log("9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b10"),
        id: "3e1c5a0e-9d0b-4a55-8a35-0c8f3a1d7e01",
      },
      { ...log(), id: "3e1c5a0e-9d0b-4a55-8a35-0c8f3a1d7e02", sessionType: "Strength" },
      { ...log(), id: "3e1c5a0e-9d0b-4a55-8a35-0c8f3a1d7e03", sport: "other", sportName: "Yoga" },
    ],
  });
  expect(logsFor(core, logged).map(({ id }) => id)).toEqual([earlier, linked, later]);
});

test("a chosen effort is unsaved, and zero counts as chosen", () => {
  expect(unsavedIn({ ...emptyDraft(core), effort: "0" }, core)).toEqual({ minutes: 20, effort: 0 });
});

test("changed minutes are unsaved before an effort is chosen", () => {
  expect(unsavedIn({ ...emptyDraft(core), minutes: "35" }, core)).toEqual({
    minutes: 35,
    effort: 0,
  });
});

test("a plan longer than the tallest draft keeps its own height", () => {
  const long = { ...core, minutes: 780 };
  const drawn = (minutes: string) => unsavedIn({ ...emptyDraft(long), minutes, effort: "5" }, long);
  expect(drawn("780")?.minutes).toBe(780);
  expect(drawn("7800")?.minutes).toBe(780);
});

test.each([{ date: "2026-12-24" }, { legs: "0" }])("%j alone is unsaved", (entered) => {
  expect(unsavedIn({ ...emptyDraft(core), ...entered }, core)).toEqual({ minutes: 20, effort: 0 });
});

test.each([
  ["45", 45],
  ["", 0],
  ["-5", 0],
  ["12.5", 0],
  ["45000", 600],
])("minutes typed as %j draw as %i", (text, drawn) => {
  expect(drawnMinutes(text)).toBe(drawn);
});

test.each([
  ["2026-12-22", "log"],
  [WED, "log"],
  ["2026-12-24", "plan"],
])("a new session on %s starts as a %s", (date, kind) => {
  expect(emptySession(date, WED).kind).toBe(kind);
});

test("the kind follows the date until the user settles it", () => {
  const later = enter(emptySession(WED, WED), "date", "2026-12-25", WED);
  expect(later).toMatchObject({ date: "2026-12-25", kind: "plan" });
  expect(enter(later, "date", WED, WED).kind).toBe("log");
  expect(enter(choose(later, "log"), "date", "2026-12-26", WED).kind).toBe("log");
});

test("a half-typed date leaves the kind alone", () => {
  const plan = emptySession("2026-12-25", WED);
  expect(enter(plan, "date", "", WED)).toMatchObject({ date: "", kind: "plan" });
});

test.each(["effort", "legs"] as const)("an answer to %s settles a log", (field) => {
  const log = enter(emptySession(WED, WED), field, "0", WED);
  expect(enter(log, "date", "2026-12-25", WED)).toMatchObject({ kind: "log", [field]: "0" });
});

test("a chosen tier settles a plan", () => {
  const plan = enter(emptySession("2026-12-25", WED), "tier", "key", WED);
  expect(enter(plan, "date", WED, WED).kind).toBe("plan");
});

test("a sport, a type or a duration can belong to either kind", () => {
  let draft = emptySession(WED, WED);
  draft = enter(draft, "sport", "bouldering", WED);
  draft = enter(draft, "sessionType", "Technique", WED);
  draft = enter(draft, "minutes", "55", WED);
  expect(enter(draft, "date", "2026-12-25", WED)).toMatchObject({
    kind: "plan",
    sport: "bouldering",
    sessionType: "Technique",
    minutes: "55",
  });
});

test("the week offers each session type of a sport once, planned or logged", () => {
  const record = weekResponse.parse({
    planned: [
      { ...plan(ids[0]), sessionType: "Strength" },
      { ...plan(ids[1]), sport: "bouldering", sessionType: "Technique" },
      { ...plan(ids[2]), sport: "other", sportName: "Padel", sessionType: "Match" },
    ],
    logged: [log(), { ...log(), id: ids[0], sessionType: "Strength" }],
  });
  const offered = (sport: string, sportName = "") =>
    typesIn(record, { ...emptySession(WED, WED), sport, sportName });
  expect(offered("gym")).toEqual(["Strength", "Core"]);
  expect(offered("bouldering")).toEqual(["Technique"]);
  expect(offered("other", " Padel ")).toEqual(["Match"]);
  expect(offered("other", "Tennis")).toEqual([]);
  expect(offered("other")).toEqual([]);
  expect(offered("")).toEqual([]);
});
