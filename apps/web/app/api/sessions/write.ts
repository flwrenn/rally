import {
  changePlannedSession,
  type Database,
  DatabaseError,
  deletePlannedSession,
  FIRST_REVISION,
  isMintedId,
  newPlannedSessionId,
  savePlannedSession,
} from "@rally/db";
import { isPlannedSessionId, toPlannedSession, type UserId } from "@rally/engine";
import { z } from "zod";
import type { CurrentUser } from "../../../lib/current-user";
import { parseDeletion } from "../../../lib/deletion";
import { planChange, planEntry } from "../../../lib/planned-session";

const newPlan = planEntry.extend({
  /** The id to save this one under, once. */
  id: z.string().refine(isMintedId).optional(),
});

export async function writeSession(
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
    return request.method === "PUT"
      ? await change(body, db, user.userId)
      : await add(body, db, user.userId);
  } catch (error) {
    if (!(error instanceof DatabaseError)) throw error;
    return Response.json({ error: "database call failed" }, { status: 500 });
  }
}

const notFound = () => Response.json({ error: "planned session not found" }, { status: 404 });
const overtaken = (session: object) =>
  Response.json({ error: "planned session changed", session }, { status: 409 });

async function add(body: unknown, db: Database, userId: UserId): Promise<Response> {
  const entry = newPlan.safeParse(body);
  if (!entry.success) return Response.json({ error: "invalid planned session" }, { status: 400 });
  const { id = newPlannedSessionId(), ...fields } = entry.data;
  const parsed = toPlannedSession({
    ...fields,
    id,
    userId,
    confirmation: { kind: "entered" },
  });
  if (!parsed.ok) {
    return Response.json(
      { error: "invalid planned session", issues: parsed.issues },
      { status: 400 },
    );
  }
  const result = await savePlannedSession(db, parsed.value);
  return result.kind === "saved"
    ? Response.json({ ...parsed.value, revision: FIRST_REVISION }, { status: 201 })
    : Response.json(result.session);
}

async function change(body: unknown, db: Database, userId: UserId): Promise<Response> {
  const entry = planChange.safeParse(body);
  if (!entry.success) return Response.json({ error: "invalid planned session" }, { status: 400 });
  const { revision, ...fields } = entry.data;
  // The stored confirmation stays, whatever is named here.
  const parsed = toPlannedSession({ ...fields, userId, confirmation: { kind: "entered" } });
  if (!parsed.ok) {
    return Response.json(
      { error: "invalid planned session", issues: parsed.issues },
      { status: 400 },
    );
  }
  const result = await changePlannedSession(db, parsed.value, revision);
  switch (result.kind) {
    case "changed":
      return Response.json({ session: result.session, log: result.log });
    case "not-found":
      return notFound();
    case "overtaken":
      return overtaken(result.session);
  }
}

async function remove(request: Request, db: Database, userId: UserId): Promise<Response> {
  const named = parseDeletion(request, isPlannedSessionId);
  if (!named.success) return Response.json({ error: "invalid delete" }, { status: 400 });
  const result = await deletePlannedSession(db, userId, named.data.id, named.data.revision);
  switch (result.kind) {
    case "deleted":
      return Response.json({ log: result.log });
    case "not-found":
      return notFound();
    case "overtaken":
      return overtaken(result.session);
  }
}
