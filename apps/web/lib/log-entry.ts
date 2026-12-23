import { invalidEntry } from "./planned-session";
import { type ListedLog, type ListedPlan, listedLog, logOn, weekResponse } from "./week-record";

export const AREAS = ["breathing", "legs", "upperBody"] as const;

/** `log` is absent when the saved session came back in a shape the week cannot show. */
type SavedLog = { kind: "saved"; date: string; log: ListedLog | undefined };
type NotSaved = { kind: "not-saved"; text: string };
export type LogOutcome = SavedLog | NotSaved;

/** Adds the log to the week on screen, or reads the week that holds a day. */
type AfterLog = { kind: "add"; log: ListedLog } | { kind: "read"; date: string };

/** What the page shows after a save made from `week`. */
export function afterLog(
  { date, log }: SavedLog,
  week: { date: string; from: string; to: string },
): AfterLog {
  // A week lists the logs dated in it, so a log dated elsewhere is shown in its own week.
  if (date < week.from || date > week.to) return { kind: "read", date };
  return log === undefined ? { kind: "read", date: week.date } : { kind: "add", log };
}

/** The text of each field of a card, by its name: a form, or a map of what was typed. */
type Fields = { get: (name: string) => unknown };

/** A blank answer is no answer. `Number("")` is 0, and zero is a rating (D45). */
function answer(fields: Fields, name: string): number | undefined {
  const text = fields.get(name);
  return typeof text !== "string" || text.trim() === "" ? undefined : Number(text);
}

async function refusal(response: Response, conflict: string): Promise<string> {
  switch (response.status) {
    case 409:
      return conflict;
    case 404:
      return "This planned session is no longer available.";
    case 400:
      break;
    default:
      // The database can keep a log and fail before it answers, so a server error settles nothing.
      return response.status >= 500
        ? "The server failed. The log could not be confirmed."
        : "The session was not logged.";
  }
  // A malformed request, such as one with no effort, is refused without naming a field.
  const result = invalidEntry.safeParse(await response.json().catch(() => null));
  switch (result.data?.issues[0]?.field) {
    case "date":
      return "The date was not a calendar date.";
    case "effort":
      return "Effort was not a whole number from 0 to 10.";
    case "minutes":
      return "The duration was outside the range for whole minutes.";
    case "ratings.breathing":
    case "ratings.legs":
    case "ratings.upperBody":
      return "A body-area rating was not a whole number from 0 to 10.";
    default:
      return "The logged session was incomplete or invalid.";
  }
}

export type Entry = {
  date: string;
  minutes: number;
  effort: number;
  ratings: Partial<Record<(typeof AREAS)[number], number>> | undefined;
};

/** What a card holds, or what to show when a field is blank. */
export function entryIn(fields: Fields): Entry | string {
  const minutes = answer(fields, "minutes");
  const effort = answer(fields, "effort");
  const date = fields.get("date");
  if (minutes === undefined) return "The duration was blank.";
  if (effort === undefined) return "Effort was blank.";
  if (typeof date !== "string" || date === "") return "The date was blank.";
  const answered = AREAS.flatMap((area) => {
    const rating = answer(fields, area);
    return rating === undefined ? [] : [[area, rating] as const];
  });
  return {
    date,
    minutes,
    effort,
    ratings: answered.length === 0 ? undefined : Object.fromEntries(answered),
  };
}

/** Whether a log holds exactly what was entered. */
export function sameEntry(log: ListedLog, entry: Entry): boolean {
  return (
    log.date === entry.date &&
    log.minutes === entry.minutes &&
    log.effort === entry.effort &&
    AREAS.every((area) => log.ratings[area] === entry.ratings?.[area])
  );
}

/** The plan that a new log goes on, and the log that is on it, if one is. */
type Link = { plannedSessionId: ListedPlan["id"]; replaces?: ListedLog["id"] };

async function sendLog(
  { sport, sportName, sessionType }: ListedPlan,
  entry: Entry,
  link: Link,
  send: typeof fetch,
): Promise<LogOutcome> {
  try {
    const response = await send("/api/sessions/logged", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...entry, sport, sportName, sessionType, ...link }),
    });
    if (!response.ok) {
      const conflict =
        link.replaces === undefined
          ? "This planned session already has a logged session."
          : ANOTHER_LOG;
      return { kind: "not-saved", text: await refusal(response, conflict) };
    }
    const saved = listedLog.safeParse(await response.json().catch(() => null));
    return { kind: "saved", date: entry.date, log: saved.data };
  } catch {
    return { kind: "not-saved", text: "The connection failed. The log could not be confirmed." };
  }
}

/** What to show when the plan holds another log than the screen did. */
export const ANOTHER_LOG = "Another log is on the plan now.";

/**
 * Logs the session that carried out `plan`, from the fields of the logging card.
 * The plan gives the sport and session type, and the card gives the date (D70).
 * An unanswered rating is left out of the request, and a blank effort sends nothing.
 */
export async function saveLog(
  plan: ListedPlan,
  form: FormData,
  send: typeof fetch = fetch,
): Promise<LogOutcome> {
  const entry = entryIn(form);
  if (typeof entry === "string") return { kind: "not-saved", text: entry };
  return sendLog(plan, entry, { plannedSessionId: plan.id }, send);
}

export type AttemptOutcome =
  | { kind: "saved"; log: ListedLog }
  /** `first` is the log on the plan by now, when it is another one than before. */
  | (NotSaved & { first?: ListedLog });

/**
 * Logs another attempt at `plan`, in the place of the log `first`, which stays as unplanned (D43).
 * The server saves it only while `first` is on the plan, so a second try never makes a second copy.
 */
export async function saveAttempt(
  plan: ListedPlan,
  first: ListedLog,
  form: FormData,
  send: typeof fetch = fetch,
): Promise<AttemptOutcome> {
  const entry = entryIn(form);
  if (typeof entry === "string") return { kind: "not-saved", text: entry };
  const outcome = await sendLog(
    plan,
    entry,
    { plannedSessionId: plan.id, replaces: first.id },
    send,
  );
  if (outcome.kind === "saved" && outcome.log) return { kind: "saved", log: outcome.log };

  // The answer can be lost after the server saved the log, and the next try is then refused.
  // Either way, the log on the plan says what happened.
  const text = outcome.kind === "saved" ? "The log could not be confirmed." : outcome.text;
  const held = logOn(plan.id, await loggedAround([plan.date, first.date, entry.date], send));
  if (held === undefined || held.id === first.id) return { kind: "not-saved", text };
  return sameEntry(held, entry)
    ? { kind: "saved", log: held }
    : { kind: "not-saved", text, first: held };
}

/** Moves the link of `plan` to `log` (D43). Answers what to show when that was not confirmed. */
export async function moveLink(
  plan: ListedPlan,
  log: ListedLog,
  send: typeof fetch = fetch,
): Promise<string | undefined> {
  try {
    const response = await send("/api/sessions/logged", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: log.id, plannedSessionId: plan.id }),
    });
    if (response.ok) return undefined;
    return response.status >= 500
      ? "The server failed. The move could not be confirmed."
      : "The log on the plan was not changed.";
  } catch {
    return "The connection failed. The move could not be confirmed.";
  }
}

/** The logs from the first to the last of `days`, or none when they could not be read. */
async function loggedAround(days: readonly string[], send: typeof fetch): Promise<ListedLog[]> {
  const sorted = [...days].sort();
  const range = `from=${sorted[0]}&to=${sorted.at(-1)}`;
  try {
    const response = await send(`/api/sessions?${range}`, { cache: "no-store" });
    return response.ok ? weekResponse.parse(await response.json()).logged : [];
  } catch {
    return [];
  }
}
