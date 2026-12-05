// THROWAWAY: the plain-SQL baseline against a real server through `pg`.
import { randomBytes } from "node:crypto";
import pg from "pg";
import { describe } from "vitest";
import { runContract } from "../../../trial/contract.ts";
import { migrate } from "./migrate.ts";
import { recordRepository, type Sql } from "./repository.ts";

const admin = process.env.TRIAL_DATABASE_URL;

describe.skipIf(!admin)("real server", () => {
  runContract("plain sql, node-postgres", async () => {
    const name = `trial_${randomBytes(6).toString("hex")}`;
    const first = new pg.Client({ connectionString: admin });
    await first.connect();
    await first.query(`create database ${name}`);
    await first.end();
    const url = new URL(admin ?? "");
    url.pathname = `/${name}`;
    const pool = new pg.Pool({ connectionString: url.toString() });
    const sql: Sql = { query: (text, params) => pool.query(text, params), exec: (text) => pool.query(text) };
    await migrate(sql, new URL("../migrations", import.meta.url).pathname);
    const raw = await pool.query("insert into logged_sessions (user_id, date, sport_kind, session_type, minutes, effort) values ('u', '2026-01-05', 'gym', 'x', 1, 1) returning date, logged_at");
    console.log("plain sql node-postgres raw row:", raw.rows[0], Object.prototype.toString.call(raw.rows[0].date));
    await pool.query("delete from logged_sessions");
    return {
      repo: recordRepository(sql),
      close: async () => {
        await pool.end();
        const again = new pg.Client({ connectionString: admin });
        await again.connect();
        await again.query(`drop database ${name} with (force)`);
        await again.end();
      },
    };
  });
});
