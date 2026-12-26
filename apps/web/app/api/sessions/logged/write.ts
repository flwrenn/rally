import {
  changeLoggedSession,
  type Database,
  DatabaseError,
  deleteLoggedSession,
  FIRST_REVISION,
  isMintedId,
  movePlanLink,
  newLoggedSessionId,
  saveAttempt,
  saveLoggedSession,
} from "@rally/db";
import { isLoggedSessionId, isPlannedSessionId, toLoggedSession, type UserId } from "@rally/engine";
import { z } from "zod";
import type { CurrentUser } from "../../../../lib/current-user";
import { parseDeletion } from "../../../../lib/deletion";
import { revision } from "../../../../lib/planned-session";

const loggedFields = z.strictObject({
  date: z.string(),
  sport: z.string(),
  sportName: z.string().optional(),
  sessionType: z.string(),
  minutes: z.number(),
  effort: z.number(),
  ratings: z
    .strictObject({
      breathing: z.number().optional(),
      legs: z.number().optional(),
      upperBody: z.number().optional(),
    })
    .optional(),
});
const logEntry = loggedFields.extend({
  plannedSessionId: z.string().optional(),
  /** The log on the plan that this one takes the place of. */
  replaces: z.string().refine(isMintedId).refine(isLoggedSessionId).optional(),
  /** The id to save this one under, once. */
  id: z.string().refine(isMintedId).optional(),
});
const newLog = logEntry.refine(
  ({ plannedSessionId, replaces, id }) =>
    replaces === undefined || (id !== undefined && plannedSessionId !== undefined),
);

/** The whole log, as it is after the change. Its link to a planned session is not part of it. */
const logChange = loggedFields.extend({ id: z.unknown().refine(isLoggedSessionId), revision });

const linkMove = z.strictObject({
  id: z.unknown().refine(isLoggedSessionId),
  plannedSessionId: z.unknown().refine(isPlannedSessionId),
  /** The log on the plan that this one takes the place of. */
  replaces: z.unknown().refine(isLoggedSessionId),
});

export async function writeLoggedSession(
  request: Request,
  db: Database,
  currentUser: (request: Request) => Promise<CurrentUser>,
): Promise<Response> {
  const user = await currentUser(request);
  if (user.kind === "signed-out") return Response.json({ error: "signed out" }, { status: 401 });
  try {
    if (request.method === "DELETE") return await remove(request, db, user.userId);
    const mediaType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
    if (mediaType !== "application/json") {
      return Response.json({ error: "expected JSON" }, { status: 415 });
    }
    const body: unknown = await request.json().catch(() => null);
    switch (request.method) {
      case "PATCH":
        return await moveLink(body, db, user.userId);
      case "PUT":
        return await change(body, db, user.userId);
      default:
        return await saveEntry(body, db, user.userId);
    }
  } catch (error) {
    if (!(error instanceof DatabaseError)) throw error;
    console.error(`${request.method} /api/sessions/logged:`, error.message);
    return Response.json({ error: "database call failed" }, { status: 500 });
  }
}

async function saveEntry(body: unknown, db: Database, userId: UserId): Promise<Response> {
  const entry = newLog.safeParse(body);
  if (!entry.success) return Response.json({ error: "invalid logged session" }, { status: 400 });
  const { replaces, id = newLoggedSessionId(), ...fields } = entry.data;
  const parsed = toLoggedSession({ ...fields, id, userId });
  if (!parsed.ok) {
    return Response.json(
      { error: "invalid logged session", issues: parsed.issues },
      { status: 400 },
    );
  }

  const result =
    replaces === undefined
      ? await saveLoggedSession(db, parsed.value)
      : await saveAttempt(db, parsed.value, replaces);
  switch (result.kind) {
    case "saved":
      return Response.json({ ...parsed.value, revision: FIRST_REVISION }, { status: 201 });
    case "planned-session-not-usable":
      return Response.json({ error: "planned session not found" }, { status: 404 });
    case "planned-session-already-logged":
      return Response.json({ error: "planned session already logged" }, { status: 409 });
    case "already-saved":
      return Response.json(result.session);
    case "deleted":
      return Response.json({ error: "logged session deleted" }, { status: 410 });
    case "first-not-on-plan":
      return anotherOnPlan(result.onPlan);
  }
}

/** `log` is what is on the plan instead, if there is one. */
const anotherOnPlan = (log: object | undefined) =>
  Response.json({ error: "another log on the planned session", log }, { status: 409 });
const notFound = () => Response.json({ error: "logged session not found" }, { status: 404 });
const overtaken = (session: object) =>
  Response.json({ error: "logged session changed", session }, { status: 409 });

async function change(body: unknown, db: Database, userId: UserId): Promise<Response> {
  const entry = logChange.safeParse(body);
  if (!entry.success) return Response.json({ error: "invalid logged session" }, { status: 400 });
  const { revision: seen, ...fields } = entry.data;
  const parsed = toLoggedSession({ ...fields, userId });
  if (!parsed.ok) {
    return Response.json(
      { error: "invalid logged session", issues: parsed.issues },
      { status: 400 },
    );
  }
  const result = await changeLoggedSession(db, parsed.value, seen);
  switch (result.kind) {
    case "changed":
      return Response.json(result.session);
    case "not-found":
      return notFound();
    case "overtaken":
      return overtaken(result.session);
  }
}

async function remove(request: Request, db: Database, userId: UserId): Promise<Response> {
  const named = parseDeletion(request, isLoggedSessionId);
  if (!named.success) return Response.json({ error: "invalid delete" }, { status: 400 });
  const result = await deleteLoggedSession(db, userId, named.data.id, named.data.revision);
  switch (result.kind) {
    case "deleted":
      return new Response(null, { status: 204 });
    case "not-found":
      return notFound();
    case "overtaken":
      return overtaken(result.session);
  }
}

async function moveLink(body: unknown, db: Database, userId: UserId): Promise<Response> {
  const move = linkMove.safeParse(body);
  if (!move.success) return Response.json({ error: "invalid link move" }, { status: 400 });

  const { id, plannedSessionId, replaces } = move.data;
  const result = await movePlanLink(db, userId, plannedSessionId, id, replaces);
  switch (result.kind) {
    case "linked":
      return new Response(null, { status: 204 });
    case "planned-session-not-usable":
      return Response.json({ error: "planned session not found" }, { status: 404 });
    case "logged-session-not-found":
      return notFound();
    case "first-not-on-plan":
      return anotherOnPlan(result.onPlan);
    case "logged-session-linked-elsewhere":
      return Response.json(
        { error: "logged session linked to another planned session" },
        { status: 409 },
      );
  }
}
