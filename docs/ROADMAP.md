# Roadmap

Milestones and what makes each one done. A milestone is done when it works, not on a date.

**One milestone at a time.** Do not start milestone N+1 until milestone N is done. When something from a later milestone looks easy, file an issue and move on.

Keep milestone discussions in the milestone's T3 Code thread. Copy decisions into the repository and task handoffs into GitHub issues so contributors can work independently. IDs such as T1, U1, and O2 point into `docs/DECISIONS.md`.

## Milestone 0. Setup. Done.

The pnpm workspace, the docs, and CI.

*Done when:* `pnpm check` passes locally and in CI, and the engine purity gate rejects a fixture of planted violations.

## Milestone 1. Apple Health bridge test. Done.

An automation in the iOS Shortcuts app sends Apple Health data to the server, labelled by source app. Check which Suunto workout fields and which Yazio nutrition fields arrive.

*Done when:*

- The automation on the user's iPhone has posted real Apple Health data to a token-protected endpoint on the laptop, over private access, on several days.
- `docs/` lists the fields that arrived for Suunto workouts and for Yazio nutrition, each labelled by source app, and the fields that were expected and did not arrive.
- `docs/` records a recommendation on reliability and deduplication, drawn from what was observed (T1), and the private-access tool that was used (T2).

*What proved it (2026-12-09):* 65 runs from the user's iPhone reached the token-protected endpoint on the laptop over Tailscale, on five days from 2026-12-05 to 2026-12-09. 57 of them delivered Health data. Across the trial that data held Suunto, Yazio, and iPhone samples, each labelled by source app. `docs/APPLE-HEALTH-BRIDGE.md` lists the fields that arrived and the expected fields that did not, the outcome of each reported failure mode, and the recommendations for T1 and T2. `docs/DATA-SOURCES.md` carries the tested findings with their dates.

*Notes:*

- This milestone is an experiment. It tests the user's own apps only. Other services wait for milestone 8.
- Reports from other people said the automation can fail when the phone is locked, struggle with heart-rate detail, and count the same data twice across sources. The trial tested each one.
- Whether Yazio writes per meal or per day to Apple Health was unconfirmed. The trial found one sample per logged entry (`docs/DATA-SOURCES.md`).
- The database arrives in milestone 2. This milestone may keep the payloads it receives as files.
- Keep real health payloads out of git.

## Milestone 2. The record

[Pick a task from the milestone 2 work queue](MILESTONE-2.md).

Log by hand with ratings, import daily nutrition totals, and see the week as planned against done.

*Done when:* the user runs a real training week on it. Sessions are entered or imported, rated, and shown against the plan. Daily nutrition totals from the bridge are stored and visible.

*Decide here:* T4 (the Hevy export and the gym route), T5 (Drizzle).

*Parked:* T3 (Apple Health export in the browser) and the import of Suunto workouts, until the mobile app is planned (D72).

*Decided:* The logging card groups the three optional ratings in one expandable panel (U1, D45). The user chooses a tier for each planned session, with no default, and can correct it in the week view (U2, D46).

*Notes:*

- Until plan import exists, the user enters the week's sessions through a form.
- From this milestone on, the laptop holds real data. The nightly encrypted backup to another machine (D32) starts here.
- Nutrition is stored from this milestone. It is interpreted at milestone 7.

## Milestone 3. Engine and replan on request

The deterministic engine, the "propose edits" function, and about 30 eval scenarios.

*Done when:*

- The engine implements every rule in `docs/RULES.md`, and each rule carries its ID, kind, grade, basis, and citation in code.
- About 30 scenarios exist, each one week with automatic limit checks and two or three written expectations. The scenarios in the repo are invented. The owner also runs retold versions of real missed weeks, which stay out of the repo (D69).
- The rule tests run in `pnpm check`. The model scenario suite runs on demand and has saved a report in the repo that names the model.
- The user can ask for a replan of the current week with an optional note and get up to three proposals (D85). The user sees the week before and after with a reason per change for each proposal, and accepts one whole or rejects them all (D79).

*Order:* write the scenarios before the code they judge.

*Decide here:* T6 (the AI SDK), T7 (the Claude model tier).

*Started early:* the engine, on 2026-12-22, while milestone 2 is open (D75). The model call, the database fields, and the interface wait.

*Settle first:* O4 before the model call.

*Settled:* O2, O3, O5, O6, and O10, on 2026-12-21 (D64 to D68). O13 on 2026-12-22 (D76). O14 to O38, on 2026-12-25 (D83 to D89). O39 to O42, on 2026-12-29 (D92 to D94). O43 and O44, on 2027-01-02 (D100 and D101).

*After this milestone:* the second part of the coach review (D27) becomes possible. It has no date.

## Milestone 4. Plan import

Paste or photograph a training plan. The AI parses it into a recurring weekly template plus dated sessions, and the user confirms it. Group sessions are marked fixed.

*Done when:* the user imports a real plan by paste and by photo, confirms it once, and the week appears in the record.

*Notes:* the details for photos and pasted text were left open on purpose (Q66 in the design thread).

*Also here:* the user can write training blocks and mark one as a deload (D96).

## Milestone 5. Progress views

*Done when:* the user sees the progress metrics for each of the three sports, and the load view with weekly totals, changes, and plain notices (D16).

*Ask the user first:* U3 (progress metrics per sport) and O47 (a test that the user repeats). *Settle first:* O1.

*Notes:* progress can compare the start of a training block with its end, and the load view says when a deload was planned (D96). Progress asks for nothing new after a session (D97).

## Milestone 6. Ready for a second user

Sign-in, consent, notices, export, delete, a cloud host, and the credit terms check.

*Done when:* every item in the checklist in `docs/PRIVACY-AND-HOSTING.md` exists, the app runs on a cloud host, and one invited person has signed in.

*Decide here:* T8 (the sign-in library), T9 (the cloud host), T10 (the credit program terms).

## Milestone 7. Fueling view

Carbohydrate and protein against the published bands.

*Done when:* the fueling view shows daily carbohydrate and protein in g/kg against the band for that day's training, with calories shown and never flagged.

*Evidence owed:* the band values in `docs/EVIDENCE.md` come from recall. Read references [59] and [60] in full, and correct the values, before code uses them.

## Milestone 8. More sources

Garmin, COROS, and MyFitnessPal through the same bridge, each tested by someone who uses it. Direct connections where a platform allows them. [`docs/INTEGRATIONS.md`](INTEGRATIONS.md) lists the services, what each one takes, and the order to try them.

*Done when:* for each service, a person who uses it has run the automation once, and `docs/DATA-SOURCES.md` lists the fields that arrived. A tester shares the list of fields, not the values.

## Later, not numbered

- Public sign-up, once a spending cap per user, the legal documents, and a coach's review exist (D34).
- The mobile app. It reads Apple Health directly and replaces the bridge. Run the parked export trial (T3, D72) when planning it.
- In-effort fueling as one optional field on long sessions.
- Editable rules and a coach view.
- Partial acceptance of a proposal.
