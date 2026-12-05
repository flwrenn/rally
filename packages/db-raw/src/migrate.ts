// THROWAWAY: what a hand-rolled migration runner costs.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Sql } from "./repository.ts";

export async function migrate(sql: Sql, folder: string): Promise<void> {
  await sql.exec("create table if not exists rally_migrations (name text primary key, applied_at timestamptz not null default now())");
  const applied = new Set((await sql.query("select name from rally_migrations", [])).rows.map((row) => String(row.name)));
  for (const name of readdirSync(folder).filter((file) => file.endsWith(".sql")).sort()) {
    if (applied.has(name)) continue;
    // Not atomic across the file and the bookkeeping row. A real runner needs a transaction and a lock.
    await sql.exec(readFileSync(join(folder, name), "utf8"));
    await sql.query("insert into rally_migrations (name) values ($1)", [name]);
  }
}
