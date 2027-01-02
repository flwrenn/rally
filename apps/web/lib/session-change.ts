import { z } from "zod";
import type { NewSession } from "./ground";
import { ANSWER_MS, answer, entryIn, kindIn, refusal } from "./log-entry";
import { invalidEntry } from "./planned-session";
import { type ListedLog, type ListedPlan, listedLog, listedPlan, sameKind } from "./week-record";

/** Nothing was changed, for certain. */
type Refused = { kind: "refused"; text: string };
/** An answer was lost, so the record can hold the change. The same request can be sent again. */
type Unconfirmed = { kind: "unconfirmed"; text: string };
/** The session is not in the record any more. */
type Gone = { kind: "gone" };
/** The session was changed meanwhile, so this request changed nothing. */
type Overtaken<S> = { kind: "overtaken"; session: S };

type NotDone<S> = Refused | Unconfirmed | Gone | Overtaken<S>;

export type PlanChanged = {
  kind: "changed";
  session: ListedPlan;
  /** The log of the session, when it took the new name. */
  log?: ListedLog | undefined;
};
export type LogChanged = { kind: "changed"; session: ListedLog };
export type Deleted = {
  kind: "deleted";
  /** The log of a deleted planned session. It stays, as unplanned. */
  log?: ListedLog | undefined;
};

/** What to say about a planned session that the server refused, by the field it names first. */
export function planRefusal(body: unknown): string {
  switch (invalidEntry.safeParse(body).data?.issues[0]?.field) {
    case "date":
      return "The date was not a calendar date.";
    case "sportName":
      return "The sport name was blank, invalid, or already listed.";
    case "sessionType":
      return "The session type was blank or invalid.";
    case "minutes":
      return "The duration was outside the range for whole minutes.";
    default:
      return "The session details were invalid.";
  }
}

/** Whether a planned session holds what its form holds. An earlier try can have saved it before a change. */
export function holdsPlan(plan: ListedPlan, form: FormData): boolean {
  const kind = kindIn(form);
  return (
    typeof kind !== "string" &&
    sameKind(plan, kind) &&
    plan.date === form.get("date") &&
    plan.minutes === answer(form, "minutes") &&
    plan.tier === form.get("tier")
  );
}

type Ask<S> = {
  method: "PUT" | "DELETE";
  path: string;
  body?: object;
  /** What the request was for, such as "change". */
  noun: "change" | "delete";
  stored: z.ZodType<S>;
  refused: (body: unknown) => string;
  send: typeof fetch;
};

/** Sends a request. Answers the body of a success, or what came of it instead. */
async function ask<S>({ method, path, body, noun, stored, refused, send }: Ask<S>) {
  const unconfirmed = (cause: string): Unconfirmed => ({
    kind: "unconfirmed",
    text: `The ${cause} failed. The ${noun} could not be confirmed.`,
  });
  let status: number;
  let answered: unknown;
  try {
    const response = await send(path, {
      method,
      signal: AbortSignal.timeout(ANSWER_MS),
      ...(body && {
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    });
    status = response.status;
    answered = await response.json().catch(() => null);
  } catch {
    return unconfirmed("connection");
  }
  if (status >= 200 && status < 300) return { kind: "ok", body: answered } as const;
  if (status >= 500) return unconfirmed("server");
  if (status === 404) return { kind: "gone" } satisfies Gone;
  if (status === 409) {
    const now = z.object({ session: stored }).safeParse(answered);
    if (now.success) return { kind: "overtaken", session: now.data.session } satisfies Overtaken<S>;
  }
  const text = status === 400 ? refused(answered) : `The ${noun} was refused.`;
  return { kind: "refused", text } satisfies Refused;
}

export const UNREAD: Unconfirmed = {
  kind: "unconfirmed",
  text: "The answer could not be read. The change could not be confirmed.",
};

const PLANS = "/api/sessions";
const LOGS = "/api/sessions/logged";

/** Gives a log the entries of the form. */
export async function changeLog(
  { id, revision }: ListedLog,
  draft: NewSession,
  send: typeof fetch = fetch,
): Promise<LogChanged | NotDone<ListedLog>> {
  const fields = new Map(Object.entries(draft));
  const name = kindIn(fields);
  if (typeof name === "string") return { kind: "refused", text: name };
  const entry = entryIn(fields);
  if (typeof entry === "string") return { kind: "refused", text: entry };
  const result = await ask({
    method: "PUT",
    path: LOGS,
    body: { id, revision, ...name, ...entry },
    noun: "change",
    stored: listedLog,
    refused: (body) => refusal(400, body),
    send,
  });
  if (result.kind !== "ok") return result;
  const session = listedLog.safeParse(result.body).data;
  return session === undefined ? UNREAD : { kind: "changed", session };
}

const changedPlan = z.object({ session: listedPlan, log: listedLog.optional() });

/** Gives a planned session the entries of the form. */
export async function changePlan(
  { id, revision }: ListedPlan,
  draft: NewSession,
  send: typeof fetch = fetch,
): Promise<PlanChanged | NotDone<ListedPlan>> {
  const fields = new Map(Object.entries(draft));
  const name = kindIn(fields);
  if (typeof name === "string") return { kind: "refused", text: name };
  const minutes = answer(fields, "minutes");
  if (minutes === undefined) return { kind: "refused", text: "The duration was blank." };
  const { date, tier } = draft;
  if (date === "") return { kind: "refused", text: "The date was blank." };
  const result = await ask({
    method: "PUT",
    path: PLANS,
    body: { id, revision, ...name, date, minutes, tier },
    noun: "change",
    stored: listedPlan,
    refused: planRefusal,
    send,
  });
  if (result.kind !== "ok") return result;
  const changed = changedPlan.safeParse(result.body).data;
  return changed === undefined ? UNREAD : { kind: "changed", ...changed };
}

const named = ({ id, revision }: ListedPlan | ListedLog) => `?id=${id}&revision=${revision}`;

/** Deletes a log. Its planned session is open for another one. */
export async function deleteLog(
  log: ListedLog,
  send: typeof fetch = fetch,
): Promise<Deleted | NotDone<ListedLog>> {
  const result = await ask({
    method: "DELETE",
    path: `${LOGS}${named(log)}`,
    noun: "delete",
    stored: listedLog,
    refused: () => "The delete was refused.",
    send,
  });
  return result.kind === "ok" ? { kind: "deleted" } : result;
}

/** Deletes a planned session. Its log stays, as unplanned, and comes back with the answer. */
export async function deletePlan(
  plan: ListedPlan,
  send: typeof fetch = fetch,
): Promise<Deleted | NotDone<ListedPlan>> {
  const result = await ask({
    method: "DELETE",
    path: `${PLANS}${named(plan)}`,
    noun: "delete",
    stored: listedPlan,
    refused: () => "The delete was refused.",
    send,
  });
  if (result.kind !== "ok") return result;
  const log = z.object({ log: listedLog }).safeParse(result.body).data?.log;
  return { kind: "deleted", log };
}
