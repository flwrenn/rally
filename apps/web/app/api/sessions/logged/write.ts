import {
  type Database,
  DatabaseError,
  isMintedId,
  movePlanLink,
  newLoggedSessionId,
  saveAttempt,
  saveLoggedSession,
} from "@rally/db";
import { isLoggedSessionId, isPlannedSessionId, toLoggedSession, type UserId } from "@rally/engine";
import { z } from "zod";
import type { CurrentUser } from "../../../../lib/current-user";

const logFields = z.strictObject({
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
  plannedSessionId: z.string().optional(),
  /** The log on the plan that this one takes the place of. */
  replaces: z.string().refine(isMintedId).refine(isLoggedSessionId).optional(),
  /** The id to save this one under, once. For a log with no plan, or one that replaces another. */
  id: z.string().refine(isMintedId).optional(),
});
const logEntry = logFields.refine(({ plannedSessionId, replaces, id }) =>
  replaces === undefined
    ? id === undefined || plannedSessionId === undefined
    : id !== undefined && plannedSessionId !== undefined,
);

const linkMove = z.strictObject({
  id: z.unknown().refine(isLoggedSessionId),
  plannedSessionId: z.unknown().refine(isPlannedSessionId),
});

export async function writeLoggedSession(
  request: Request,
  db: Database,
  currentUser: (request: Request) => Promise<CurrentUser>,
): Promise<Response> {
  const user = await currentUser(request);
  if (user.kind === "signed-out") return Response.json({ error: "signed out" }, { status: 401 });
  const mediaType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    return Response.json({ error: "expected JSON" }, { status: 415 });
  }

  const body: unknown = await request.json().catch(() => null);
  try {
    return request.method === "PATCH"
      ? await moveLink(body, db, user.userId)
      : await saveEntry(body, db, user.userId);
  } catch (error) {
    if (!(error instanceof DatabaseError)) throw error;
    console.error(`${request.method} /api/sessions/logged:`, error.message);
    return Response.json({ error: "database call failed" }, { status: 500 });
  }
}

async function saveEntry(body: unknown, db: Database, userId: UserId): Promise<Response> {
  const entry = logEntry.safeParse(body);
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
      return Response.json(parsed.value, { status: 201 });
    case "planned-session-not-usable":
      return Response.json({ error: "planned session not found" }, { status: 404 });
    case "planned-session-already-logged":
      return Response.json({ error: "planned session already logged" }, { status: 409 });
    case "already-saved":
      return Response.json(result.session);
    case "first-not-on-plan":
      return Response.json(
        { error: "another log on the planned session", log: result.onPlan },
        { status: 409 },
      );
  }
}

async function moveLink(body: unknown, db: Database, userId: UserId): Promise<Response> {
  const move = linkMove.safeParse(body);
  if (!move.success) return Response.json({ error: "invalid link move" }, { status: 400 });

  const result = await movePlanLink(db, userId, move.data.plannedSessionId, move.data.id);
  switch (result.kind) {
    case "linked":
      return new Response(null, { status: 204 });
    case "planned-session-not-usable":
      return Response.json({ error: "planned session not found" }, { status: 404 });
    case "logged-session-not-found":
      return Response.json({ error: "logged session not found" }, { status: 404 });
    case "planned-session-not-logged":
      return Response.json({ error: "planned session has no log" }, { status: 409 });
    case "logged-session-linked-elsewhere":
      return Response.json(
        { error: "logged session linked to another planned session" },
        { status: 409 },
      );
  }
}
