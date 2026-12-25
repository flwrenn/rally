# Agent instructions

This file says how to work in rally. Project facts go in `docs/`.

## Orientation

Read the document that matches the moment. Do not guess from this file.

| When | Read |
|---|---|
| Claiming an issue, coordinating agents, opening or reviewing a PR | `CONTRIBUTING.md` |
| Starting work, or tempted by a later milestone | `docs/ROADMAP.md` |
| Asking what was decided, why, or what is still open | `docs/DECISIONS.md` |
| Touching the replanner, a rule, or an eval scenario | `docs/RULES.md` |
| Citing a study, a threshold, or a guideline band | `docs/EVIDENCE.md` |
| Adding or changing a data source | `docs/DATA-SOURCES.md` |
| Choosing which service to connect next | `docs/INTEGRATIONS.md` |
| Touching the bridge endpoint, the shortcut, or the list of Health types | `docs/APPLE-HEALTH-BRIDGE.md` |
| Touching consent, export, delete, hosting, or the model provider | `docs/PRIVACY-AND-HOSTING.md` |
| Designing, implementing, or reviewing Rally UI | `docs/design/DESIGN.md` and `docs/design/AGENT-WORKFLOW.md` |
| Updating or repairing the app that holds the real record | `docs/LAPTOP.md` |
| Naming a thing in code, interface copy, or a commit | `docs/GLOSSARY.md` |
| Adding a package, an import across packages, or an endpoint | `docs/ARCHITECTURE.md` |
| Writing code or a test, branching, or committing | `docs/CONVENTIONS.md` |

## Judgment calls

- A decision in `docs/DECISIONS.md` is settled. Reopen it only with new evidence: a failed prototype, a changed platform term, or a source read in full.
- One milestone at a time. File an issue for anything that belongs to a later one.
- Where a decision is marked "by trial", prototype it at its milestone and recommend from what you observed. Do not choose from memory.
- When a doc and the running code disagree, believe the code, and fix the doc in the same pull request.

## Working together

- The project owner is `@flwrenn`. The person running an agent may be a contributor. Route owner decisions through the issue when the owner is absent.
- Before editing, confirm the issue is assigned to the developer you're helping and check for overlapping work. Stay within the issue's scope. Agree on shared interfaces there. Use a separate worktree for each concurrent writer.
- Open a draft PR on the first push. Use `Closes #<number>` in the description only when merging into `main` will finish that issue. Let the merge close it.
- Follow the [board workflow](CONTRIBUTING.md#track-work-on-the-board). Leave **Ready** to a human, and never move a card to **Done**, because the board can close its issue. Report any card move you lack permission to make. Never close or reopen an issue because a card moved.
- Keep decisions and handoffs in the repository or issue. Report what you verified and what remains. Never claim a human review or approve on a person's behalf.
- Follow the [review routine](.github/review/README.md) for every pull request. Before merging into `main`, [check the answer](.github/review/README.md#check-the-answer). The owner's merge skips the approval rule without a prompt, so GitHub won't stop you (D73). Merge a pull request only when its author explicitly asks. For the owner's own pull requests, the owner's standing instruction counts (D91). Never submit an approving review, and never post `@coderabbitai approve` or `@coderabbitai resolve`: an approval on `main` comes from CodeRabbit or the owner (D55).
- Use `pnpm demo` for contributor work. Keep real records, credentials, bridge receipts and backups out of agent context.

## Needs the project owner

- The entries under "Left to the user" in `docs/DECISIONS.md`. Ask. Do not decide them.
- Adding a dependency. Say why first.
- Changing a limit, a preference, or a boundary in `docs/ARCHITECTURE.md`. Write the decision entry first.

## Never

- Never raise an evidence grade or a verification level unless you read the source. Say what you read.
- Never use the Strava API or an unofficial Yazio API, including for the user's own data.
- Never add a data source before its terms are read and recorded in `docs/DATA-SOURCES.md`.
- Never commit real health data: bridge payloads, exports, or anything with the user's numbers.
- Never send a name or an email to the model.
- Never let `packages/engine` import anything but its own files.
- Never write interface copy that instructs, flags calories, or names a risk. State what happened.
- Never weaken a test to make it pass.

## Before pushing

Run `pnpm check`. CI runs it as the `check` job. If you changed `apps/web` or `packages/db`, also run `pnpm test:browser`, which CI runs as the `browser` job. After you push, read the result of both.
