# Architecture

How rally is laid out and which boundaries hold. The reasons are in `docs/DECISIONS.md`. This file names the decision behind each boundary.

**Status: setup only.** The packages exist and are empty. `apps/web` has one health endpoint. Nothing below is built yet unless it says so.

## Layout

```
apps/web/          the Next.js app, the one deployable: pages and the HTTP API
packages/engine/   the deterministic rules engine; imports nothing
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

2. **The engine decides, the model proposes.** The model returns structured edits. The engine rejects any proposal that breaks a limit. No code path applies an edit that the engine has not checked. (D19)

3. **Every data operation goes through an HTTP API.** Each read and write the interface needs is a route handler under `apps/web/app/api`. No Server Actions. Pages use the endpoints and do not import `@rally/db`. A mobile app then uses the same endpoints. (D30)

4. **Database access lives only in `packages/db`.** No other package imports a database client or writes SQL. The library is chosen by trial at milestone 2 (T5).

5. **One "current user" function.** Every route handler gets the user from it. No other code reads a session or assumes a user. It exists from milestone 2, while there is one user, so that sign-in at milestone 6 changes one function (T8).

6. **One "propose edits" function.** It lives in `packages/ai` and is the only entry to a model for replanning. Every model call in the product lives in `packages/ai`, behind one interface, so that the provider or the endpoint can change in one place (D31, T6).

7. **The model receives summaries with no name and no email.** (D31)

8. **Parse at the boundary with zod.** HTTP request bodies, bridge payloads, imported files, model output, and environment configuration are parsed where they enter. Code inside the boundary trusts its types. (D28)

9. **AI-extracted data is unusable until confirmed.** The data model carries the confirmation state. Imported data is trusted on arrival. (D9)

10. **Every rule carries its ID, kind, evidence grade, and citation in code.** `docs/RULES.md` holds the same table. (D23)

11. **Nothing is specific to one host.** The app ships as a container. It reads its configuration from the environment and uses no host-only service. (D32)

## Not decided here

The dependency direction between `packages/ai`, `packages/ingest`, `packages/db`, and `packages/engine`, the shape of an edit, and the database schema are designed at the milestone that first needs them.
