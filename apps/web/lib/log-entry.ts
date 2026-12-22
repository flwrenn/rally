import { invalidEntry } from "./planned-session";
import { type ListedLog, type ListedPlan, listedLog } from "./week-record";

export const AREAS = ["breathing", "legs", "upperBody"] as const;

/** `log` is absent when the saved session came back in a shape the week cannot show. */
type SavedLog = { kind: "saved"; date: string; log: ListedLog | undefined };
export type LogOutcome = SavedLog | { kind: "not-saved"; text: string };

type AfterLog = {
  /** Adds the log to the week on screen, or opens the week that holds a day. */
  week: { kind: "add"; log: ListedLog } | { kind: "open"; date: string };
  /** What shows the confirmation. */
  confirm: "plan" | "form";
};

/** What the page shows after a save made from `week`. */
export function afterLog(
  { date, log }: SavedLog,
  week: { date: string; from: string; to: string },
): AfterLog {
  // A week lists the logs dated in it, so a log dated elsewhere is shown in its own week.
  // That week does not show the plan, so the form beside every week confirms the log.
  if (date < week.from || date > week.to) {
    return { week: { kind: "open", date }, confirm: "form" };
  }
  return {
    week: log === undefined ? { kind: "open", date: week.date } : { kind: "add", log },
    confirm: "plan",
  };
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
  const minutes = answer(form, "minutes");
  const effort = answer(form, "effort");
  const date = form.get("date");
  if (minutes === undefined) return { kind: "not-saved", text: "The duration was blank." };
  if (effort === undefined) return { kind: "not-saved", text: "Effort was blank." };
  if (typeof date !== "string" || date === "") {
    return { kind: "not-saved", text: "The date was blank." };
  }
  const answered = AREAS.flatMap((area) => {
    const rating = answer(form, area);
    return rating === undefined ? [] : [[area, rating] as const];
  });

  try {
    const response = await send("/api/sessions/logged", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        date,
        sport: plan.sport,
        sportName: plan.sportName,
        sessionType: plan.sessionType,
        minutes,
        effort,
        ratings: answered.length === 0 ? undefined : Object.fromEntries(answered),
        plannedSessionId: plan.id,
      }),
    });
    if (!response.ok) return { kind: "not-saved", text: await refusal(response) };
    const saved = listedLog.safeParse(await response.json().catch(() => null));
    return { kind: "saved", date, log: saved.data };
  } catch {
    return {
      kind: "not-saved",
      text: "The connection failed. The log could not be confirmed.",
    };
  }
}
