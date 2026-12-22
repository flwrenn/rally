import { expect, test } from "vitest";
import { drawnMinutes, emptyDraft, idOf, unlogged, unsavedIn, viewOf } from "./ground";
import { compareWeek, weekResponse } from "./week-record";

const WED = "2026-12-23";
const ids = [
  "5b1c7f0e-6a51-4d3c-9d6e-0f2b8a7e4c11",
  "c3d9e2a4-1f7b-4e8a-b5c6-7d8e9f0a1b22",
  "a6fbfd17-028b-490e-818a-e15e1295df16",
] as const;
const LOG = "0d9cdb41-bcf8-4423-846c-32127c86d596";
const base = { sport: "gym", sessionType: "Core" };
const plan = (id: string, date = WED) => ({ ...base, id, date, minutes: 20, tier: "key" });
const log = (plannedSessionId?: string) => ({
  ...base,
  id: LOG,
  date: WED,
  minutes: 15,
  effort: 4,
  ratings: {},
  plannedSessionId,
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

test("a session that was asked for opens, logged or not", () => {
  const days = week([plan(ids[0]), plan(ids[1])], [log(ids[0])]);
  expect(sessionIn(viewOf(days, { day: WED, session: ids[0] }))).toEqual([ids[0], 0]);
});

test("a logged session stays open, so its result can be read after the save", () => {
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

test("an untouched card has nothing unsaved", () => {
  expect(unsavedIn(undefined, core)).toBeUndefined();
  expect(unsavedIn(emptyDraft(core), core)).toBeUndefined();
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
