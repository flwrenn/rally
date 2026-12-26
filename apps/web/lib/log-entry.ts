import { isSport, normalizeLabel } from "@rally/engine";
import { z } from "zod";
import { invalidEntry } from "./planned-session";
import { type ListedLog, type ListedPlan, listedLog, sameKind, weekResponse } from "./week-record";

export const AREAS = ["breathing", "legs", "upperBody"] as const;

/** `log` is absent when the saved session came back in a shape the week cannot show. */
type SavedLog = { kind: "saved"; date: string; log: ListedLog | undefined };
type NotSaved = {
  kind: "not-saved";
  text: string;
  /** A log was saved under the id and deleted since, so the id cannot be used again. */
  deleted?: true;
};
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

/** A save holds the screen still, so it cannot wait for its answer for ever. */
export const ANSWER_MS = 15_000;

/** The text of each field of a card, by its name: a form, or a map of a draft. */
type Fields = { get: (name: string) => unknown };

/** A blank answer is no answer. `Number("")` is 0, and zero is a rating (D45). */
export function answer(fields: Fields, name: string): number | undefined {
  const text = fields.get(name);
  return typeof text !== "string" || text.trim() === "" ? undefined : Number(text);
}

export function refusal(status: number, body: unknown): string {
  switch (status) {
    case 409:
      return "This planned session already has a logged session.";
    case 404:
      return "This planned session is no longer available.";
    case 410:
      return "This log was deleted.";
    case 400:
      break;
    default:
      // The database can keep a log and fail before it answers, so a server error settles nothing.
      return status >= 500
        ? "The server failed. The log could not be confirmed."
        : "The session was not logged.";
  }
  // A malformed request, such as one with no effort, is refused without naming a field.
  const result = invalidEntry.safeParse(body);
  switch (result.data?.issues[0]?.field) {
    case "date":
      return "The date was not a calendar date.";
    case "sportName":
      return "The sport name was blank, invalid, or already listed.";
    case "sessionType":
      return "The session type was blank or invalid.";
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

/** What a session is, apart from when and how long. */
type Kind = Pick<ListedPlan, "sport" | "sportName" | "sessionType">;

/** The id that a new log is saved under, once, and the plan that it goes on, if any. */
type Link = {
  id: string;
  plannedSessionId?: ListedPlan["id"];
  /** The log on the plan that another attempt takes the place of. */
  replaces?: ListedLog["id"];
};

const taken = z.object({ log: listedLog });

/** What is on a plan when it is not the log that an attempt takes the place of. */
type OnPlan = ListedLog | "no log";

async function sendLog(
  { sport, sportName, sessionType }: Kind,
  entry: Entry,
  link: Link,
  send: typeof fetch,
): Promise<SavedLog | (NotSaved & { onPlan?: OnPlan })> {
  try {
    const response = await send("/api/sessions/logged", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...entry, sport, sportName, sessionType, ...link }),
      signal: AbortSignal.timeout(ANSWER_MS),
    });
    const body: unknown = await response.json().catch(() => null);
    if (response.ok) {
      const log = listedLog.safeParse(body).data;
      // An earlier try can have saved it, and the log can have moved to another day since.
      return { kind: "saved", date: log?.date ?? entry.date, log };
    }
    if (response.status !== 409 || link.replaces === undefined) {
      return {
        kind: "not-saved",
        text: refusal(response.status, body),
        ...(response.status === 410 && { deleted: true }),
      };
    }
    const onPlan = taken.safeParse(body).data?.log;
    return onPlan === undefined
      ? { kind: "not-saved", text: "The log on the plan was gone.", onPlan: "no log" }
      : { kind: "not-saved", text: "Another log was on the plan.", onPlan };
  } catch {
    return { kind: "not-saved", text: "The connection failed. The log could not be confirmed." };
  }
}

/**
 * Logs the session that carried out `plan`, from the fields of the logging card, under `id`.
 * The plan gives the sport and session type, and the card gives the date (D70).
 * An unanswered rating is left out of the request, and a blank effort sends nothing.
 */
export async function saveLog(
  plan: ListedPlan,
  id: string,
  form: FormData,
  send: typeof fetch = fetch,
): Promise<LogOutcome> {
  const entry = entryIn(form);
  if (typeof entry === "string") return { kind: "not-saved", text: entry };
  return sendLog(plan, entry, { id, plannedSessionId: plan.id }, send);
}

/** The id of a new log. Not `crypto.randomUUID`, which a browser lacks on plain http. */
export function newLogId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const variant = "89ab".charAt(Number.parseInt(hex.charAt(16), 16) % 4);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20)}`;
}

/** Another attempt at a plan: the id it is saved under, and the log whose place it takes. */
export type Attempt = { id: string; first: ListedLog };

export type AttemptOutcome =
  | { kind: "saved"; log: ListedLog }
  /** `onPlan` is what is on the plan when it is not `first` any more. */
  | (NotSaved & { onPlan?: OnPlan });

/**
 * Logs another attempt at `plan`. The first log stays, as unplanned (D43). The server saves an id
 * once and answers a repeat with the log it holds, so a second try never makes a second copy.
 */
export async function saveAttempt(
  plan: ListedPlan,
  { id, first }: Attempt,
  form: FormData,
  send: typeof fetch = fetch,
): Promise<AttemptOutcome> {
  const entry = entryIn(form);
  if (typeof entry === "string") return { kind: "not-saved", text: entry };
  const link = { plannedSessionId: plan.id, id, replaces: first.id };
  const outcome = await sendLog(plan, entry, link, send);
  if (outcome.kind === "not-saved") return outcome;
  return outcome.log === undefined
    ? { kind: "not-saved", text: "The log could not be confirmed." }
    : { kind: "saved", log: outcome.log };
}

/** Whether a saved log holds what its card holds. An earlier try can have saved it before a change. */
export function holds(log: ListedLog, fields: Fields): boolean {
  const entry = entryIn(fields);
  return (
    typeof entry !== "string" &&
    log.date === entry.date &&
    log.minutes === entry.minutes &&
    log.effort === entry.effort &&
    AREAS.every((area) => log.ratings[area] === entry.ratings?.[area])
  );
}

/** The sport and session type of the New session form, spelled as the record keeps them. */
export function kindIn(fields: Fields): Kind | string {
  const label = (name: string) => {
    const text = fields.get(name);
    return typeof text === "string" ? normalizeLabel(text) : "";
  };
  const sport = fields.get("sport");
  const sessionType = label("sessionType");
  if (!isSport(sport)) return "The sport was blank.";
  if (sessionType === "") return "The session type was blank.";
  if (sport !== "other") return { sport, sessionType };
  const sportName = label("sportName");
  return sportName === "" ? "The sport name was blank." : { sport, sportName, sessionType };
}

/**
 * Logs a session that was never planned, from the fields of the New session form. The form keeps
 * one `id` for all its tries, and the server saves an id once, like `saveAttempt`. An answer that
 * cannot be read settles nothing, because an earlier try can have saved other values. A try that
 * was refused, or not sent, saved nothing for certain.
 */
export async function saveUnplanned(
  id: string,
  form: FormData,
  send: typeof fetch = fetch,
): Promise<{ kind: "saved"; log: ListedLog } | (NotSaved & { refused: boolean })> {
  const kind = kindIn(form);
  if (typeof kind === "string") return { kind: "not-saved", text: kind, refused: true };
  const entry = entryIn(form);
  if (typeof entry === "string") return { kind: "not-saved", text: entry, refused: true };
  let refused = false;
  const outcome = await sendLog(kind, entry, { id }, async (...request) => {
    const response = await send(...request);
    refused = response.status >= 400 && response.status < 500;
    return response;
  });
  if (outcome.kind === "not-saved") {
    const { onPlan: _, ...refusal } = outcome;
    return { ...refusal, refused };
  }
  return outcome.log === undefined
    ? { kind: "not-saved", text: UNCONFIRMED, refused }
    : { kind: "saved", log: outcome.log };
}

export const UNCONFIRMED = "The log could not be confirmed.";

/**
 * Looks for the log that was saved under `id`, on the days it was sent for. "unknown" when a day
 * could not be read, and undefined when every day was read and none has it.
 */
export async function findLog(
  id: string,
  days: Iterable<string>,
  send: typeof fetch = fetch,
): Promise<ListedLog | "unknown" | undefined> {
  const read = await Promise.all(Array.from(days, (day) => loggedOn(day, send)));
  const log = read.flatMap((logged) => logged ?? []).find((listed) => listed.id === id);
  return log ?? (read.includes(undefined) ? "unknown" : undefined);
}

async function loggedOn(day: string, send: typeof fetch): Promise<ListedLog[] | undefined> {
  try {
    const response = await send(`/api/sessions?from=${day}&to=${day}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(ANSWER_MS),
    });
    return response.ok ? weekResponse.parse(await response.json()).logged : undefined;
  } catch {
    return undefined;
  }
}

/** Like `holds`, for the New session form, which also names the session. */
export function holdsSession(log: ListedLog, fields: Fields): boolean {
  const kind = kindIn(fields);
  return typeof kind !== "string" && sameKind(log, kind) && holds(log, fields);
}

/**
 * Moves the link of `plan` from `first` to `log` (D43). Answers what to show when that was not
 * confirmed.
 */
export async function moveLink(
  plan: ListedPlan,
  first: ListedLog,
  log: ListedLog,
  send: typeof fetch = fetch,
): Promise<string | undefined> {
  try {
    const response = await send("/api/sessions/logged", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: log.id, plannedSessionId: plan.id, replaces: first.id }),
      signal: AbortSignal.timeout(ANSWER_MS),
    });
    if (response.ok) return undefined;
    return response.status >= 500
      ? "The server failed. The move could not be confirmed."
      : "The log on the plan was not changed.";
  } catch {
    return "The connection failed. The move could not be confirmed.";
  }
}
