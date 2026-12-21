# Decisions

What is settled, what a trial decides later, what the user decides, and what is open.

The design ran in T3 Code thread `487f1031-0554-49d8-bdb2-d1d9aab4495a` on 2026-12-04 and 2026-12-05. Each entry names the question in that thread where the user accepted it, so that you can find the reasoning. "R2 Q7" means question 7 of round 2. From Q11 on, the thread numbers questions once across all rounds. "Brief" means the project brief that closed the thread.

Each entry says what is true now. Fix the wording of an entry by editing it. To change what an entry decides, add a new entry that supersedes it, and say what changed and why. Never reuse an ID.

A settled entry stays settled. Reopen it only with new evidence, such as a failed prototype, a changed platform term, or a source read in full.

## Product

**D1. The user brings the plan. The app never generates one.** Generating a good plan for three sports is a second hard problem, and people arrive with what they already do. (R1 Q3)

**D2. Goal order.** First a tool the user runs every week. Second a portfolio piece that proves AI engineering. Other users are supported by the architecture. (R1 Q1, R1 Q8)

**D3. Version 1 is a persistent training record, a progress view, and a replanner on request.** The record is the part a chat conversation cannot replace. (R1 Q2, R2 Q1)

**D4. Web app first.** A mobile app follows once the core works. (Q20, corrected after Q69)

**D5. Any sport can be logged by hand.** Trail running, gym, and bouldering get their own metrics first. Every piece of data can be entered by hand. (R2 Q3, Q14)

**D6. No coach features in version 1.** "Coach" means a sports coach. The product has no role or feature for a dietitian, a physiotherapist, or a doctor, because health professionals in the product could bring the French certified-hosting rule into scope. The export every user gets is what the user hands to a coach. (Q53, Q74)

## Data

**D7. Clean sources only.** Data comes from Apple Health, file imports, and APIs whose terms allow AI use. No Strava API. No unofficial Yazio API, including for the user's own data. See `docs/DATA-SOURCES.md`. D74 supersedes this entry. (Q12, Q33, Q49)

**D74. A user may bring their own data when no term forbids it.** This supersedes D7, which counted a platform's silence about AI as a no. Data comes from Apple Health, file imports, and APIs. An API that rally connects to for its users needs terms that allow that route. When users bring their own key or file, it is enough that the terms do not forbid it. The user agrees to each source before rally reads it. When a source's terms rule out AI, its data never reaches the model. Rally never asks for another app's password and never uses a private API. The two bans in D7 stand. Strava's policy bars its data from "the development, training, evaluation, or operation of any AI Application" (§5.3) and names no exception for a user's consent. Consent settles privacy between a user and rally. It does not change what rally agrees to with a platform. The unofficial Yazio API needs the user's password. What reopened D7: Hevy's terms, read in full, say nothing about AI for a user's own key. The owner wants connected data so that nobody logs a session twice. A new source still needs its terms recorded in `docs/DATA-SOURCES.md` and its own entry. (The owner chose this in the Hevy trial thread on 2026-12-22.)

**D8. The Apple Health bridge.** A daily automation in the iOS Shortcuts app sends Apple Health data to the server, labelled by source app. The Apple Health export file is read in the browser, and only the extracted records go to the server. (Q26, Q47)

**D72. The Apple Health export trial is parked until the mobile app is planned.** T3 and the import of Suunto workouts leave milestone 2, and the user logs those workouts by hand. The trial has not run on a real export, so whether the file parses and what it holds for a Suunto workout stay unknown. The trial can wait for three reasons. An export is a manual step every time, so it cannot keep the record current by itself. A logged session needs an effort rating, and whether the export holds one is untested, so the user may still have to type it. Load is effort × minutes (D13), so finer heart rate would not change it. Run the trial when the mobile app is planned, because it shows what Suunto leaves in Apple Health for an app to read. That last point is an inference. An offline trial page that passes its checks on invented data is ready, and the owner keeps it outside the repo. D8 still says how rally reads an export. O11 stays open. (The owner chose this for issue #14 on 2026-12-22.)

**D9. Trust and confirmation.** Imported data is trusted on arrival. Anything the AI extracted needs one confirmation from the user before the app uses it. The AI acts only on data it already has and that is confirmed. (Q13, Q25)

**D10. Standard units in storage.** Effort ratings on the 0 to 10 scale. Lifting as sets × reps × weight with reps in reserve. Climbing grades on the IRCRA scale, shown in the user's own grading system. Endurance intensity in the three-zone model when heart-rate data exists. The default view asks only for effort and minutes. An advanced panel exposes the rest, and none of it is required. (Q38, Q43. The brief does not restate this entry.)

**D11. Bouldering detail is optional.** Grades, attempts, and sends feed progress only. They never feed load. (Q19)

**D38. Effort and each body-area rating are stored as a whole number from 0 to 10.** A later move to half steps widens the column and keeps every stored value. The reverse would round real ratings. D45 settles the wording. (The user chose the stored steps in the milestone 2 data-layer thread on 2026-12-05.)

**D39. In the record, the plan is the user's planned sessions. There is no plan entity yet.** Each planned session carries its own confirmation: entered by hand, or confirmed at a time. An unconfirmed planned session is a different type, so code that uses the plan cannot take one by mistake (D9). A plan header would hold an identifier and a user at milestone 2 and nothing else, and it would force an answer to how long one plan lasts. The plan form or plan import adds the entity when one of them needs it. A plan-import identifier on a planned session is then a new optional field, and stored sessions need no change. (The user chose this in the milestone 2 data-layer thread on 2026-12-06. Two candidate designs were compared. A cross-vendor judge preferred the one with a plan entity, and found that it let an unconfirmed session be read as usable.)

**D40. A planned session always has a duration in minutes.** Limit L1 compares the load of the week with the week as planned, and a planned session without minutes has no load. Requiring minutes now can be relaxed later with no change to stored data. (The user chose this in the milestone 2 data-layer thread on 2026-12-06. D59 narrows L1, and D60 gives the minutes a second use.)

**D42. Version 1 has no fingers rating.** The body-area ratings are breathing, legs, and upper body, for every sport. D13 had added a fingers rating for climbing. It was rally's own extension. `docs/EVIDENCE.md` records no published method for rating finger load, and its search found no verified study that validates effort ratings for climbing. The published body-area ratings cover breathlessness, legs, upper body, and technical demand, in team sports [23], [24]. The overall effort of a session stands for climbing until a source supports more. Adding the rating back later is one optional field, with no history for it. D42 supersedes that part of D13, and it settles O12, which asked whether a sport outside rally's list needs the rating. (The user chose this in the milestone 2 data-layer thread on 2026-12-07.)

**D43. One logged session carries out a planned session, at most.** The database refuses a second logged session that names the same planned session, and `saveLoggedSession` answers that the planned session is already logged. A split does not count as the planned session: 70 minutes in the morning and 50 in the evening are not a 120-minute long run. At most one of the two links to the plan, and the other is logged as unplanned. Load is the same either way, because load adds up logged sessions. A run that is logged by hand and then arrives again by import cannot link twice. The logging card needs a way to move the link from an aborted attempt to its redo. D43 settles O9. (The user chose this in the milestone 2 data-layer thread on 2026-12-07.)

**D45. The logging card asks for minutes and effort first.** For a planned session, the card shows the date, sport, session type, and link to the plan. Minutes start at the planned duration and can be edited. Effort starts blank and is required. One collapsed panel holds all three optional body-area ratings.

- "How hard were you breathing?"
- "How hard did your legs work?"
- "How hard did your upper body work?"

Each rating uses the scale in D38. A blank means unrated. Zero is a rating. The user settled U1 on 2026-12-12. D70 lets the date be edited.

**D70. On the logging card, the date starts at the planned day and can be edited.** A session done a day late is logged on the day it happened, and a wrong day does not need a second entry. The logged session stays linked to its planned session, and the card still shows that plan with its planned day. A week that holds both dates shows the pair on the planned day and names the other day. When the dates fall in different weeks, each week shows its own half. The week of the log says that the plan is not shown there. The week of the plan still says "No log this week" and offers the card, and a second save is refused. The card accepts any calendar date, as the HTTP API does. This changes D45, which had the card only show the date. (The owner chose this for issue #21 on 2026-12-21.)

**D50. A bridge sample counts on the date of its start, as the phone wrote it.** The day is the date in the sample's own offset, so `2026-03-10T00:30:00+01:00` counts on 2026-03-10, although that instant falls on 2026-03-09 in UTC. A Yazio stamp then stays on its diary day, and rally needs no time-zone setting. On a trip, the zone the phone used at the read that stored the sample decides, and a later read that covers the sample again can move it to another day. A sample whose span crosses midnight counts whole on the day it started. Prorating it across both days was the alternative. Suunto's ten-minute spans end on the mark, so they rarely cross. O11 still asks the same question for imported workouts. (The owner chose this for issue #13 on 2026-12-16.)

**D51. A daily total sums one source app per Health type and day.** Nutrition counts Yazio alone. Steps, distance, and active energy count Suunto on a day with any Suunto sample of the type. Otherwise they count the source that is neither Suunto nor Yazio with the most samples that day, with a tie going to the name that sorts first. This finds the iPhone, which writes under the name the user gave it, without a setting that names it. A total keeps the source it came from, so a total from the phone stores the phone's name, as its samples already do. Other types, such as resting energy and heart rate, have no totals. A day whose chosen samples mix units, or hold a value that is not a plain decimal of at most 1000 digits on each side of the point, has no total, and no other source stands in. Each bridge read recomputes the days whose samples it added, changed, or removed, in the same transaction, so a late Yazio entry updates its diary day. The rule comes from T1 in `docs/APPLE-HEALTH-BRIDGE.md`. Whether it matches the totals the Health app shows is not yet checked. After a change to the rule, `scripts/daily-totals-rebuild.ts` recomputes the stored totals. (The owner chose the fallback for issue #13 on 2026-12-16.)

**D71. The Hevy CSV export is not a gym route.** Each import would cost the user an export of the whole history from Hevy and an upload. The owner's test for a data route is what the user has to do each week, and a file fails it. The export also has no workout identifier and no time zone (`docs/DATA-SOURCES.md`). D74 still allows file imports from other sources. T4 names the candidate routes that are left. Each is a new data source, so it needs its own trial and its own entry before any code. Gym sessions are entered by hand until one passes and the owner decides. (The user ruled the file out in the Hevy export trial thread on 2026-12-21.)

## Measures

**D12. Load, value, and progress are three separate measures.** There is no single score. A session can be high value and low load, or the reverse. (Q16)

**D13. Load is effort (0 to 10) × minutes.** Each session has one type. Optional ratings cover breathing, legs, and upper body. Load for a body area is that area's rating × minutes. (Q17, Q22, Q34, Q67. This entry first added a fingers rating for climbing, which D42 removed.)

**D14. Expected profiles are learned from the user's own history.** A planned session has no rating yet, so the replanner uses the average ratings of past sessions of the same type. The session type is a descriptive label and the lookup key. Until a type has enough logged sessions, the replanner falls back to tier and sport, and says so. The user accepted this "to be specified". (Q34, Q67)

**D15. Value is ranked goals mapped to three tiers: key, supporting, and optional.** (R2 Q6, Q27)

**D46. The user chooses each planned session's tier.** The plan form starts with no tier selected. The user chooses **Key**, **Supporting**, or **Optional** based on their ranked goals. Changing a tier in the week view affects only that planned session, even when another session has the same sport and type. The user settled U2 on 2026-12-12.

**D16. No risk or readiness scores.** The load view shows weekly totals by sport and by body area, the change from last week, and plain notices such as "highest week in eight". It has no colour-coded zones. (Q36, Q42)

**D17. Fueling is day to day.** The fueling view shows carbohydrate and protein in g/kg of body weight against published bands for that day's training. Calories are shown and never flagged. The wording is observation, never instruction. In-effort fueling waits until after version 1. (Q31, Q37, Q39)

## Replanner

**D18. The replanner runs only on request, for the current week, with an optional one-line note.** It never asks a question. It states its assumptions in the proposal. (Q24, narrowed by the user's reply to round 7: "Replan works when requested", for the current week only)

**D19. The model proposes structured edits, and a deterministic engine checks them.** The edits are drop, move, shorten, and substitute. The engine rejects any proposal that breaks a limit. A substitute is matched on the purpose of the session. (R2 Q7. D57 removes shorten, and D58 narrows substitute.)

**D20. The user accepts or rejects the whole proposal.** A proposal shows the week before and after, with a reason for each change. A rejection with a one-line note produces one new proposal. Partial acceptance waits for a later version, because keeping one change without another could break a limit. (Q61)

**D21. The rule table in `docs/RULES.md` is the first rule set.** A limit makes a proposal invalid. A preference may be broken if the proposal says why. (Q55, Q58)

**D22. Availability comes from a weekly template.** The user sets days, time slots, and equipment access once. The one-line note adjusts it. Version 1 has no calendar integration. (Q29)

**D23. Every rule carries its evidence grade and citation in code.** A proposal shows them as one line in its reasons. Editable rules and a coach view wait. The product describes itself as "standard records, labelled rules", never as "science-based replanning". (Q35, Q40)

**D57. The edits are drop, move, and substitute. The replanner never shortens a session.** D57 replaces the edit list in D19. A shortened session is a session the user did not plan, and the user brings the plan (D1). In the owner's words, rally is "just moving sessions around". A session that does not fit the time the user has is moved or dropped. The user can still do less on the day, and the logging card records the minutes that happened (D45). (The owner chose this for issue #50 on 2026-12-21.)

**D58. The replanner substitutes only for a fixed session that the user marked "can't attend", and the alternative is the same session done alone.** The alternative has the sport, session type, tier, and minutes of the fixed session, and it goes on another slot. D58 replaces "a substitute is matched on the purpose of the session" in D19. The purpose of the alternative is the session it stands in for, so the record needs no field for a purpose. The replanner writes no session that the user did not plan. Two wider readings were rejected: an alternative chosen from the session types the user has logged, and a new session that the model writes. Both come closer to writing a plan (D1). (The owner chose this for issue #50 on 2026-12-21.)

**D59. Limit L1 means that the replanner never adds a session.** Every session in the week after a proposal is one of the week's planned sessions, or the alternative that D58 allows. D59 narrows L1, which said that the week never carries more load than the week as planned. No edit makes a session longer. D57 removed shorten, and the alternative keeps the minutes of the session it stands in for. So a week can exceed its plan only through what the user already did, such as an unplanned session or a run that went long. The replanner does not drop a session to make up for that. The engine then checks L1 with no threshold and no history. Two alternatives were rejected. A ceiling in minutes forces a drop for every extra hour, and minutes are not load. A ceiling in load needs an expected effort for each session still ahead, so two identical weeks could get different answers. The load view still shows the real total (D16). D40 stands, because a session needs its minutes to fit a slot. (The owner chose this for issue #50 on 2026-12-21.)

## Evals and review

**D24. Two kinds of test.** Rule tests run on every push. The model scenario suite runs on demand and saves its report in the repo, with the model named. (Q46, brief)

**D25. About 30 eval scenarios.** Each scenario is one week: the plan, the sessions done, the availability, and the note. Each has automatic checks that every limit holds, plus two or three hand-written expectations such as "the long run is kept". Scenarios are written before the code they judge, starting from the user's real missed weeks. (Q56, brief)

**D26. The README says that no coach has reviewed the rules, until one has.** (Q63, brief)

**D27. Coach review in two parts, with no date.** Early, a coach reads the rule table and marks what they would change. After milestone 3, a coach sees ten weeks with the proposal for each, and marks each "I'd do the same", "acceptable", or "I'd advise against", with one line of why. The answers go in the repo beside the eval report. Arranging the review is the user's task. (Q63)

**D47. `main` requires no approval, and CodeRabbit reviews every PR.** The author merges their own PR after `check` passes, CodeRabbit has reviewed the latest commit and review conversations are resolved. Human review is optional, and CodeRabbit's review is advisory. This follows T3 Code, whose `main` requires no approval and whose maintainers merge their own PRs. It changes an assumption in D36: the user no longer reads every diff before it merges. D36's gate still does not have to withstand a concealed import, because both developers are trusted, CodeRabbit reads every diff, and a hidden import breaks the design and no access control. (The user chose this on 2026-12-14, after a second developer joined.)

**D53. CodeRabbit or a fallback review covers every head.** This changes how D47 is met. Until now, CodeRabbit reviewed every push without being asked. The Advanced trial bought 100 reviews, shared by every repository on the account, and they ran out on 2026-12-15. Rally used 25, most on agent fix rounds: #34 took 16 reviews over 35 commits. On 2026-12-16, CodeRabbit support restored reviews of public repositories during the trial. The open-source plan reviews a repository with fewer than 10 stars only when asked. On #38 it allowed one review per rolling hour per repository for pull requests opened by one account. Replaying 20 real review requests from two busy days through that limit gave a median wait of 2 h 40 min. So the author requests each review. When CodeRabbit has no review available, its review fails, or a review request for that head gets no response within 15 minutes, a fallback review stands in for that head: reviewers from several model providers try to break the change, and only findings proven by a run count. On three past diffs, one such reviewer found 5 of CodeRabbit's 6 findings and 3 more real ones. A contributor without write access requests a fallback with `/fallback-review`, and the owner runs it. A fallback reviews the whole PR diff and names the head, target and merge base it covered. After a fallback, CodeRabbit's next review is a full review, because the verifier cannot see a fallback's coverage. D47 still requires a review of the latest commit. D49 still checks CodeRabbit's coverage, except on a head with a posted fallback review. The full routine is in `.github/review/README.md`. (Proposed on 2026-12-16. The owner chose equal reviewers and the multi-provider fallback on 2026-12-16. D56 drops the full review after a fallback.) D73 changes when each review runs and when a panel stands in.

**D54. CodeRabbit approves reviewed PRs, and its blocking findings block merging.** This changes D47, under which CodeRabbit's review was advisory. With automatic approvals on, CodeRabbit approves a PR once it has reviewed the latest commit and its blocking findings are resolved, and it requests changes for a blocking finding. A request for changes blocks merging until CodeRabbit reviews again or the owner dismisses it, for example after a fallback review covers the head. A PR's author cannot ask CodeRabbit to approve (`allow_author_approval: false`), and CodeRabbit reads its configuration only from `main`, so a PR cannot loosen this. `main` does not require an approval yet. A test on a throwaway branch comes first, then a separate entry. (Proposed on 2026-12-17. The owner chose CodeRabbit's approval plus an owner bypass for the owner's own fallback-reviewed PRs on 2026-12-17.)

**D55. `main` requires one approval, from CodeRabbit or the owner.** This replaces D47, under which `main` required no approval. Every head still needs a CodeRabbit or fallback review (D53), and the merger still verifies coverage (D49), because an approval does not prove it. A test on a throwaway branch on 2026-12-17 showed that CodeRabbit's approval counts toward a required approval and that a new push dismisses it. It also showed CodeRabbit approving 7 seconds after its one inline finding was resolved without a fix, while a major finding in its review text stayed unfixed. CodeRabbit had rated that commit's merge risk Moderate. So CodeRabbit approves only at a merge risk of low or minimal (`max_merge_risk: low`). Above that it withholds its approval without requesting changes. A test on 2026-12-17, after the limit reached `main`, confirmed this: on a throwaway PR with the same bug, CodeRabbit rated the merge risk Moderate, and once its threads were resolved without a fix, it dismissed its request for changes and withheld its approval, so the PR stayed blocked. At a low risk, a finding can still be set aside without a fix, by resolving its thread or by anyone but the author commenting `@coderabbitai approve`, and the PR records who did it. When CodeRabbit cannot review or withholds its approval, the owner approves a contributor's PR after reading its CodeRabbit or fallback review. GitHub never lets an author approve their own PR, so the owner merges their own PRs through the repository admin bypass, which works only through a pull request and which GitHub records. The approval lives in its own ruleset, `Require approval on main`, the only one with a bypass. A second test on 2026-12-17 showed that the bypass then skips only the approval: the merge was refused while a conversation was unresolved, and for a merge commit or a squash. Someone other than the last pusher must approve, so a collaborator cannot push to another person's PR and approve it. When the owner pushed last to a contributor's PR and CodeRabbit does not approve, the owner merges it through the bypass, as with their own PRs. GitHub still counts an approval from any collaborator with write access. Agents never approve or post CodeRabbit's approval commands. The rule takes effect when that ruleset is turned on, right after this entry merges. (Proposed on 2026-12-17. The owner chose CodeRabbit's approval first, with their own when CodeRabbit's is unavailable, and a tested merge-risk limit, on 2026-12-17.) D73 removes the coverage check. It also ends the exception for a contributor's PR that the owner pushed to last: without CodeRabbit's approval, the owner has to approve that PR before it merges through the bypass.

**D56. After a fallback review, an ordinary CodeRabbit review is enough.** This changes D53, which asked for a full review after a fallback because the verifier cannot see a fallback's coverage. CodeRabbit's next review starts from the last commit CodeRabbit itself reviewed, as the commit ranges of its reviews show, so it already covers the commits a fallback reviewed, and the verifier sees CodeRabbit's coverage of every commit. A full review would only repeat earlier findings. (Proposed on 2026-12-17 after a multi-provider review of the routine.) D73 supersedes this entry.

**D73. Every project reviews and merges the same way.** This supersedes D49 and D56, and changes D53 and D55. The routine is in [`.github/review/`](../.github/review/README.md), and Spore has the same files. Rally is the model: change it here first, and copy it to a new project. (1) *When.* A panel of AI reviewers from at least two model providers reads each of the owner's pull requests once, when it is ready. The author requests CodeRabbit once, on the head to merge. Requesting it on every head spent its hourly review on versions that were later replaced. In a replay of 16 Rally and Spore pull requests from 2026-12-17 to 2026-12-21, CodeRabbit then reviewed the merged version of 4 of the 11 merged ones. Requested at the merge, it reviewed 9, and the early panel covered the other 2. (2) *Who approves.* A contributor's pull request needs an approval from CodeRabbit or the owner. A panel that a contributor runs does not count. (3) *The bypass.* The owner's own pull request merges through the admin bypass, with no further question, only when a panel covers the head and CodeRabbit could not review it or left files out. CodeRabbit counts as unable when it has never finished a review of that head and has not started one within three minutes of the request, or when a review still runs after 30 minutes. All of 64 past reviews had started by then, and the longest of 119 took 18 minutes. When CodeRabbit withheld its approval, as it did on #48 for a Moderate merge risk with no defect left, the owner decides. The owner can also ask to merge without review, and a comment on the pull request then says so. (4) *The check.* A test on a throwaway branch on 2026-12-22 (#60, #61) showed that the merge action in T3 uses the bypass without a prompt. It still refused a pending check and an open conversation. So an agent runs `approval.py` before every merge into `main`. (5) *No coverage verifier.* D49 checked that CodeRabbit had read every changed file. In those 16 pull requests it found no missed file, and the review tooling had taken 56 of Rally's 340 commits. `approval.py` instead requires a panel when CodeRabbit says that it left files out of any commit in the pull request. A file that CodeRabbit misses without saying so goes unnoticed, and the owner accepted that. The `exempt` bypass mode was rejected, because it merges the same way and leaves no record of the bypass. (The owner chose this on 2026-12-22.)

## Stack

**D28. One pnpm workspace.** It holds `apps/web`, `packages/engine`, `packages/ai`, `packages/ingest`, and `packages/db`. Next.js is the one deployable, with no separate API service and no job queue. PostgreSQL, Vitest, Biome, strict TypeScript, and zod at boundaries. (Q32, Q44, Q45)

**D29. The engine package is framework-free.** It imports no framework and no database code. `scripts/check-engine-purity.sh` enforces it. (Q32)

**D30. Every data operation goes through an HTTP API.** A mobile app can then use the same endpoints. (Q72)

**D31. The model is Claude through one API key, behind one interface.** The user's plan credits fund the key. The app sends summaries with no name or email. There is no subscription-login backend. (Q51, Q60, Q69)

**D32. Laptop first, as a container.** The app runs as a container on the user's laptop while the user is the only user, with nothing specific to one host. The laptop is reached over private access only. One encrypted database backup each night is stored on another machine. (Q48, Q54, Q59)

**D33. Invite-only after that.** Before the first invite, the app has sign-in, a consent screen, a privacy notice, an AI notice, export, delete, a processing record, a light impact assessment, and a cloud host. Requests for invited users run on Anthropic's direct API with the plan credits, processed in the United States and disclosed in the privacy notice. (R2 Q9, Q52, Q64)

**D34. Public sign-up is a later milestone.** It opens once three things exist: a spending cap per user, the legal documents, and a coach's review of the rules. (Q71)

**D35. The repo is private on GitHub at first and open source later.** (Round 4 answer, brief)

**D48. The repo is public, under the MIT licence.** This supersedes D35, which kept the repo private at first, and it answers open question O7. MIT lets anyone use, change, and host rally, a closed fork included, as long as the copyright notice stays. AGPL-3.0 was the alternative. It would have made a hosted fork publish its changes. The user is the only copyright holder so far and can still change the licence for later versions. (The user made the repo public and chose MIT on 2026-12-14.)

**D36. Dependencies point at the engine, and the record's types live there.** The types of the record go in `packages/engine/src/record`, as plain types and pure constructor functions. `packages/db`, `packages/ingest`, and `packages/ai` may each import `@rally/engine` and never each other. `apps/web` may import all four and connects them. D29 lets the engine import nothing, so a type that the engine shares with another package lives in the engine or exists twice. A separate `packages/domain` was rejected for that reason: the engine could not import it and would keep a second definition of each type it uses. `scripts/check-dependency-direction.ts` enforces the direction. (The user chose this in the milestone 2 data-layer thread on 2026-12-05, from two sketched shapes.) The gate has to stop a mistake and a shortcut. It does not have to withstand an author who sets out to hide an import. Every package runs in one process with the same access to the data, so a hidden import breaks the design and no access control, and the user reads every diff before it merges. (The user chose this on 2026-12-08, after seven review rounds that each proved another concealed spelling.)

**D37. Design patterns are named in `docs/ARCHITECTURE.md`, each with the later change it keeps cheap.** The file records four: ports and adapters, repository, one adapter per data source, and state as a type. Code uses functions and tagged unions, not class hierarchies. Singleton, Abstract Factory, Visitor, Mediator, and an event bus are not used. The planning thread also proposed Strategy for rules and Command for edits. They are not recorded, because the shape of a rule and of an edit is designed at milestone 3. (The user chose "record what binds now" in the milestone 2 data-layer thread on 2026-12-05.)

**D41. Drizzle is the database library, at 1.0.0-rc.6, pinned exactly.** `pg` is the driver, and PGlite runs the database tests inside `pnpm check`. The T5 trial ran one repository three ways, on Drizzle 0.45.4, on Drizzle 1.0.0-rc.6, and on plain SQL with zod, against PGlite and against PostgreSQL 18.7. All three passed the same tests. Drizzle was chosen because the compiler reads its one copy of each table: in the trial, a schema change failed the typecheck until the engine's type followed. Plain SQL keeps three copies of each table in step by tests alone, and plain `pg` returned a `date` one day early in UTC. The release candidate was chosen over 0.45.4 for two observed reasons. The record starts empty, and converting a 0.45 migration folder later made the next migration drop and re-add every CHECK constraint. And 0.45.4 writes a query's parameter values into its error text. Move to 1.0.0 when it ships. Three rules came out of the trial. No raw database error leaves `packages/db`, because PostgreSQL prints the refused row in the error's detail. `pnpm-workspace.yaml` denies esbuild's build script, because pnpm 11 fails the install on a build script that nobody has reviewed. Biome skips the generated migration snapshots. (The user chose Drizzle and the version in the milestone 2 data-layer thread on 2026-12-06, after weighing what an ORM is worth when agents write the code.)

**D44. Tailscale Serve is the private-access tool while the laptop is the server.** The laptop serves the bridge with `tailscale serve` on its tailnet name, and nothing is published. The user chose it on 2026-12-05 over Cloudflare Tunnel with Access, which needs a public hostname and would contradict D32. The T2 trial ran it from 2026-12-05 to 2026-12-09: every post that reached the laptop came over the tailnet, and the one gap on the phone's side had no established cause. If such gaps recur, the fallback is Cloudflare Tunnel with Access, after an entry that amends D32. The cloud host (T9) reopens the question. (`docs/APPLE-HEALTH-BRIDGE.md`, T2)

**D49. Verify CodeRabbit coverage before merging each layer of a stack.** This clarifies D47. GitHub counts a skipped check as passing. Require evidence for the current PR and head, including all earlier changes. A rebase that rewrites commits or a new target invalidates earlier evidence. A confirmed skip may cover only the root lockfile. The [pilot check](../.github/review/README.md) reports results before any change to branch rules. The existing [main ruleset](https://github.com/flwrenn/rally/rules/29431991) requires `check` and blocks direct pushes, settling O8. (The owner chose this on 2026-12-14.) D73 supersedes this entry.

## Decided by trial at the milestone

Do not install or commit to these before the milestone that needs them. Prototype, observe, and recommend from what you saw. Keep each behind the boundary named in `docs/ARCHITECTURE.md`.

| ID | Question | Milestone |
|---|---|---|
| T1 | What the Apple Health bridge delivers, how reliable it is, and how to deduplicate it. Trial done at milestone 1: the recommendation is in `docs/APPLE-HEALTH-BRIDGE.md`. | 1 |
| T2 | The private-access tool that lets the phone reach the laptop. Decided at milestone 1: D44. | 1 |
| T3 | Whether the Apple Health export parses acceptably in the browser. Parked by D72. | With the mobile app |
| T4 | What the Hevy export file contains, to decide the gym route. Trial done at milestone 2: the findings and the recommendation are in `docs/DATA-SOURCES.md`. D71 rules out the CSV file. Two candidates are left: intervals.icu ([#66](https://github.com/flwrenn/rally/issues/66)) and the personal API key ([#58](https://github.com/flwrenn/rally/issues/58)). The route stays undecided until one passes its own trial. Gym sessions are entered by hand until then. (Q68) | 2 |
| T5 | Drizzle, by a short trial. Database access stays in `packages/db`. (Q73, Q75) Decided at milestone 2: D41. | 2 |
| T6 | The AI SDK, by a short trial. Model calls stay behind one "propose edits" function. (Q73, Q75) | 3 |
| T7 | Which Claude model tier passes the first ten scenarios reliably | 3 |
| T8 | The sign-in library, by a short trial. Sign-in stays behind one "current user" function. The thread's candidates were Better Auth and Firebase Auth. (Q73, Q75) | 6 |
| T9 | The cloud host, with fresh prices. (Q59) | 6 |
| T10 | Whether the credit program terms allow serving invited users. The terms page was not read. (Q64) | 6 |

## Left to the user

Ask. Do not decide these.

| ID | Decision | First needed |
|---|---|---|
| U3 | Progress metrics per sport | Milestone 5 |
| U4 | Whether and how coaches get involved | After version 1 |
| U5 | When to open sign-up | After milestone 6 |

## Open questions

No one has decided these. Each needs an answer before the milestone that depends on it.

| ID | Question | Blocks |
|---|---|---|
| O1 | Does the app show a notice when a single run is more than 10% longer than the longest run of the past 30 days? Q36 proposed it as one optional, observational notice [35 in `docs/EVIDENCE.md`]. The user asked for sharpening, and no later question brought it back. | Milestone 5 |
| O2 | What rating counts as "high" in preference P2, and what makes a week "full" in preference P3? | Milestone 3 |
| O3 | How many logged sessions of a type make an expected profile usable? The thread said "two or three". | Milestone 3 |
| O4 | What exactly is in the summary sent to the model? D31 fixes only that it has no name and no email. | Milestone 3 |
| O5 | How does the engine recognise a note about pain, injury, or illness for limit L5? | Milestone 3 |
| O6 | Are the evidence grade definitions in `docs/RULES.md` right? They were written at setup. The thread used the three names without defining them. | Milestone 3 |
| O10 | Does the lookup of a session type ignore letter case? A session type is stored as typed, with its spaces collapsed, so "Easy run" and "easy run" are two types today (D14). | Milestone 3 |
| O11 | Which time zone places an imported workout on a calendar date? A calendar date in the record has no zone, and no doc records the user's. The Hevy export gives local clock times with no zone, and the Hevy API gives ISO 8601 times (`docs/DATA-SOURCES.md`). | The first workout import, from any source |
