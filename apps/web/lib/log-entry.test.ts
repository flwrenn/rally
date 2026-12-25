import { expect, test } from "vitest";
import { afterLog, saveLog } from "./log-entry";
import { weekOf } from "./week";
import { weekResponse } from "./week-record";

const [strength, padel] = weekResponse.parse({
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
    {
      id: "5b1c7f0e-6a51-4d3c-9d6e-0f2b8a7e4c11",
      date: "2026-12-17",
      sport: "other",
      sportName: "Padel",
      sessionType: "Match",
      minutes: 60,
      tier: "supporting",
      revision: 1,
    },
  ],
  logged: [],
}).planned;
if (strength === undefined || padel === undefined) throw new Error("the test built no plans");

const ID = "0d9cdb41-bcf8-4423-846c-32127c86d596";
const linked = {
  id: ID,
  date: "2026-12-16",
  sport: "gym",
  sessionType: "Strength",
  minutes: 40,
  effort: 6,
  ratings: { legs: 0, upperBody: 7 },
  plannedSessionId: strength.id,
};
const saved = { ...linked, userId: "first-user", revision: 1 };

function card(fields: Record<string, string>) {
  const form = new FormData();
  const blank = { minutes: "", effort: "", date: "", breathing: "", legs: "", upperBody: "" };
  for (const [name, value] of Object.entries({ ...blank, ...fields })) form.set(name, value);
  return form;
}

/** Answers every request with `response` and keeps what the card sent. */
function server(response: () => Response | Promise<Response>) {
  const requests: { url: string; method: string; mediaType: string | null; body: unknown }[] = [];
  const send: typeof fetch = async (url, init) => {
    const headers = new Headers(init?.headers);
    requests.push({
      url: String(url),
      method: init?.method ?? "GET",
      mediaType: headers.get("content-type"),
      body: JSON.parse(String(init?.body)),
    });
    return response();
  };
  return { requests, send };
}

const day = { date: "2026-12-16" };

test("a log sends the plan's session, the edited minutes, a zero rating and no blank rating", async () => {
  const { requests, send } = server(() => Response.json(saved, { status: 201 }));
  const form = card({ ...day, minutes: "40", effort: "6", legs: "0", upperBody: "7" });
  const outcome = await saveLog(strength, ID, form, send);
  expect(requests).toStrictEqual([
    { url: "/api/sessions/logged", method: "POST", mediaType: "application/json", body: linked },
  ]);
  const { userId: _, ...listed } = saved;
  expect(outcome).toStrictEqual({ kind: "saved", date: "2026-12-16", log: listed });
});

test("zero effort is sent as zero, and unanswered ratings send no ratings", async () => {
  const { requests, send } = server(() => Response.json(saved, { status: 201 }));
  await saveLog(strength, ID, card({ ...day, minutes: "45", effort: "0" }), send);
  const { ratings: _, ...unrated } = linked;
  expect(requests[0]?.body).toStrictEqual({ ...unrated, minutes: 45, effort: 0 });
});

test("a sport the user added is sent by name", async () => {
  const { requests, send } = server(() => Response.json(saved, { status: 201 }));
  await saveLog(padel, ID, card({ ...day, minutes: "60", effort: "5" }), send);
  expect(requests[0]?.body).toMatchObject({ sport: "other", sportName: "Padel" });
});

test("a session done on another day is logged on that day and stays linked to its plan", async () => {
  const { requests, send } = server(() => Response.json(saved, { status: 201 }));
  await saveLog(strength, ID, card({ date: "2026-12-17", minutes: "40", effort: "6" }), send);
  expect(requests[0]?.body).toMatchObject({ date: "2026-12-17", plannedSessionId: strength.id });
});

test.each([
  [{ ...day, minutes: "40" }, "Effort was blank."],
  [{ ...day, minutes: "40", effort: " " }, "Effort was blank."],
  [{ ...day, effort: "6" }, "The duration was blank."],
  [{ minutes: "40", effort: "6" }, "The date was blank."],
])("a blank required answer sends nothing: %j", async (fields, text) => {
  const { requests, send } = server(() => Response.json(saved, { status: 201 }));
  expect(await saveLog(strength, ID, card(fields), send)).toStrictEqual({
    kind: "not-saved",
    text,
  });
  expect(requests).toHaveLength(0);
});

const refused = "invalid logged session";
const problem = "must be a whole number from 0 to 10";
test.each([
  [
    "an effort the record refuses",
    () =>
      Response.json({ error: refused, issues: [{ field: "effort", problem }] }, { status: 400 }),
    "Effort was not a whole number from 0 to 10.",
  ],
  [
    "a date the record refuses",
    () =>
      Response.json(
        { error: refused, issues: [{ field: "date", problem: "must be a calendar date" }] },
        { status: 400 },
      ),
    "The date was not a calendar date.",
  ],
  [
    "a rating the record refuses",
    () =>
      Response.json(
        { error: refused, issues: [{ field: "ratings.legs", problem }] },
        { status: 400 },
      ),
    "A body-area rating was not a whole number from 0 to 10.",
  ],
  [
    "a malformed request, refused without issues",
    () => Response.json({ error: refused }, { status: 400 }),
    "The logged session was incomplete or invalid.",
  ],
  [
    "a plan that already has a log",
    () => Response.json({ error: "planned session already logged" }, { status: 409 }),
    "This planned session already has a logged session.",
  ],
  [
    "a plan that is gone",
    () => Response.json({ error: "planned session not found" }, { status: 404 }),
    "This planned session is no longer available.",
  ],
  [
    "a log that was deleted since",
    () => Response.json({ error: "logged session deleted" }, { status: 410 }),
    "This log was deleted.",
    { deleted: true },
  ],
  [
    "a failed database call",
    () => Response.json({ error: "database call failed" }, { status: 500 }),
    "The server failed. The log could not be confirmed.",
  ],
  [
    "a lost connection",
    () => Promise.reject(new TypeError("fetch failed")),
    "The connection failed. The log could not be confirmed.",
  ],
] as [string, () => Response | Promise<Response>, string, object?][])(
  "%s says what happened",
  async (_, response, text, more = {}) => {
    const { requests, send } = server(response);
    const form = card({ ...day, minutes: "40", effort: "11", legs: "11" });
    const outcome = await saveLog(strength, ID, form, send);
    expect(outcome).toStrictEqual({ kind: "not-saved", text, ...more });
    expect(requests).toHaveLength(1);
  },
);

test("a saved session the week cannot show is still saved on the day the card gave", async () => {
  const { send } = server(() => Response.json({ saved: true }, { status: 201 }));
  const form = card({ date: "2026-12-22", minutes: "40", effort: "6" });
  const outcome = await saveLog(strength, ID, form, send);
  expect(outcome).toStrictEqual({ kind: "saved", date: "2026-12-22", log: undefined });
});

const readable = (date: string) => Response.json({ ...saved, date }, { status: 201 });
const unreadable = () => new Response("", { status: 201 });

/** What the page shows after Wednesday's plan is logged on `date` from its own week. */
const shown = async (date: string, answered: (date: string) => Response) => {
  const { send } = server(() => answered(date));
  const outcome = await saveLog(strength, ID, card({ date, minutes: "40", effort: "6" }), send);
  if (outcome.kind !== "saved") throw new Error(outcome.text);
  return afterLog(outcome, weekOf(strength.date));
};

test.each([
  ["the next week", "2026-12-21", readable],
  ["the next week, with an unreadable answer", "2026-12-21", unreadable],
  ["the week before", "2026-12-13", readable],
  ["the week before, with an unreadable answer", "2026-12-13", unreadable],
])("a log in %s opens that week", async (_, date, answered) => {
  expect(await shown(date, answered)).toStrictEqual({ kind: "read", date });
});

test.each(["2026-12-14", "2026-12-16", "2026-12-20"])(
  "a log on %s joins the week on screen",
  async (date) => {
    expect(await shown(date, readable)).toMatchObject({ kind: "add", log: { id: saved.id } });
  },
);

test("a log that was moved after an earlier try opens the week that it is in now", async () => {
  const moved = () => Response.json({ ...saved, date: "2026-12-22", revision: 2 });
  expect(await shown("2026-12-16", moved)).toStrictEqual({ kind: "read", date: "2026-12-22" });
});

test("a log in the week on screen with an unreadable answer reads that week again", async () => {
  expect(await shown("2026-12-17", unreadable)).toStrictEqual({
    kind: "read",
    date: strength.date,
  });
});
