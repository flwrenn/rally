import { expect, test } from "vitest";
import { database, parseDatabaseConfig } from "./database";

// Invented. No test connects with it.
const url = "postgres://rally:invented-password@db.rally.test:5432/rally";
const problem = "DATABASE_URL: must be a postgres:// or postgresql:// URL";

test.each([url, "postgresql://rally@db.rally.test/rally"])("%s is accepted", (value) => {
  expect(parseDatabaseConfig({ DATABASE_URL: value })).toEqual({ ok: true, url: value });
});

test("a missing variable is named", () => {
  const result = parseDatabaseConfig({});

  expect(result).toMatchObject({ ok: false });
  expect(result.ok ? [] : result.problems).toEqual([expect.stringContaining("DATABASE_URL")]);
});

test.each([
  "",
  "not a url, with invented-password in it",
  "mysql://rally:invented-password@db.rally.test/rally",
  "https://rally:invented-password@db.rally.test/rally",
  "postgres://rally:%FF@db.rally.test/rally",
])("the value %j is refused without echoing it", (value) => {
  const result = parseDatabaseConfig({ DATABASE_URL: value });

  expect(result.ok ? [] : result.problems).toEqual([problem]);
});

// One test, in this order: the module keeps the database it opened, so a call
// without a usable URL gives none only before the first call that has one.
test("no usable URL gives no database, and the first call that has one opens the only one", () => {
  expect(database({})).toMatchObject({ ok: false });
  expect(database({ DATABASE_URL: "mysql://db.rally.test/rally" })).toEqual({
    ok: false,
    problems: [problem],
  });

  const first = database({ DATABASE_URL: url });
  const second = database({ DATABASE_URL: url });

  expect(first).toMatchObject({ ok: true });
  expect(second.ok && first.ok && second.db === first.db).toBe(true);
});
