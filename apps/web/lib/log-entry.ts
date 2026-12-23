import { invalidEntry } from "./planned-session";
import { type ListedLog, type ListedPlan, listedLog, sameKind, weekResponse } from "./week-record";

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

/** A blank answer is no answer. `Number("")` is 0, and zero is a rating (D45). */
function answer(form: FormData, name: string): number | undefined {
  const text = form.get(name);
  return typeof text !== "string" || text.trim() === "" ? undefined : Number(text);
}

async function refusal(response: Response): Promise<string> {
  switch (response.status) {
    case 409:
      return "This planned session already has a logged session.";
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

type Entry = {
  date: string;
  minutes: number;
  effort: number;
  ratings: Partial<Record<(typeof AREAS)[number], number>> | undefined;
};

/** The fields of the logging card, or what to show when one is blank. */
function entryIn(form: FormData): Entry | string {
  const minutes = answer(form, "minutes");
  const effort = answer(form, "effort");
  const date = form.get("date");
  if (minutes === undefined) return "The duration was blank.";
  if (effort === undefined) return "Effort was blank.";
  if (typeof date !== "string" || date === "") return "The date was blank.";
  const answered = AREAS.flatMap((area) => {
    const rating = answer(form, area);
    return rating === undefined ? [] : [[area, rating] as const];
  });
  return {
    date,
    minutes,
    effort,
    ratings: answered.length === 0 ? undefined : Object.fromEntries(answered),
  };
}

async function sendLog(
  { sport, sportName, sessionType }: ListedPlan,
  entry: Entry,
  plannedSessionId: ListedPlan["id"] | undefined,
  send: typeof fetch,
): Promise<LogOutcome> {
  try {
    const response = await send("/api/sessions/logged", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...entry, sport, sportName, sessionType, plannedSessionId }),
    });
    if (!response.ok) return { kind: "not-saved", text: await refusal(response) };
    const saved = listedLog.safeParse(await response.json().catch(() => null));
    return { kind: "saved", date: entry.date, log: saved.data };
  } catch {
    return { kind: "not-saved", text: UNCONFIRMED };
  }
}

const UNCONFIRMED = "The connection failed. The log could not be confirmed.";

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
  return sendLog(plan, entry, plan.id, send);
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

type Attempt = {
  plan: ListedPlan;
  /** The log that is on the plan. It stays, as an unplanned one. */
  first: ListedLog;
  form: FormData;
  /** Whether an earlier try at this card failed. */
  retry: boolean;
};

/**
 * Logs another attempt at `plan` and puts it on the plan. A try that fails halfway can leave the
 * log behind, and nothing refuses a second copy of an unplanned one. So a retry looks for it first.
 */
export async function saveAttempt(
  { plan, first, form, retry }: Attempt,
  send: typeof fetch = fetch,
): Promise<{ kind: "saved"; log: ListedLog } | NotSaved> {
  const entry = entryIn(form);
  if (typeof entry === "string") return { kind: "not-saved", text: entry };
  let log: ListedLog | undefined;
  if (retry) {
    const logged = await loggedOn(entry.date, send);
    if (logged === undefined) return { kind: "not-saved", text: UNCONFIRMED };
    log = logged.find(
      (other) =>
        other.id !== first.id &&
        (other.plannedSessionId === undefined || other.plannedSessionId === plan.id) &&
        sameKind(other, plan) &&
        other.minutes === entry.minutes &&
        other.effort === entry.effort,
    );
  }
  if (log === undefined) {
    const outcome = await sendLog(plan, entry, undefined, send);
    if (outcome.kind === "not-saved") return outcome;
    if (outcome.log === undefined) {
      return { kind: "not-saved", text: "The log could not be confirmed." };
    }
    log = outcome.log;
  }
  const refused = await moveLink(plan, log, send);
  return refused === undefined
    ? { kind: "saved", log }
    : { kind: "not-saved", text: `The session was logged as unplanned. ${refused}` };
}

async function loggedOn(day: string, send: typeof fetch): Promise<ListedLog[] | undefined> {
  try {
    const response = await send(`/api/sessions?from=${day}&to=${day}`, { cache: "no-store" });
    return response.ok ? weekResponse.parse(await response.json()).logged : undefined;
  } catch {
    return undefined;
  }
}
