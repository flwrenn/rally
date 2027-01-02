# Conventions

How code, tests, evidence, and commits are written in rally. For the layout and its boundaries, see `docs/ARCHITECTURE.md`.

## Run the offline checks

Run `pnpm check` before you push. The CI job `offline` runs the same command. The required job `check` passes when `offline` and the [browser tests](../CONTRIBUTING.md#run-the-browser-tests) pass (D82). Keep every offline check in `scripts/check.sh`, including the Python review policy tests.

`pnpm check` never calls a model and never needs the network. The [review check](../.github/review/README.md#check-the-answer) is separate and reads live GitHub records.

## TypeScript

- Strict mode with the flags in `tsconfig.base.json`. `noUncheckedIndexedAccess` is on, so indexing returns `T | undefined` and you handle it.
- No `any`. Biome reports `noExplicitAny` as an error.
- No default exports, except where Next.js or a config file format requires one.
- ES modules only, and an `import()` names its module in a plain string. Biome reports `module.exports`, any reference to `require`, any appearance of `createRequire`, and an `import()` whose target is computed, as errors. The direction gate fails a `.cjs` or `.cts` file in a package. The compiler does not follow a `require` in a TypeScript file or a computed `import()`, so the gate could not check them.
- Parse external data with zod where it enters. See boundary 8 in `docs/ARCHITECTURE.md`.
- Biome formats and lints. Do not hand-format.
- Comments say why: a measurement, a platform quirk, a rejected alternative. Do not narrate what the next line does.

## Tests

- Vitest, with tests beside the code as `*.test.ts`.
- **A bug fix starts with a failing test in its own commit**, `test(scope): reproduce …`, then the fix, `fix(scope): …`. The test commit may be red. The fix and the head of the pull request must be green.
- **Engine work is test-first.** Write the failing test that encodes the rule, then satisfy it.
- **Never weaken a test to make it pass.**
- Assert what a user of the code can observe, not how the code does it.
- **Database tests run on a real PostgreSQL engine.** `openTestDatabase` from `@rally/db/testing` gives a migrated, empty database. Inside `pnpm check` it is PGlite in memory, so the check needs no service. Set `RALLY_TEST_DATABASE_URL` to a PostgreSQL server to run the same tests there, each file in its own database. Do that before a pull request that changes `packages/db`.
- **A browser test covers what only a browser shows**: a flow of several steps, the record after a refresh, a request or an answer that is lost, and a double tap. Write one when you add or change a flow of the week, and when you fix a bug that a person met on the screen. Test a rule or a single function with Vitest, which is faster and names the fault more closely.
- Browser tests are in `apps/web/browser`, one `*.flow.ts` file per kind of flow. `plan` and `log` hold the flows of a plan and its logs, `failure` holds what goes wrong with them, and `unplanned` holds a session that was never planned, with its failures. A new kind, such as editing and deleting, gets a file of its own, also with its failures. `week.ts` holds what a person does on the screen, so that a test reads as a list of steps. `pnpm check` checks their types and does not run them. `pnpm test:browser` does ([how](../CONTRIBUTING.md#run-the-browser-tests)).
- Each browser test gets an empty week, `week`, in which today is Wednesday, and the empty week after it. Put its sessions there, and never delete one that it did not add. End a flow that saves with `expectSaved`, which compares every session of the week on the screen and again after a refresh, so that a lost or doubled log fails the test.
- **Never change a committed migration.** Change `packages/db/src/schema.ts` and generate a new one. From milestone 2 the laptop holds real data.
- **`pnpm score` scores the rule engine.** It runs the scenarios, generated weeks against an independent checker, every planted bug, and `pnpm check`, on the committed head. CI does not run it, because the planted bugs take about half an hour. `packages/engine/proof/README.md` says what each part proves.
- **A gate that has never been seen to fail is not a gate.** Where practical, test the gate. `scripts/check-engine-purity.sh` has a fixture of planted violations, and the check fails if the gate passes that fixture.

## Evals

- **Write a scenario before the code it judges.** A scenario in the repo is invented. The owner's retold weeks stay in a folder of the owner's checkout that git ignores (D69 in `docs/DECISIONS.md`).
- A scenario is one week: the plan, the sessions done, the blocked times, the note, and the day of the request. It adds past logged sessions when a rule reads them. It has automatic checks that every limit holds, plus two or three written expectations.
- A scenario is typed code in `packages/engine`, built with the engine's own types (D69).
- **Rule tests run on every push**, inside `pnpm check`.
- **The model scenario suite runs on demand.** It saves its report in the repo, and the report names the model that produced it. A report without a model name is not a result.
- An eval result proves that the model follows the rules. It does not prove that the rules are sensible. Only a coach's review can say that.

## Evidence

- Every rule carries its evidence grade and citation in code, and `docs/RULES.md` carries the same table.
- **Never raise an evidence grade or a verification level unless you read the source.** When you do, change `docs/EVIDENCE.md`, say what you read, and date it.
- Say which of the three grades a claim rests on whenever you write one down: trial evidence, expert guideline, or convention.
- A new data source needs its terms read and recorded in `docs/DATA-SOURCES.md` before any code uses it.
- Keep real health data out of git: bridge payloads, exports, and anything with the user's numbers. A fixture is invented or reduced to field names.

## Interface copy

- Observations, never instructions. "Carbohydrate was below the band on five of seven days", not "eat more carbohydrate".
- Calories are shown and never flagged.
- No risk or readiness wording, and no colour-coded zones. A notice states what happened.
- A proposal states its assumptions and gives a reason for each change. It never asks a question.
- Use the words in `docs/GLOSSARY.md`.
- Sentence case.

## Dependencies

- Adding a dependency is a design decision. Say why in the pull request.
- Drizzle was chosen at milestone 2 (D41 in `docs/DECISIONS.md`). The sign-in library and the AI SDK are each chosen by a short trial at the milestone that needs them (T6 and T8). Do not install one earlier.
- `pnpm-workspace.yaml` lists every dependency that has a build script, each allowed or denied. pnpm fails the install on one that is not listed.
- `packages/engine` has no dependencies, ever.

## Commits

Conventional Commits, checked by the `commit-msg` hook and by `pnpm check`:

```
type(scope): subject in lowercase, imperative, at most 72 characters

The body says why, wrapped at 72 columns.
```

- Types: `feat fix test docs refactor perf style build ci chore`.
- Scopes, optional: `web`, `engine`, `ai`, `ingest`, `db`, `scripts`, `deps`.
- One logical change per commit. Keep a move and an edit in separate commits.
- Run `scripts/setup.sh` once per clone to turn on the hook.

## Branches and pull requests

- `main` is the only long-lived branch. Branch from it as `type/slug`, for example `feat/bridge-endpoint` or `fix/duplicate-workouts`. The type is the commit type of the branch's main change.
- Merge by rebase. Each commit lands on `main` as it is. A pull request doesn't have to be up to date with `main` (D81).
- When a branch needs a change from `main`, or conflicts with it, rebase onto `origin/main`. Never merge `main` into it. The commit lint rejects merge commits.
- The pull request title follows the commit format. The body follows `.github/pull_request_template.md`.
- Follow the [contribution guide](../CONTRIBUTING.md#review-and-merge) for review and merging. The author merges their own PR. An agent needs the PR author's explicit request to merge.
- The setup commits went directly to `main`, because a new repo has no base to open a pull request against. Every change after setup goes through a pull request.

## Docs

Update the doc in the same pull request as the change it describes. A decision that changes gets a new entry in `docs/DECISIONS.md`. Finish a milestone by marking it done in `docs/ROADMAP.md` with what proved it.
