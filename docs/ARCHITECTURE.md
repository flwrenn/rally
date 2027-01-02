# Architecture

How rally is laid out and which boundaries hold. The reasons are in `docs/DECISIONS.md`. This file names the decision behind each boundary.

**Milestone 2 is under way.** The Apple Health bridge trial closed milestone 1 (`docs/APPLE-HEALTH-BRIDGE.md`). The record stores planned sessions, logged sessions, Apple Health samples, and daily totals for the current user. The web app shows the week as planned and done with four nutrition totals per day, accepts planned sessions and tier corrections, logs the session that carried out a planned session, and receives live bridge reads. A local command imports existing receipts through the same repository.

## Layout

```
apps/web/          the Next.js app, the one deployable: pages and the HTTP API
packages/engine/   the deterministic core: the record's types and the rules engine; imports nothing
packages/ai/       every model call, behind one interface
packages/ingest/   parsing of what arrives: the Apple Health bridge, export files
packages/db/       all database access
scripts/           the check that equals CI, and the gates it runs
docs/              decisions, rules, evidence, and conventions
```

A new file goes in the package its main concern belongs to. Add a package only when no existing one fits, and record the reason in `docs/DECISIONS.md`.

## Boundaries

Each boundary keeps one later choice cheap or one claim testable. Do not work around one. Change it with a decision entry.

1. **The engine imports nothing.** Files under `packages/engine/src` import only relative paths, and `packages/engine/package.json` declares no dependencies. No framework, no database, no network, no file system. Everything the engine needs arrives as an argument. `scripts/check-engine-purity.sh` enforces it, and `scripts/check.sh` proves the gate rejects a fixture of planted violations. Built at setup. (D29)

2. **The engine decides, the model proposes.** The model returns structured edits. The engine rejects any proposal that breaks a limit. No code path applies an edit that the engine has not checked. The engine checks each edit against the week as the model's stated assumptions describe it, and it does not check the model's reading of the note. (D19, D63)

3. **Every data operation goes through an HTTP API.** Each read and write the interface needs is a route handler under `apps/web/app/api`. No Server Actions. Pages use the endpoints and do not import `@rally/db`. A mobile app then uses the same endpoints. At `/api/sessions`, GET lists sessions in a date range, POST adds a planned session by hand, PUT changes one and DELETE deletes one. A new one can come with an id from the client. The same id is saved once, and a repeat is answered with the session that is stored. After a delete, a repeat adds the session again, because only the ids of deleted logs are kept. At `/api/sessions/logged`, POST logs a completed session, optionally linked to one planned session. A log can come with an id from the client, and one that takes the place of the log on the plan has to. The same id is saved once, and a repeat is answered with the log that is stored. GET answers with one log by its id, and says when it was deleted. PUT changes a log, except for its link to a planned session, and DELETE deletes one. Each listed session has a `revision`. It rises with each change, and a log's also when its link moves. A PUT or a DELETE names the one it saw. When the session was changed since, it is refused with the session as it is stored (D90). PATCH moves a planned session's link from the log that holds it to another log (D43). It names both logs, and a third one that is on the plan by then stays there. `GET /api/daily-totals` lists the stored daily totals of every type in a date range. A `route.ts` stays thin, and its logic is a function beside it that takes the request, the database, and the current-user function as arguments. (D30)

4. **Database access lives only in `packages/db`.** No other package imports a database client or writes SQL. The library is Drizzle on PostgreSQL (D41). Other packages hold a `Database` handle and call functions that take and return the engine's types. A row becomes an engine type through the engine's own constructors, so no rule of the record is written twice. No raw database error leaves the package. PostgreSQL prints the refused row in an error's detail, so `DatabaseError` carries the SQLSTATE and the constraint name, or the network code, and nothing else. One more case uses it: a stored row that the engine refuses, which no function of the package writes. That error names the session's id, if the row has one, and the refused fields. The tables are in `packages/db/src/schema.ts`. `pnpm --filter @rally/db generate` writes a migration from a change to that file. Built at milestone 2 for planned and logged sessions. `deleted_logged_sessions` keeps the ids of deleted logs. A save writes its log first and then looks for the id there, in one transaction. The other order missed a delete that was still running, and the log came back. A version of the app from before this table raises no revision and looks for no deleted id, so it must not write to that database once a newer version has. Update the app in the order that `docs/LAPTOP.md` gives, and do not go back to an older version without a backup from before.

5. **One "current user" function.** Every route handler gets the user from it. No other code reads a session or assumes a user. It exists from milestone 2, while there is one user, so that sign-in at milestone 6 changes one function (T8). Built at milestone 2: `currentUser` in `apps/web/lib/current-user.ts` answers signed in or signed out. Today it always answers signed in, as the one user. A handler handles both answers now, so sign-in changes the function and no handler.

6. **One "propose edits" function.** It lives in `packages/ai` and is the only entry to a model for replanning. Every model call in the product lives in `packages/ai`, behind one interface, so that the provider or the endpoint can change in one place (D31, T6).

7. **The model receives summaries with no name and no email.** (D31)

8. **Parse at the boundary with zod.** HTTP request bodies, bridge payloads, imported files, model output, and environment configuration are parsed where they enter. Code inside the boundary trusts its types. (D28)

9. **AI-extracted data is unusable until confirmed.** The data model carries the confirmation state. Imported data is trusted on arrival. Built for planned sessions at milestone 2: An `UnconfirmedPlannedSession` is not assignable to a `PlannedSession`, and `confirmPlannedSession` turns one into the other. What the model reads in the note can shape a proposal, or bring up the pointer to medical help or a professional, before the user confirms it. It changes nothing in the record until the user accepts a proposal. (D9, D39, D63, D64)

10. **Every rule carries its ID, kind, evidence grade, and citation in code.** `docs/RULES.md` holds the same table. (D23)

11. **Nothing is specific to one host.** The app ships as a container. It reads its configuration from the environment and uses no host-only service. The container is not built yet, so milestone 2 runs from a checkout ([#80](https://github.com/flwrenn/rally/issues/80)). (D32, D80)

12. **Dependencies point at the engine.** A package imports only the workspace packages in its row, and only by their names: no path leaves a package. `packages/db`, `packages/ingest`, and `packages/ai` never import each other. `scripts/check-dependency-direction.ts` enforces the table, and `scripts/check.sh` proves the gate rejects a fixture of planted violations. A package that is not in the table fails the gate, so a new package needs a decision entry and a new row. Built at milestone 2. (D36)

    The gate does not read source text. It asks the TypeScript compiler which file every import reaches, and applies the table to the answer, so how an import is spelled does not matter. It follows a path the compiler leaves unresolved, as for a stylesheet, and a path to a file that the compiler reads through a declaration file beside it. It also reads each package's `package.json` for the dependencies it declares, and every `package.json` in a package, nested ones too, for every target of an `imports` entry, which may name a file of the package or an installed dependency and nothing else, and the entry fields `main`, `module`, `browser`, `types`, `typings` and `exports`, which must stay inside the package. A `browser` field that maps one module onto another follows the rule for `imports`. It fails a source file that the compiler does not read, as a `postcss.config.mjs` until the package's tsconfig sets `allowJs` and includes it, a CommonJS file, an allowed package reached under another name, and a `tsconfig.json` that names a file outside its package. The compiler does not follow a `require` in a TypeScript file, nor an `import()` whose target is computed, so two lint plugins in `scripts/lint` report as errors any reference to `require`, any appearance of `createRequire`, and an `import()` whose target is computed. As a member, `require` is an ordinary name and passes. `scripts/check.sh` proves that they reject planted files.

    The gate is built to stop a mistake and a shortcut, not an author who sets out to hide an import (D36). So it reads modules and `package.json` files, and these stay unseen: what a stylesheet itself imports, since only `apps/web` holds stylesheets and it may depend on every package; a module loaded with neither an import nor one of the two names, as through `globalThis`, `new Function`, `module.require` or `process.getBuiltinModule`; a file of a kind that only a bundler compiles, as `.mdx`; a path handed to a test tool, as `vi.importActual("../../db/src/ids.ts")` with no type argument; an alias that only a bundler resolves, as `turbopack.resolveAlias` in the Next.js config, `resolve.alias` in a Vitest config, or an exact `paths` key with a query after it, as `"@sample?raw"`, which the compiler does not match to the key; and a spelling or a file layout chosen to get past the gate or the lint, as a name written with an escape, a module named by a `file:` URL, a file with no extension beside a declaration file, a link behind a star in a `package.json`, or a `biome-ignore` comment above a banned line. None of these is a defect of the gate.

    | Package | May import |
    |---|---|
    | `packages/engine` | Nothing |
    | `packages/db` | `@rally/engine` |
    | `packages/ingest` | `@rally/engine` |
    | `packages/ai` | `@rally/engine` |
    | `apps/web` | `@rally/engine`, `@rally/db`, `@rally/ingest`, `@rally/ai` |

    The record's types live in `packages/engine/src/record`, as plain types, guards, and pure constructor functions. Every other package takes them from there. The engine has no zod, so a boundary parses with zod first and then calls the engine's guards and constructor functions (boundary 8). `toPlannedSession` and `toLoggedSession` hold the rules of the record once and report every field they refuse.

## Patterns

Rally names a design pattern only where the pattern keeps one later change cheap. (D37)

| Pattern | What it means here | The later change it keeps cheap |
|---|---|---|
| Ports and adapters | The engine is the core and knows no other package. `packages/db`, `packages/ingest`, and `packages/ai` are adapters: each one translates between the engine's types and one outside system. `apps/web` connects them. | A new database library, data source, or model provider changes one package (T5, milestone 8, D31). |
| Repository | `packages/db` exports functions that take and return the engine's types. No other package sees a table, a row, or the database library. | A change of library or of schema stays inside `packages/db` (T5). |
| One adapter per data source | `packages/ingest` has one module per source. Every module produces the same record type. Extract the shared shape when a second source exists, not before. | A new source adds one module (milestone 8). |
| State as a type | AI-extracted data is either unconfirmed or confirmed, and the two are different types. A function that uses the record accepts only the confirmed type. The engine may check a proposal against assumptions that the user has not confirmed yet (D63). | Plan import cannot use unconfirmed data by mistake (boundary 9, milestone 4). |

Write these with functions and tagged unions, not class hierarchies. A tagged union is a union of object types that one literal field tells apart. Rally does not use Singleton, Abstract Factory, Visitor, Mediator, or an event bus.

The bridge applies one Health type at a time. The engine defines the covered interval and counts copies at its boundary. The database uses one `health_reads` row per user and type to order writes. Each transaction advances that row and replaces the covered `health_samples` together. The original offsets survive for the diary day. The index uses the start instant so different offsets for the same time compare equal. The same transaction recomputes the daily totals of every diary day whose samples it removed or added, through the engine's `dailyTotals` (D50, D51). `scripts/daily-totals-rebuild.ts` recomputes them all from the stored samples.

Milestone 3 decides how a rule and an edit are shaped in code.

## Not decided here

The shape of an edit is designed at the milestone that first needs it. Daily totals are stored in `daily_totals`, beside the individual samples stored under the T1 recommendation in `docs/APPLE-HEALTH-BRIDGE.md`. The week view shows four of them per diary day: calories, carbohydrate, protein, and fat, listed in `apps/web/lib/nutrition.ts`. How the other totals are shown is designed with the view that first needs them.
