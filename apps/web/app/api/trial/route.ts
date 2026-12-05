// THROWAWAY: proves the database package builds into a route handler.
import { connect } from "@rally/db";

export async function GET(): Promise<Response> {
  const url = process.env.DATABASE_URL;
  if (!url) return Response.json({ error: "database not configured" }, { status: 503 });
  const db = connect(url);
  try {
    return Response.json(await db.record.week("trial-user", "2026-01-05", "2026-01-11"));
  } finally {
    await db.close();
  }
}
