# How the rule engine is scored

`pnpm score` prints one score for the rule engine in `packages/engine`, and exits 0 only when every part passes. It runs on the committed head and says whether that head is pushed.

| Part | What it proves |
|---|---|
| Scenarios | Each invented week in `src/scenarios` gets the verdict and the rule IDs that were written by hand from `docs/RULES.md`. The weeks for a new rule are committed before the engine follows it. Others were added later, for a planted bug or a reviewer's finding that the tests had missed. `log.tsv` says which. |
| Generated weeks | The engine and `src/testing/brute-force-checker.ts` give the same verdict, with the same rules and sessions. An agent wrote the checker from the rules document and the types alone. A fresh one brings it up to date after each change of the rules, and wrote it anew when blocked times replaced slots. It imports no function of the engine. The table counts the weeks that broke each rule, so a rule that no week reaches shows as 0. |
| Planted bugs | Each `round-N.json` holds 20 bugs that a fresh agent wrote from the engine's source, without the tests, the scenarios, or the checker. The score plants each one in a copy of the engine and runs the quick tests and the rule table gate. When those pass, it runs the mass tests, which try generated and enumerated input by the thousand. `survivedFirst` keeps the bugs that got through on the first run. The owner changed the rules after rounds 3, 39, and 45. A bug whose code was rewritten since has a `ported` form with the same mistake. A bug is `retired`, with the reason, when the new rules ask for what it does, when it can no longer change a verdict, or when the code that it changed is gone. |
| `pnpm check` | The check that CI runs. |

The engine follows `docs/RULES.md` with blocked times (D83 to D94). Rounds 46 and 47 were written for it, and rounds 48 and 49 for the changes of D92 to D94. Rounds 1 to 45 met an engine with time slots, and most of their bugs are retired for that reason. The bugs that still fit the code are still planted. Rounds 40 to 45 followed the rules of #51 as it merged into `main` at 93b00a3, and the head that they scored in full is 0bb1fdc. From round 4 on, two writers worked at the same time, and from round 6 on each kept to its own files, so that they could not plant the same bug. Each writer read the list of all earlier bugs, but not which of them had survived. The tests that a round met were committed before its bugs were read. A writer's session opens with the branch's last five commit subjects, so a writer could see that a test for, say, dates had been added, but never a test itself. The writer of round 36 said that one such subject made it avoid new literal values. That made its bugs harder to catch, not easier.

For blocked times the owner chose a lighter proof than before: two rounds for each change, where a bug that gets through gets a test. Two rounds in a row with every bug caught can wait until the app uses the engine. Rounds 46 and 47 caught 38 of 40 on their first run, and rounds 48 and 49 caught 39 of 40, so `pnpm score` reports its third part as failed, and exits 1, until two later rounds are fully caught.

The mass tests also read the strings, numbers, and patterns in the engine's own source, and build input around them (`src/testing/constants.ts`). That is how fuzzers find a special case such as a limit of 280 characters. It only suggests input. A bug counts as caught when the engine and the checker then disagree, or when a written expectation fails.

`caught-by.json` names the test that caught each bug at the last `pnpm score --remember`. A score runs that test first, and runs all the others when it no longer fails.

The score measures a copy of the tree that it takes at its start, and it fails when the head or the tree is another one at its end. A test that runs out of time stops the score, because a slow machine must not look like a caught bug.

`log.tsv` has one row per attempt and per decision, with failures. The stack was rebased once, after #51 merged, and the log and the rounds give the commit IDs from after that rebase. They are the commits of #96, which `git fetch origin pull/96/head` brings in. Merging by rebase gives each one a new ID on `main`.

An agreement between the engine and the checker proves that both follow the same reading of the rules. It does not prove that the reading is right. The owner answered the questions O14 to O38 on 2026-12-25, and O39 to O42 on 2026-12-29. O43 in `docs/DECISIONS.md` is still open, and no coach has reviewed the rules.
