# Contribute to Rally

## Run a fictional week

Use Node 24 and the pnpm version in [package.json](package.json). The offline tests in `pnpm check` need Python 3.11 or newer. The demo also needs Bash and the PostgreSQL server tools `initdb` and `pg_ctl` on your PATH. Run it as a regular user on macOS or Linux.

From a fresh clone, run these commands.

```sh
pnpm install --frozen-lockfile
scripts/setup.sh
pnpm check
pnpm demo
```

Open [the weekly plan](http://127.0.0.1:3100). Look for Easy run on Monday, Strength on Wednesday and Technique on Friday. Click a day to open it below the week. Change Wednesday's tier and refresh. The change should stick.

Press Ctrl-C to stop the demo. Restart it with `pnpm demo`. Wednesday should be Optional again. Each run creates a temporary PostgreSQL cluster on a private socket, ignores your usual database URL and disables the bridge. Monday shows its logged session inside the plan. Wednesday and Friday have no log. Monday and Thursday show invented nutrition totals. Thursday has no protein total and a fat total of 0 g.

## Run the browser tests

The browser tests click through the week in Chromium, at a desktop and a phone size. They need what the demo needs, and a browser that you download once per Playwright version.

```sh
pnpm --filter @rally/web exec playwright install --only-shell --no-remove chromium
pnpm test:browser
```

On Linux, add `--with-deps` to the install command. It installs the system libraries that Chromium needs and can ask for your sudo password. `--no-remove` keeps the browsers that other projects on your machine use. The command builds the app, starts it on a free port with a database of its own, runs the tests and removes the database, also when a test fails or you press Ctrl-C. Add words from a test's name to run only that test, as in `pnpm test:browser -g "double tap"`.

A failed test prints the path of a screenshot and a trace, which replays the test step by step. The command below opens the trace in your own browser. In CI, the `browser` job keeps both for 7 days as `browser-test-results`.

```sh
apps/web/node_modules/.bin/playwright show-trace --port 0 PATH_TO_TRACE_ZIP
```

## Use invented data

Use invented data in tests, screenshots, issue reports and agent conversations. Keep the live app, exports, backups, tokens and personal database out of your development environment. The app still treats every request as the same athlete.

## Pick a task

1. Read the [current milestone](docs/ROADMAP.md#milestone-2-the-record) and [work queue](docs/MILESTONE-2.md). Check [open issues](https://github.com/flwrenn/rally/issues) and [pull requests](https://github.com/flwrenn/rally/pulls) for overlap.
2. If the task has no issue yet, open one with the [task template](.github/ISSUE_TEMPLATE/task.md). Include the acceptance criteria, exclusions, decisions and dependencies. For a shared API, agree on example requests, responses and errors in the issue first.
3. Before starting work, assign the issue to yourself. If someone else owns it, agree on a handoff first.
4. Follow the [branch and test conventions](docs/CONVENTIONS.md). Give each issue one human owner and one delivery branch. Give concurrent writers separate worktrees. Agree on who edits shared files, especially the schema, migrations and lockfile.
5. Give your agent the issue and [AGENTS.md](AGENTS.md). Keep handoffs in the issue. Record the branch, what works, what remains and any blocker. A teammate should be able to resume without your chat history.

Choose implementation details within the agreed scope. Bring changes to dependencies, product decisions or architecture to the project owner before implementation. File unrelated work separately. Agree on a handoff before changing another contributor's branch.

## Track work on the board

Open a draft PR on your first push and link the issue in the description. For example, if merging into `main` will finish issue #20, write `Closes #20` and let the merge close it. For partial work or a related issue, use a plain reference such as `#21`.

New cards on the [Rally board](https://github.com/users/flwrenn/projects/14/views/2) start in **Backlog**, and the board moves a card to **Done** when its issue closes. It can also close an issue whose card moves to **Done**. Close the issue, or let the merge close it, and never move a card to **Done** yourself. Make the other moves by hand. When a card no longer matches the table below, move it to the status that does. Never close or reopen an issue to match the board. The board is private. If you can't edit it, say so in the issue and the owner moves the card.

| Status | The card belongs here while |
|---|---|
| Backlog | The issue needs a decision or depends on unfinished work. |
| Ready | A developer has decided that the scope, examples and verification are clear enough, and work hasn't started. |
| In progress | Work has started and no PR for the issue is ready for review. This includes a PR returned to draft and a partial PR that merged. |
| In review | A PR for the issue is ready for review. |
| Done | The issue is closed. The board moves the card. |

When more than one row fits, use the one furthest down the table. For example, an issue that depends on unfinished work is **In progress** once work on it starts.

## Review and merge

- **Author.** Read the whole diff, exercise the change and run `pnpm check` before pushing. Use the [PR template](.github/pull_request_template.md). Distinguish your own checks from agent reports. Name anything unverified.
- **AI review.** Follow the [review routine](.github/review/README.md). A panel of AI reviewers reviews each of the owner's PRs. [CodeRabbit](.coderabbit.yaml) reviews a PR only when asked. Request it once, on the version you want to merge. The owner's agents request it together with the panel. CodeRabbit approves a PR once it has reviewed the latest commit, its blocking findings are resolved and it rates the merge risk low or minimal. It does not check that a resolved finding was fixed. A blocking finding comes with a request for changes, which blocks merging until CodeRabbit reviews again or the owner dismisses that review. On the owner's own PR, the panel review can also answer one on an older commit. Its other findings are advisory.
- **Reviewer.** A PR into `main` needs one approval, from CodeRabbit or the owner (D73). On the owner's own PR, a panel review of its latest commit counts too (D91). GitHub doesn't let an author approve their own PR, and on `main` the approval of whoever pushed last doesn't count toward the rule. If the owner pushed last to your PR and CodeRabbit can't approve it, the owner still approves it and then merges it through the bypass. Other human review is optional. Ask for one when you want a second opinion. The reviewer compares the diff with the issue, checks the evidence and tries a failure case. Request changes or approve the current revision. An agent can investigate a concern. Only a human gives peer approval.
- **Merging.** A PR merges after `check` passes and review conversations are resolved. Whoever merges a PR into `main` first [checks the answer](.github/review/README.md#check-the-answer) and follows it. Without an approval, the owner's own PR merges through the admin bypass once a panel review covers its latest commit. The bypass skips only the approval. The repository owner, `@flwrenn`, decides product questions.

For the first week, take one implementation issue each. Review the other person's PR before starting another task. At the end of the week, compare what each of you could verify independently and fix any gaps in this guide.
