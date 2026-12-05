import { PGlite } from "@electric-sql/pglite";
import { runContract } from "../../../trial/contract.ts";
import { migrate } from "./migrate.ts";
import { recordRepository, type Sql } from "./repository.ts";

runContract("plain sql on pglite", async () => {
  const client = new PGlite();
  const sql: Sql = {
    query: (text, params) => client.query<Record<string, unknown>>(text, params),
    exec: (text) => client.exec(text),
  };
  await migrate(sql, new URL("../migrations", import.meta.url).pathname);
  return { repo: recordRepository(sql), close: () => client.close() };
});
