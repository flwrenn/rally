# Milestone 2 work queue

Start with the two logging tasks. Meet once to agree on a successful write, an invalid rating and a duplicate log. Put the three request and response examples in the API issue. Both developers can then work against the same examples.

These are starting briefs. [Search for the task](https://github.com/flwrenn/rally/issues?q=is%3Aissue+%22Milestone+2%22) before opening an issue. Once filed, the issue holds the current scope, assignee and status. Keep the [roadmap](ROADMAP.md#milestone-2-the-record) as the test for finishing the milestone.

## First pair

### Log a completed session through the HTTP API

The project owner can take the route, validation and HTTP tests. Leave the card to the other developer.

- Use the current user and `saveLoggedSession` to save a standalone session or link it to a usable plan. See D30 and D43.
- Reject missing effort, a link to another user's plan and a second log for the same plan. Preserve a zero rating and omit a blank one.
- Read the week back over HTTP. Show that each rejected write leaves the record unchanged.

### Build the logging card

The new contributor can start with the form and the agreed examples. Connect it once the write endpoint lands. Leave the schema and API to the other developer.

- Follow D38 and D45. Show the planned session, prefill editable minutes and start with blank, required effort.
- Put all three optional ratings in one collapsed panel. Check blank and zero separately. Keep the entry available if a save fails.
- In the demo, log Wednesday's Strength session. Refresh and verify that the API returns one linked log. Monday's Easy run already has a log.

## Follow-up tasks

| Task | Dependency | What proves it |
|---|---|---|
| Compare the week as planned and done | Logging API | Show linked, unplanned and outstanding sessions. Exercise two similar sessions with different IDs. |
| Correct the link after a second attempt | Logging card and API | Move the link without losing either log or linking both attempts to one plan. Check D43 on a fresh read. |
| [Check the Apple Health export in #14](https://github.com/flwrenn/rally/issues/14) | Owner's private export | The owner tests the browser import and records field availability and performance for T3. Resolve O11 before importing workouts. |
| Check the Hevy export | Owner's private file trial | Record available fields and the gym route for T4. Review the [source terms](DATA-SOURCES.md) first. Leave gym entry manual until the trial settles it. |
| Import workouts | T3, O11 and the applicable source decision | Prove the chosen route with fictional data, including a repeated import. Check the calendar day and existing manual logs. |
| [Store daily totals in #13](https://github.com/flwrenn/rally/issues/13) | Bridge samples | Use invented overlapping samples. A late addition, change or removal updates the affected diary day. |
| Show daily nutrition totals | Daily totals available | Compare the display with stored values after a late entry. Interpretation waits for milestone 7. |
| Verify a real training week | Record features complete | The owner checks the [milestone criteria](ROADMAP.md#milestone-2-the-record) privately and records the outcome without personal values. |

## Set up GitHub

The project owner can use this checklist before the first shared week.

1. Verify [Protect main](https://github.com/flwrenn/rally/rules/29431991) requires a PR, a passing GitHub Actions `check` on an up-to-date branch, resolved conversations and rebase merges. Keep bypasses, force pushes and deletion disabled. Verify [Require approval on main](https://github.com/flwrenn/rally/rules/29766209) requires one approval from someone other than the last pusher, and that only the repository admin can bypass it, through a pull request (D55).
2. Verify that [CodeRabbit](https://app.coderabbit.ai/login) reviews PRs on request, targeting both `main` and another branch. Follow the [review and merge policy](../CONTRIBUTING.md#review-and-merge). CodeRabbit or the owner approves each PR into `main` (D55).
3. Create [Milestone 2. The record](https://github.com/flwrenn/rally/milestones/new). Add #13 and #14. Open the first pair with the [task template](../.github/ISSUE_TEMPLATE/task.md) and assign one issue to each developer.
4. Link a private [project](https://github.com/flwrenn/rally/projects) to the repository. Add the milestone issues. Group the board by status and give both developers access.

| Status | Move an issue here when |
|---|---|
| Backlog | The issue needs a decision or depends on unfinished work. |
| Ready | The scope, examples and verification are clear enough to start. |
| In progress | A developer claims the task. |
| In review | The author opens a PR with evidence. |
| Done | The PR has merged and the acceptance criteria hold. |
