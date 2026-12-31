# Working on Rally’s interface

Read the [Fault Line reference](DESIGN.md) for visual intent. Start from the assigned issue for scope. A screenshot records one example. It cannot authorize removing a field, changing how sessions match or adding a new feature.

## Find the existing behavior

Paths below start at the repository root.

| Question | Where to look |
|---|---|
| Which terms, choices and copy rules apply? | `docs/GLOSSARY.md`, `docs/DECISIONS.md` and the interface copy section of `docs/CONVENTIONS.md` |
| Which components already own the week? | `apps/web/app/page.tsx`, and `masthead.tsx`, `week-stack.tsx`, `ground.tsx`, `logging-card.tsx`, `log-fields.tsx`, `attempts.tsx`, `day-nutrition.tsx`, `session-form.tsx` and `edit-form.tsx` in the same folder. `editing.ts` in `apps/web/lib` holds what the Edit form holds. |
| Which states can a session have? | `WeekEntry` and `compareWeek` in `apps/web/lib/week-record.ts`. `week-stack.ts` beside it holds the minutes and the words of a layer. `viewOf` in `ground.ts` decides what the ground shows. |
| Where do live styles come from? | `apps/web/app/tokens.css` holds the tokens of the guide. `plan.css` beside it uses them and holds no color of its own. |

Reuse the existing components and their behavior. The YAML in [DESIGN.md](DESIGN.md) names the intended visual roles. When implementing a role, map it to a shared CSS custom property in `tokens.css`. Check existing uses before changing a global token such as `--ink`. Keep literal values out of individual components.

## Review a change

Use invented records only. Run `pnpm demo` for current behavior. Its small fixture differs from the screenshots. Use a separate fictional fixture for the busy week. Freeze the date and clock for repeatable comparisons. Skip a check that needs a feature the app lacks, such as the moving sky.

| Try | What should hold |
|---|---|
| Set today to Wednesday 23 December 2026 and compare [desktop](desktop.png) and [phone](phone.png) | Hill repeats is open, second of three. The totals read 10 h planned and 2 h 32 min logged. Three of seventeen planned sessions have logs, and Limit bouldering is unplanned. Opening another day moves nothing in the week and leaves the totals intact. |
| Open the next week, 28 December 2026 to 3 January 2027 | Both years show. **This week** leads back at desktop and phone sizes. |
| Open the two Friday Easy runs in turn | The 30 and 20 minute sessions stay distinct. Changing the tier of one leaves the other alone. A session can be both open and logged. |
| Log 45 minutes at effort 3, at effort 9 and at effort 0 | The layers are equally tall. The ledge is three times wider at 9 than at 3. At 0 there is no ledge, and the ground still states the effort. |
| Set a session to Key and back, with a log and without, at 1440, 1024 and 390px | The star comes and goes in the week and on the ground once the tier is saved. No icon or star covers a name or minutes, and an unplanned log has no star. |
| Try an empty day, a single session, a 5-hour session, six on Saturday and a seventh with a long session type | Every session remains reachable by keyboard and touch, including a layer too short for its name. The layers and the ground agree. The empty day still opens. |
| Log on another day of the same week, then on a day of the next week | In the same week, the pair stays on the planned day with the logged date visible. Across two weeks, the plan's week says **No log this week** and still offers the card. The log's week says that the plan is not shown there. |
| Log another attempt at a session that has a log, move the plan back to the first log, and do both again with the connection cut | Both logs stay, and one is on the plan. The week shows what the server holds. A second try after a lost answer leaves one copy of the attempt. |
| Log a session with no plan on a day with no sessions and on a day with a planned one, then again with the connection cut | The form keeps what was entered. After a refresh, each day shows the log as unplanned and the logged time includes it. A second try after a lost answer leaves one copy, and says so when the entries changed in between. |
| Change and delete a planned session, its log and an unplanned log, on a day with one session and on a day with several. Do it again with the connection cut, and with the session changed elsewhere meanwhile | The week and its totals match the record after a refresh. A refused or failed change keeps what was entered. A double tap deletes nothing. A save that arrives after its log was deleted leaves the week as it is. |
| Compare a log with no plan and a log whose plan is in another week | The two look alike and have distinct labels. |
| Try missing protein, 0 g fat and a failed nutrition request | Zero is visible. A missing total stays missing. The week still works when nutrition fails. |
| Try loading, a failed save and a second attempt | Show a pending state and the outcome near the affected control. Keep the entered values and avoid duplicate saves. |
| Check daylight, a crescent, a full moon and no sky artwork | The wordmark, date and controls stay clear of the ridge. A phone control that has to cross it keeps a solid Plum background. Reduced motion gives a still scene. Decorative changes never move focus or announce the clock. |

Check the affected states at 1440 × 900 and 390 × 844. Also test 320 CSS pixels wide and 200% text size. Tab through the week in both directions. Check visible focus, accessible names, and open and current states. Measure contrast on rendered surfaces. Report which checks ran and any gaps.

For a visual change, include before and after captures in the PR at the same size, time and selection. Test behavior separately. Update the reference in the same PR when the design changes. Keep unapproved alternatives out of the reference images.

## Example assignment

> Update only the session layer described in the issue. Reuse WeekStack and WeekEntry. Apply the planned and logged marks from DESIGN.md. Preserve the ground, the tier control, the logging card and the log date. Verify the two Friday runs, a logged layer and the empty day at desktop and phone sizes. Report any mismatch with the reference.

## When to add tooling

Keep the reference and the runtime styles in version control. The [DESIGN.md format](https://github.com/google-labs-code/design.md/blob/main/docs/spec.md) lets tools read the same tokens people review. Its schema is in alpha. The reference was checked with `@google/design.md` version 0.5.0. No extra tool is required to read it.

A component workbench such as [Storybook](https://storybook.js.org/docs/ai) could help once reviewers repeatedly recreate the same states. It is a new dependency, so ask the owner first.
