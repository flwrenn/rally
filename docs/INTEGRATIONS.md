# Integrations

Which services rally could connect to, what each one takes, and the order to try them. The terms and the evidence are in [`docs/DATA-SOURCES.md`](DATA-SOURCES.md).

This list is a recommendation. A new source still needs its terms recorded and its own decision entry (D74), and the [roadmap](ROADMAP.md) decides when work starts.

## What rally needs from a service

- **Sessions.** The date, the type, and the minutes. Load is effort × minutes (D13). The user types the effort (D45). Apple Health, Polar, and intervals.icu have a field for it, and no one has checked whether any app fills it. Sets, reps, and weight are a bonus.
- **Food.** Daily totals, for the fueling view in milestone 7.
- **Not needed now.** Sleep, heart-rate variability, and recovery, because rally gives no readiness score (D16).

## How to read the tables

- **Your work** is what the user does. *Once* means connect it and forget it. *Every time* means a file to export and upload.
- **Build** is the size of the work. *Small* is one adapter. *Medium* adds a sign-in flow, a parser, or an approval. *Large* is a native app.

## Do first

| # | Integration | Brings | Your work | Build | Where it stands |
|---|---|---|---|---|---|
| 1 | Apple Health bridge | Food from Yazio, steps, active energy. MyFitnessPal and Cronometer may work too. | Once, with a shortcut on the iPhone. A locked phone can hold a run until the user taps. | Done for Yazio, small for another food app | It works for the owner. Each new user has to set up the shortcut. Milestone 8 tests MyFitnessPal. The daily totals count Yazio alone today (D51). |
| 2 | intervals.icu, with the owner's key | Suunto runs, and perhaps Hevy sessions | Once | Small | intervals.icu's own terms allow it. Any limit that Suunto or Hevy sets still applies to the owner's key. The trial in [#66](https://github.com/flwrenn/rally/issues/66) shows whether the data comes through. |
| 3 | intervals.icu, for invited users | The same, plus COROS, and perhaps Polar and Wahoo | Once | Medium | It needs a registered app and OAuth. First ask intervals.icu which of these sources limits onward use, because Hevy's and Wahoo's terms may. Garmin needs its own connection (row 8). Direct connections belong to milestone 8. |

If row 2 passes its trial and intervals.icu allows it for other users, row 3 could cover several watch brands with one connection. D72 parks the import of Suunto workouts until the mobile app, so using row 2 for runs needs a new decision.

## Do later

| # | Integration | Brings | Your work | Build | Where it stands |
|---|---|---|---|---|---|
| 4 | Files from Suunto, and a Strava archive | Runs, and past years | Every time | Medium | Both let users download their own data. Strava's Terms of Service are not fully read, and other watch brands are unchecked. Good for a one-time import of the past, not for each week. |
| 5 | iPhone app that reads Apple Health | Workouts and food from most apps on the phone, MyFitnessPal and Cronometer included | Once | Large | Reading is allowed, with Apple's review. Whether the data may go to a model is unresolved. It replaces the bridge. It is on the roadmap, not numbered. |
| 6 | Android app that reads Health Connect | Probably the same on Android. Which apps write to it is unchecked. | Once | Large | Reading is allowed, with Google's review. Google limits passing the data on, so whether it may go to a model is unresolved. |
| 7 | Hevy, directly | Gym sessions with sets | Once | Small for the owner's key, medium for others | Only for a user whose Hevy sessions intervals.icu cannot bring. The owner's key needs Hevy Pro and is tried in [#58](https://github.com/flwrenn/rally/issues/58). An OAuth app for other users needs Hevy's approval, which Hevy calls "generally less likely" for an import into another tracker. Whether they may enter their own key is unanswered ([#59](https://github.com/flwrenn/rally/issues/59)). |
| 8 | Garmin, directly | Runs from Garmin watches | Once | Medium | intervals.icu may not pass Garmin data on without Garmin's written approval. Serving other users takes an application to Garmin, and individual developers may apply. The agreement asks for each user's explicit consent to AI processing. It bars training or testing a model with the data, creating an AI system with it, and competing with Garmin. Whether the last two cover rally is unclear, so ask Garmin first. A personal key covers one's own data only. |
| 9 | COROS or Polar, directly | Runs from those watches | Once | Medium each | Open to solo developers. COROS lists AI coaching apps as a use of its MCP route. Polar bars services similar to its own or competing with it, and says nothing about AI. Whether that covers rally is unclear, so ask Polar first. Worth it only for a user who does not want intervals.icu, or whose watch data it cannot pass on. |
| 10 | Google Health API | Fitbit and Pixel Watch | Once | Medium | Its terms are unread. |

## Blocked, or not worth it

| Integration | Why not |
|---|---|
| Strava's API | Its policy bars AI use and names no exception for a user's consent. |
| Yazio's private API | It needs the user's password. The bridge already brings the food. |
| Oura | Its agreement bars sending data from its API to an AI model, and storing user data without Oura's written consent. Rally has no use for sleep data now. |
| WHOOP | Its terms bar permanent copies, and building an AI application with the data, unless the data's owner or the law authorizes them. They do not say who that owner is. Rally has no use for recovery data now. |
| Suunto, directly | Companies and organizations only. A user can ask Suunto to share their data, but the process is unclear. intervals.icu could cover it. |
| MyFitnessPal and Cronometer, directly | One accepts no requests, the other takes partners only. Both write to Apple Health, so the bridge in row 1 is the first route to test. |
| Climbing gym apps | No franchise app that was checked has an API. Griptonite Pro has an export, without the minutes. Bouldering stays manual. |
| Aggregators | Paid ones cost from $300 a month. Open Wearables is free and self-hosted, but rally would still need its own app at each platform. |

## The other direction

intervals.icu can send planned workouts to several devices. Rally could one day put the accepted week on the user's watch the same way. No one has checked how, and no milestone holds it.
