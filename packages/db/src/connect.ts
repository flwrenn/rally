// THROWAWAY: the production connection, node-postgres.
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { recordRepository } from "./repository.ts";

export function connect(url: string) {
  const db = drizzle(url);
  return {
    record: recordRepository(db),
    migrate: (migrationsFolder: string) => migrate(db, { migrationsFolder }),
    close: () => db.$client.end(),
  };
}
