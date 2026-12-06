import { connectDatabase, type Database } from "@rally/db";
import { z } from "zod";

function isPostgresUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const { protocol } = new URL(value);
  return protocol === "postgres:" || protocol === "postgresql:";
}

const databaseEnvSchema = z.object({
  DATABASE_URL: z.string().refine(isPostgresUrl, "must be a postgres:// or postgresql:// URL"),
});

export type DatabaseConfigResult = { ok: true; url: string } | { ok: false; problems: string[] };

/** A problem names the variable and never its value, which holds a password. */
export function parseDatabaseConfig(env: Record<string, string | undefined>): DatabaseConfigResult {
  const parsed = databaseEnvSchema.safeParse(env);
  if (!parsed.success) {
    return {
      ok: false,
      problems: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    };
  }
  return { ok: true, url: parsed.data.DATABASE_URL };
}

export type DatabaseResult = { ok: true; db: Database } | { ok: false; problems: string[] };

// node-postgres keeps a pool of connections, and a process needs one pool. It
// opens no connection until the first query, so a server that is down shows
// in that query and not here.
let connected: Database | undefined;

/**
 * The database of this server process, connected on the first call that finds
 * a usable DATABASE_URL. An endpoint that needs no database never calls this,
 * so it runs without one.
 */
export function database(env: Record<string, string | undefined>): DatabaseResult {
  if (connected !== undefined) return { ok: true, db: connected };
  const config = parseDatabaseConfig(env);
  if (!config.ok) return config;
  connected = connectDatabase(config.url).db;
  return { ok: true, db: connected };
}
