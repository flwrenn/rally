# rally

A web app for dedicated multi-sport athletes. It keeps a persistent training record, shows progress, and restructures the current week on request when sessions are missed.

You bring your own plan. The app never generates one. When you ask, a model proposes more than one version of the week through structured edits (drop, move, substitute). A deterministic engine rejects any proposal that breaks a limit, and you accept one whole proposal or reject them all. What you see when fewer than two proposals pass is [still open](docs/DECISIONS.md#open-questions).

## Status

Milestone 2 is under way. The weekly plan shows Monday through Sunday in the browser's local calendar. You can add planned sessions by hand and change a single session's tier. The database also stores logged sessions and Apple Health samples. The logging card, comparison of planned and completed sessions, and daily nutrition totals are still to come. See the [roadmap](docs/ROADMAP.md).

## What the rules rest on

**No coach has reviewed the rules yet.** A coach's review is planned and has no date. Until it happens, treat every rule as the authors' judgment.

Rally's honest description is "standard records, labelled rules". The records use published units. Almost no replanning rule has a trial behind it, so each rule carries a grade that says where it comes from.

| Grade | Claims that rest on it |
|---|---|
| Trial evidence | Load as effort × minutes, for endurance and team sport. The support is weaker for strength, and nothing is published for climbing. Ratings for breathing, legs, and upper body, in team sports only. Keeping strength and endurance sessions 3 to 6 hours apart with strength first, for the lower body only. The choice to show no risk or readiness score, because the popular load ratios failed their trials. |
| Expert guideline | The carbohydrate and protein bands in g/kg per day. |
| Convention | Every limit the engine enforces: never adding a session that you did not ask for, fixed sessions, slots and the sports they allow, key sessions before optional ones, and offering a lighter week when your note mentions pain, injury, illness, or an emergency sign. The three tiers. Adding load up across sports. Avoiding two high days in a row for one body area. Putting a run before a gym session when the run matters more. Dropping a missed session when the week is full. Every rule that involves climbing. |

Two limits on that table:

- **The research read abstracts and vendor pages, not full papers.** Each source in [docs/EVIDENCE.md](docs/EVIDENCE.md) carries how far it was verified. The carbohydrate and protein band values come from recall of the guidelines and are not yet read from the source.
- **The eval suite will prove that the model follows the rules.** It cannot prove that the rules are sensible.

The full table, with a citation for each rule, is in [docs/RULES.md](docs/RULES.md).

Rally is a training tool. It gives no medical or dietary advice. Its notices state what happened and never tell you what to do.

## Setup

New contributor? [Run a fictional week and pick a task](CONTRIBUTING.md). The demo needs no access to the owner's data.

Use Node 24 and pnpm at the versions in `package.json`. The offline review tests in `pnpm check` also need Python 3.11 or newer.

```sh
pnpm install
scripts/setup.sh   # turns on the commit-msg hook, once per clone
pnpm check         # the offline CI checks
pnpm dev           # the web app on localhost
```

The record needs PostgreSQL. Before storing real data, set up [nightly encrypted backups over SSH on the tailnet](docs/BACKUPS.md) and rehearse a restore. Set `DATABASE_URL` to a `postgres://` URL, then apply the committed migrations:

```sh
DATABASE_URL=postgres://… node scripts/db-migrate.ts
```

Without `DATABASE_URL` the app still runs. Session reads and new bridge data posts that need storage return 503. See [the bridge setup](docs/APPLE-HEALTH-BRIDGE.md#configuration) for importing trial receipts before the first live database write.

## Layout

```
apps/web/          the Next.js app, the one deployable: pages and the HTTP API
packages/engine/   the deterministic core: the record's types and the rules engine; imports nothing
packages/ai/       every model call, behind one interface
packages/ingest/   parsing of what arrives: the Apple Health bridge, export files
packages/db/       all database access
scripts/           the offline CI checks
docs/              decisions, rules, evidence, and conventions
```

## Docs

| Document | What it holds |
|---|---|
| [docs/ROADMAP.md](docs/ROADMAP.md) | The milestones and what makes each one done |
| [docs/DECISIONS.md](docs/DECISIONS.md) | What is settled, what a trial decides, what is open |
| [docs/RULES.md](docs/RULES.md) | The replanner's limits and preferences, with grades and citations |
| [docs/EVIDENCE.md](docs/EVIDENCE.md) | The literature review and how far each source was verified |
| [docs/DATA-SOURCES.md](docs/DATA-SOURCES.md) | Platform terms: which data rally may use, and why not Strava |
| [docs/PRIVACY-AND-HOSTING.md](docs/PRIVACY-AND-HOSTING.md) | Data protection, model access, hosting, and the checklist before a second user |
| [docs/GLOSSARY.md](docs/GLOSSARY.md) | The project's terms |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | The layout and the boundaries that hold |
| [docs/CONVENTIONS.md](docs/CONVENTIONS.md) | How code, tests, evidence, and commits are written |

## Licence

rally is open source under the [MIT licence](LICENSE).
