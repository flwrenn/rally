# Glossary

The words rally uses, each with one meaning. Use them in code, interface copy, commits, and docs. An `_Avoid_` line lists words that mean something else here or that caused confusion in the design thread.

## Measures

**Load**:
What a session costs the body. Effort (0 to 10) × minutes. Load for a body area is that area's rating × minutes. Load adds up across sessions and sports, which is rally's own choice.
_Avoid_: training stress, TSS, score, strain

**Value**:
What a session contributes to a goal. Expressed as the session's tier.
_Avoid_: priority, importance, weight

**Progress**:
What has improved over time, shown as a few metrics per sport. Separate from load and value. The metrics are the user's to choose.
_Avoid_: score, fitness, form

**Effort**:
The overall rating of how hard a session was, a whole number from 0 to 10. Required for every logged session.
_Avoid_: RPE in interface copy, intensity

**Body-area rating**:
An optional rating of breathing, legs, or upper body for one session. Every sport uses the same three questions (D45). Each answer is a whole number from 0 to 10. A blank means unrated.
_Avoid_: stress level, body-system score

**Expected profile**:
The ratings a planned session is expected to get, learned from the user's past sessions of the same session type. A body area's rating is known once three logged sessions of the type have that rating. Until then, the replanner estimates it from at least three rated sessions of the same sport and tier, or makes no estimate for that area. It says so in both cases (D65).
_Avoid_: session profile table, default profile

## Plan and sessions

**Plan**:
The training plan the user brings. The app never generates one. In the record, the plan is the user's planned sessions.

**Plan import**:
Getting the user's plan into the app by paste or photo. The AI parses it and the user confirms it once.
_Avoid_: plan intake, intake (the user read "intake" as nutrition intake)

**Training block**:
A part of the plan with a name, a first day, a last day, and one focus, for one sport or for every sport. The user writes it (D96).
_Avoid_: block on its own, phase, cycle

**Deload**:
A training block for which the user planned less training (D96).
_Avoid_: lighter week, which is a proposal

**Session**:
One bout of training. A planned session is in the plan and always has a duration in minutes. A logged session happened. At most one logged session carries out a planned session. When a planned session is stopped and done again, each logged session is an attempt at it.
_Avoid_: workout for a planned session, activity

**Session type**:
A descriptive label for a session within its sport, such as limit bouldering or easy run. One type per session. It is the lookup key for the expected profile and carries no fixed load. The lookup ignores letter case and accents (D65).

**Goal**:
Something the user is training for, such as a race on a date or a boulder grade. Goals are ranked.

**Tier**:
The value of a planned session. The user chooses key, supporting, or optional for each session based on their ranked goals (D46). A session that the note adds is optional (D59).
_Avoid_: priority, A/B/C

**Fixed session**:
A planned session that cannot move, such as group training. Its content may be unknown until the day, but it carries a session type and a tier. The user, or the note, can mark it "can't attend", which allows one alternative: the same session done alone, at another time (D58, D88).
_Avoid_: locked session, group session as a synonym

**Missed session**:
A planned session dated before the day of the replan request that no logged session carries out (D62). A session planned for the day of the request with no log is still ahead, unless the note says that the user skipped it. That also holds when its start time has passed (D93).

**Blocked time**:
A time when the user can't or doesn't want to train: a day, a start time, and an end time. It counts for every sport, or only for the sports it names. Every other hour is open (D83). A session that the user planned in a blocked time stays there (D92).
_Avoid_: slot, availability

**Week**:
The unit the replanner works on. The replanner places only the sessions of the week as planned, the alternative to a fixed session marked "can't attend", and a session that the note asks to add (L1).

## Replanner

**Replan**:
Restructuring the current week on request, such as after a missed session or a change in availability. Runs only when the user asks.
_Avoid_: reschedule, regenerate, auto-adjust

**Note**:
The optional one line the user gives with a replan request, such as "no gym this week". The model reads it, and the proposal states what the model took from it as assumptions (D63).

**Proposal**:
One version of the week that the replanner offers: a set of edits, a reason for each, and the assumptions it made. Every replan offers more than one, and the user accepts one whole or rejects them all (D79). A replan offers up to three, each built on one idea (D85).
_Avoid_: suggestion, recommendation, advice

**Lighter week**:
The proposal that starts from the planned week as the note's assumptions describe it, without a session that the note asks to add. It only drops sessions or moves them to a later day, and it holds no alternative (D58). The replanner offers it beside an ordinary replan when the note mentions pain, injury, illness, or an emergency sign (D64).
_Avoid_: rest week, deload, recovery week

**Edit**:
One structured change in a proposal. One of drop, move, or substitute. The replanner never shortens a session (D57).

**Assumption**:
Something the replanner took as true because context was missing, or something it read in the note. It states the assumption in the proposal and never asks a question.

**Rule**:
A limit or a preference, with an evidence grade and a citation.

**Limit**:
A rule the engine enforces. A proposal that breaks a limit is invalid.
_Avoid_: constraint, hard rule, guardrail

**Preference**:
A rule a proposal may break if it says why.
_Avoid_: soft rule, guideline

**Idea**:
What one proposal tries to do, so that the proposals of a replan differ: keep everything, easier days, smallest change, or the lighter week (D85). The app drops a name that is not true (D94).
_Avoid_: strategy, plan

**Verdict**:
The engine's answer to a proposal. One of withheld, rejected, or accepted, with the ID of each rule that decided it.
_Avoid_: result, score

**Engine**:
The deterministic package. It holds the record's types and checks a proposal against the rules. It imports nothing but its own files.

## Data

**Record**:
The persistent store of plans, sessions, ratings, and daily nutrition totals for one user.
_Avoid_: log as a noun for the whole store, history

**Apple Health bridge**:
The daily automation, built in the iOS Shortcuts app, that sends Apple Health data to rally's server, labelled by source app.
_Avoid_: shortcut, the Shortcut, Shortcut experiment. Say "Shortcuts app" only for the tool the bridge is built with.

**Source app**:
The app that wrote an entry to Apple Health, such as Suunto or Yazio. The bridge labels every entry with it.

**Diary day**:
The calendar day a Health sample counts on: the date of its start in the phone's own offset (D50). For a Yazio entry it is likely the day the food was logged for, which can be a day before the entry arrives (`docs/DATA-SOURCES.md`, [U]).

**Daily total**:
The sum of one Health type on one diary day, from one source app (D51). Stored, and recomputed whenever a bridge read changes the samples of that day.
_Avoid_: daily sum across sources, aggregate

**Imported data**:
Data that arrived from a device, the Apple Health bridge, or an export file. Trusted on arrival.

**Confirmation**:
The one approval the user gives to anything the AI extracted, such as a parsed plan. Unconfirmed data is not used, except to make and check a proposal (D63) and to act on a sign of pain, injury, illness, or an emergency (D64). Accepting a proposal confirms the assumptions behind it.

**Fueling**:
Day-to-day carbohydrate and protein in g/kg of body weight, set against the band for that day's training.
_Avoid_: diet, nutrition quality, energy deficit, intake as a noun on its own

**Band**:
A published range of g/kg per day for carbohydrate or protein. An expert guideline.
_Avoid_: target, goal, recommendation

**Notice**:
A plain statement of fact in the interface, such as "highest week in eight" or "carbohydrate below the band on five of seven days". An observation, never an instruction.
_Avoid_: warning, alert, flag, risk

## Evidence

**Evidence grade**:
Where a rule or claim comes from. One of trial evidence, expert guideline, or convention. Defined in `docs/RULES.md`.

**Verification level**:
How far someone checked a source: abstract read, excerpt read, citation checked with content from recall, or not verified. Defined in `docs/EVIDENCE.md`. Never raise it without reading the source.

**Scenario**:
One eval case: one week with its plan, sessions done, availability, note, day of the request, and the past logged sessions that a rule reads, plus automatic limit checks and two or three written expectations. A scenario in the repo is invented (D69).

**Coach**:
A sports coach. Never a dietitian, a physiotherapist, or a doctor.
