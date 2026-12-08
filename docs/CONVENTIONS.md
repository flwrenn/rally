# Conventions

How code, tests, evidence, and commits are written in rally. For the layout and its boundaries, see `docs/ARCHITECTURE.md`.

## One command equals CI

Run `pnpm check` before you push. CI runs the same command and nothing else. If a check exists only in CI or only on your machine, move it into `scripts/check.sh`.

`pnpm check` never calls a model and never needs the network.

## TypeScript

- Strict mode with the flags in `tsconfig.base.json`. `noUncheckedIndexedAccess` is on, so indexing returns `T | undefined` and you handle it.
- No `any`. Biome reports `noExplicitAny` as an error.
- No default exports, except where Next.js or a config file format requires one.
- ES modules only, and an `import()` names its module in a plain string. Biome reports `module.exports`, any use of the names `require`, `createRequire` and `getBuiltinModule`, `module.require`, an import of `node:module` for more than its types, an `import()` whose target is computed, a module name or an identifier written with an escape, and a key in brackets that spells a letter with one, as errors. The direction gate fails a `.cjs` or `.cts` file in a package. The compiler follows none of these, so the gate could not check them.
- Parse external data with zod where it enters. See boundary 8 in `docs/ARCHITECTURE.md`.
- Biome formats and lints. Do not hand-format.
- Comments say why: a measurement, a platform quirk, a rejected alternative. Do not narrate what the next line does.

## Tests

- Vitest, with tests beside the code as `*.test.ts`.
- **A bug fix starts with a failing test in its own commit**, `test(scope): reproduce …`, then the fix, `fix(scope): …`. The test commit may be red. The fix and the head of the pull request must be green.
- **Engine work is test-first.** Write the failing test that encodes the rule, then satisfy it.
- **Never weaken a test to make it pass.**
- Assert what a user of the code can observe, not how the code does it.
- **A gate that has never been seen to fail is not a gate.** Where practical, test the gate. `scripts/check-engine-purity.sh` has a fixture of planted violations, and the check fails if the gate passes that fixture.

## Evals

- **Write a scenario before the code it judges.** Start from the user's real missed weeks.
- A scenario is one week: the plan, the sessions done, the availability, and the note. It has automatic checks that every limit holds, plus two or three written expectations.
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
- Drizzle, the sign-in library, and the AI SDK are each chosen by a short trial at the milestone that needs them (T5, T6, and T8 in `docs/DECISIONS.md`). Do not install one earlier.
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
- Update a branch by a rebase onto `origin/main`. Never merge `main` into it. The commit lint rejects merge commits.
- The pull request title follows the commit format. The body follows `.github/pull_request_template.md`.
- The user merges. Do not merge a pull request unless the user asks.
- The setup commits went directly to `main`, because a new repo has no base to open a pull request against. Every change after setup goes through a pull request.

## Docs

Update the doc in the same pull request as the change it describes. A decision that changes gets a new entry in `docs/DECISIONS.md`. Finish a milestone by marking it done in `docs/ROADMAP.md` with what proved it.
