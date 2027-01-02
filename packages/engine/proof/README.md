# How the rule engine is scored

`pnpm score` prints one score for the rule engine in `packages/engine`, and exits 0 only when every part passes. It runs on the committed head and says whether that head is pushed.

| Part | What it proves |
|---|---|
| Scenarios | Each invented week in `src/scenarios` gets the verdict and the rule IDs that were written by hand from `docs/RULES.md`. The first 62 were committed before the engine existed, and the weeks for a changed rule before the engine followed it. Others were added later, such as `note-slot-lost-and-still-overlapping`, which shows a mistake of the engine that a generated week had found. `log.tsv` has the reason for each. |
| Generated weeks | The engine and `src/testing/brute-force-checker.ts` give the same verdict, with the same rules and sessions. An agent wrote the checker from the rules document and the types alone, and a fresh one brought it up to date after each of the two times that #51 changed the rules. After the review of #69, the engine's own author changed two definitions in it: what an accent is, and what a blank text is. Those two are no independent reading. It imports no function of the engine. The table counts the weeks that broke each rule, so a rule that no week reaches shows as 0. |
| Planted bugs | Each `round-N.json` holds 20 bugs that a fresh agent wrote from the engine's source, without the tests, the scenarios, or the checker. The score plants each one in a copy of the engine and runs the quick tests and the rule table gate. When those pass, it runs the mass tests, which try generated and enumerated input by the thousand. `survivedFirst` keeps the bugs that got through on the first run. The owner changed the rules after round 3 and again after round 39. A bug whose code was rewritten since has a `ported` form with the same mistake. A bug is `retired`, with the reason, when the new rules ask for what it does or when it can no longer change a verdict. |
| `pnpm check` | The check that CI runs. |

The engine follows the rules of #51 as it merged into `main` at 93b00a3. Rounds from 40 on were written for that engine. From round 4 on, two writers worked at the same time, and from round 6 on each kept to its own files, so that they could not plant the same bug. Each writer read the list of all earlier bugs, but not which of them had survived. The tests that a round met were committed before its bugs were read. A writer's session opens with the branch's last five commit subjects, so a writer could see that a test for, say, dates had been added, but never a test itself. The writer of round 36 said that one such subject made it avoid new literal values. That made its bugs harder to catch, not easier.

The mass tests also read the strings, numbers, and patterns in the engine's own source, and build input around them (`src/testing/constants.ts`). That is how fuzzers find a special case such as a limit of 280 characters. It only suggests input. A bug counts as caught when the engine and the checker then disagree, or when a written expectation fails.

`caught-by.json` names the test that caught each bug at the last `pnpm score --remember`. A score runs that test first, and runs all the others when it no longer fails.

The score measures a copy of the tree that it takes at its start, and it fails when the head or the tree is another one at its end. A test that runs out of time stops the score, because a slow machine must not look like a caught bug.

`log.tsv` has one row per attempt and per decision, with failures. The stack was rebased once, after #51 merged, and the log and the rounds give the commit IDs from after that rebase.

An agreement between the engine and the checker proves that both follow the same reading of the rules. It does not prove that the reading is right. The owner has not confirmed the readings (O15 to O38 in `docs/DECISIONS.md`), and no coach has reviewed the rules.
