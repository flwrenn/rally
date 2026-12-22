# Data sources

Which platforms rally may take data from, what their terms say, and how far each finding was checked. Read this before you add or change a data source.

The rule is D74 in `docs/DECISIONS.md`. Data comes from Apple Health, file imports, and APIs. An API that rally connects to for its users needs terms that allow the route. For a user's own key or file, it is enough that the terms do not forbid it. The user agrees to each source, and data whose terms rule out AI never reaches the model. No Strava API. No unofficial Yazio API.

**A new source needs its terms read and recorded here first.** Platform terms change. Every finding below is dated, and a finding older than the work that depends on it needs a fresh read.

## How far this was verified

Research agents gathered these findings on 2026-12-04 during the design thread (T3 Code thread `487f1031-0554-49d8-bdb2-d1d9aab4495a`). They read vendor pages. The design agent read two sources itself, and the text says where. Milestone 1 then tested the Apple Health bridge on the user's iPhone and laptop from 2026-12-05 to 2026-12-09. Those findings carry the tag Ran and the date, and `docs/APPLE-HEALTH-BRIDGE.md` holds the observations behind them. The Hevy trial of 2026-12-21 read Hevy's terms and API specification and reported the structure of the owner's export. The Hevy section dates each finding and says how each source was read. No one has tested an API.

| Tag | Meaning |
|---|---|
| P | The research agent read the primary source that day. |
| S | Secondary source only. |
| U | Not verified. |
| Ran | rally ran it on the user's own devices on the date given. |

Do not raise a tag unless you read the source or ran the test. When you do, change the tag, say what you did, and date it.

## The pattern

Platforms are closing their APIs to AI products. Routes where the user hands over their own data stay open: Apple Health, file exports, and a few permissive APIs.

## The user's own stack

| Source | Direct route | Through Apple Health |
|---|---|---|
| Suunto Race S | Closed to individuals [P] | Steps and active energy in ten-minute spans [Ran 2026-12-05], one distance sample per workout [Ran 2026-12-07], and heart rate at one value per ten minutes [Ran 2026-12-08]. The user found no sleep or HRV data in the Health app on 2026-12-05, in a check that also missed heart rate [U]. The user read in the Health app on 2026-12-07 that Suunto may write Workouts and Workout Routes [U]. The Shortcuts app has no action that reads workouts [Ran 2026-12-05]. |
| Strava | Forbidden for this use [P, and read by the design agent] | Not needed. The runs start on the Suunto watch. |
| Yazio | No API found, no in-app export [P, U] | Eight nutrients: energy, carbohydrates, protein, total fat, saturated fat, sugar, fiber, and sodium. Several samples per day, one per logged entry, each with its own time [Ran 2026-12-09]. An edit keeps the stamp and changes the value [Ran 2026-12-09]. That the stamp is the diary day plus the clock time of entry, and that an entry is one added item and not one meal, rest on the pattern of times and on the user's account of logging late [U]. |
| Hevy | A CSV export of the whole workout history [Ran 2026-12-21]. An official API, where a personal key sits outside the developer terms and an OAuth app sits under them [P 2026-12-21]. | One "Strength Training" workout with a calorie estimate [P]. Sets and reps in Apple Health: secondary sources contradict each other [U]. |
| The franchise's bouldering app | No API found for any franchise app checked | None |

Milestone 1 tested what Suunto and Yazio deliver through the Apple Health bridge, in `docs/APPLE-HEALTH-BRIDGE.md`. Milestone 2 reported the structure of a Hevy export file. The findings and the recommended gym route are in [Gym: Hevy](#gym-hevy). Bouldering is logged by hand.

## Strava

Strava's API cannot be a data source for rally. The research agent read the primary sources, and the design agent read the API Policy itself.

Source: [Strava API Policy](https://www.strava.com/legal/api_policy), effective 2026-06-01.

- **No AI use (§5.3).** "You may not use the Strava API Materials or Strava Data, directly or indirectly, in connection with the development, training, evaluation, or operation of any AI Application." The listed activities include "ingestion into a context window or working memory". The ban covers inference, and it extends to derived, aggregated, or anonymized data. [P]
- **No analytics or combining (§5.4).** [P]
- **No trade in the data (§5.10).** An app may not sell it or exchange it for anything of value, to AI providers among others, "even if a user of your Developer Application consents". The ban on AI use in §5.3 names no exception for consent. [P 2026-12-22]
- **No persistent record (§6.2).** Caching is capped at 7 days. [P]
- **Own data only (§2.3).** Strava Data "may be displayed or disclosed in your Developer Application only to that user." [P]
- **The only exception** is Strava's own MCP connector, for a subscriber's personal use of their own data (§3.5). Running your own MCP server over Strava data is banned (§5.16). [P]
- "AI Application" is capitalized in the Policy and defined nowhere in the Agreement text. [P]
- The Strava API FAQ says "Applications that expose athlete data to third party AI tools… will not be approved." [P]

Other sources: [API Agreement](https://www.strava.com/legal/api), [API FAQ](https://communityhub.strava.com/developers-knowledge-base-14/strava-api-faq-12906), [press post of November 2024](https://press.strava.com/articles/updates-to-stravas-api-agreement), which predates the 2026 Policy.

**A user's own Strava archive is a different matter.** Any Strava user can download their full archive, and rally could import it as a file. The design agent's reading is that the API rules do not govern a user's own export. The API Policy supports it (§6.6): each user may export their own data, and "Nothing in this Agreement is intended to limit or condition that user-facing right." The user [requests the archive on Strava's website](https://support.strava.com/hc/en-us/articles/216918437-Exporting-your-Data-and-Bulk-Export). [P 2026-12-22] Strava's Terms of Service were read only in part [U]. Finish them before building a Strava archive import.

## Watch platforms

| Platform | Open to a solo developer | Finding |
|---|---|---|
| Suunto | No | The partner API is free and for "companies, organizations… We currently don't offer the API access for personal use." Applicants are reviewed and sign an API agreement. [P] AI terms are shown only during application [U]. Whether a sole trader counts as a company is unconfirmed [U]. Suunto's [EU Data Act notice](https://www.suunto.com/legal-pages/suunto-eu-data-act-notice/) gives users their own data as "JSON, NDJSON, GPX, FIT, CSV". It also lets a user have their data shared with a service that is not a partner, "by submitting a request to Suunto Customer Support". It does not say what the service has to do, how long it takes, or whether sharing can be continuous. [P 2026-12-22] |
| Garmin | Own data, or by application | The program reopened on 2026-10-21 with three tiers. Personal: a self-generated key for your own data, "not intended for commercial applications serving multiple end users." Starter: by application. The page counts "individual developers and startups" among the organizations that it supports [P 2026-12-22]. Enterprise: commercial terms. [P] Fees and the Starter cap of about 1,000 users are secondary [S]. The Starter form returned 403, and Garmin's Terms of Use and supplemental terms for the personal key were not read [U]. Asked about "a third-party AI API", "without model training", the Personal FAQ does not say no. It says that the user is "responsible for understanding how third-party services process, store, and use your data", and that commercial use is prohibited. For an app that serves other people, the [developer agreement](https://developerportal.garmin.com/developer-programs/4/nda-acceptance) asks for a privacy statement on any AI processing and for "explicit consent from each End User" (15.10). It bars using the data to "train, test, evaluate, benchmark, improve, or otherwise develop any AI model", and to "create or maintain any AI model, AI system or AI generated knowledge base" (15.11). It also bars a product, service, or feature "that competes with Garmin products, services, or platforms" (15.11(d), 5.2(t)). [P 2026-12-22] Whether the ban on an "AI system" reaches a model that only reads the data, and whether rally competes with Garmin, is unclear [U]. |
| COROS | Yes | Partner API: needs a "registered company" and an "established platform with demonstrated user base". Build on COROS MCP: "No application or approval required", OAuth 2.0 per user, and COROS lists "AI coaching apps" as an intended use. No webhooks, so an app must poll. [P] |
| Polar | Yes | "Any registered Polar Flow user can create API client." [P] Its [agreement](https://www.polar.com/en/legal/polar-api-agreement) never mentions AI. It bars "creating a service similar to or competing with Polar Ecosystem", licenses "proprietary application or services development", asks the app to credit Polar, and asks it to delete all data when the agreement ends. An exercise has a field for the user's own effort rating, `user-rpe`. [P 2026-12-22] Whether rally counts as a similar service is unclear [U]. |
| Wahoo | By approval | Application and approval required. The agreement bans transfer of Wahoo data to third parties except as expressly permitted. No AI clause found in the part read, and the page was truncated. [P, partial] |

Sources: [Suunto API Zone](https://apizone.suunto.com/), [Suunto FAQ](https://apizone.suunto.com/faq), [Garmin program overview](https://developer.garmin.com/gc-developer-program/overview/), [Garmin Personal FAQ](https://developer.garmin.com/gc-developer-program/personal/personal-faq/), [COROS Partner API](https://support.coros.com/hc/en-us/articles/53181766856724-Partner-API-Access), [Build on COROS MCP](https://support.coros.com/hc/en-us/articles/53181619102996-Build-on-COROS-MCP), [Polar AccessLink](https://www.polar.com/accesslink-api/), [Wahoo Cloud API](https://developers.wahooligan.com/cloud), [Wahoo API agreement](https://www.wahoofitness.com/wahoo-api-agreement).

## Sleep and recovery trackers

Rally gives no readiness score (D16), so it has no use for this data now. An agent read both agreements on 2026-12-22. [P 2026-12-22]

- **Oura.** The [API agreement](https://cloud.ouraring.com/legal/api-agreement) of 8 June 2026 bars using the API to "evaluate, prompt, or otherwise provide input or data to any AI Model". A language model may reach the data only through Oura's own MCP server, and an aggregator may not use that route. Storing user data from the API or the MCP server needs Oura's prior written consent (section 4(a)).
- **WHOOP.** The [API terms](https://developer.whoop.com/api-terms-of-use/) of 6 October 2026 bar "permanent copies of WHOOP Data", and using the data to "create, develop, test, train, fine-tune or improve" an AI model, application, or system. Both bans hold "Unless expressly authorized by the WHOOP Data owner or by applicable law". The terms do not define that owner, so whether a user can lift them is open [U].

## Gym: Hevy

The Hevy trial (T4, [#23](https://github.com/flwrenn/rally/issues/23)) ran on 2026-12-21. Gym sessions are entered by hand until the owner decides the route.

### What was read, and how

| Source | How it was read |
|---|---|
| [Developer terms](https://developers.hevy.com/terms), clauses 1 to 15 | The owner's screenshots of the full page. The trial agent then found each clause quoted below in the site's JavaScript bundle. The page shows no effective date. [P 2026-12-21] |
| [Terms and Conditions](https://www.hevyapp.com/legal/terms-and-conditions/), effective 30 November 2026, all 28 sections | The owner's screenshots of sections 16 to 19 and 23. The page answers a request from outside a browser with status 403, so an agent read the [archived copy of 2026-12-20](https://web.archive.org/web/20261220000303/https://www.hevyapp.com/legal/terms-and-conditions/) and matched its quotes against the live page in a browser. A second agent read the same copy in full on 2026-12-22. [P 2026-12-22] |
| [Privacy Policy](https://www.hevyapp.com/legal/privacy-policy/), effective 30 November 2026 | An agent read the [archived copy of 2026-12-09](https://web.archive.org/web/20261209023206/https://www.hevyapp.com/legal/privacy-policy/) and matched its quotes against the live page in a browser. [P 2026-12-21] |
| [The outdated Terms and Conditions](https://www.hevyapp.com/legal/terms-and-conditions-until-11-2026/), effective 23 June 2019 | An agent read the live page in a browser. [P 2026-12-21] |
| Hevy's help articles on [exporting data](https://help.hevyapp.com/hc/en-us/articles/43708290987415-Exporting-Your-Data-from-Hevy), updated 2026-12-14, and on [Hevy Pro](https://help.hevyapp.com/hc/en-us/articles/35119778922263-Hevy-Pro-Subscription-How-to-get-Pro-and-What-Does-It-Include), updated 2026-12-13 | An agent read the live pages in a browser. [P 2026-12-21] |
| [API specification](https://developers.hevy.com/openapi.json), "Hevy Public API Docs" version 0.0.1 | The trial agent read the endpoint list and the workout, exercise, set, event, and user schemas. It read the rate limits and the access notes in the site's bundle. No one called the API. [P 2026-12-21] |
| The **Export Data** page in Hevy's web settings | The owner's screenshot. [P 2026-12-21] |
| The owner's export file | A script printed the column names, whether each column is filled, the character shape of the time columns, the values of `set_type`, and answers of yes or no. It printed no other cell, and the agent did not open the file. This section repeats no cell of the file. [Ran 2026-12-21] |

### Terms

- **The developer terms govern the API and integrations.** Clause 1 says that they "govern access to and use of Hevy’s application programming interface". Clause 2 defines "Hevy Data" as data "obtained through the API or received from Hevy for an Integration". A file that a user downloads from the settings page is neither. That last step is the trial agent's reading.
- **A personal API key sits outside the developer terms.** Clause 1: "These Terms do not apply to personal API keys that only access data in the account that generated them." The Terms and Conditions govern it instead. The overview page describes the key as a way to "Read and write your own Hevy data from scripts, spreadsheets and personal projects". The key needs Hevy Pro.
- **The Terms and Conditions never mention an API key.** They name the API once, in section 19, for the ChatGPT and Claude connections. The developer site invites a user's own scripts in two places: the overview page, and the Authentication page, which offers the key "For your own scripts and tools, with Hevy Pro."
- **Which terms cover an older account is not settled [U].** The current terms take effect on 30 November 2026 "for new accounts", and "Existing account holders will be notified of the update in advance by email or another durable medium". The outdated terms open with "These terms and conditions are no longer in effect." They allow "a single copy made for personal use only" of content that they call "the sole property of Hevy". They name no export, no AI, and no other tracker. This section quotes the current terms unless it says otherwise.
- **An OAuth app sits under the developer terms.** It works for up to 10 accounts before review, to build and test it. Clause 5: "Workout import into another tracker and continuous sync that mirrors Hevy workouts or routines go through the standard review process and are generally less likely to receive Approval." Clause 6 bars both "as a core feature of a replacement tracker" unless the Approval covers that use. It also bars combining data across users for the developer's own statistics, benchmarking, or analytics, and using the data "to train, fine-tune or improve AI models". An approved AI feature must tell users which AI providers receive the data, and how long each provider and the developer keep it (clause 5). The developer deletes a user's data when the connection ends (clause 9).
- **Two phrases quoted on 2026-12-04 are not on the site now.** They are "Import workout data into a different workout tracker" and "replacement strength logger". Either the terms changed, or the research agent read another text.
- **A user's workouts stay the user's.** Section 16 of the Terms and Conditions: "The user retains the intellectual property rights they hold in photographs, comments, routines, workouts and other material uploaded or created through Hevy". The prohibitions in section 16 cover "the Services", not that content.
- **Three limits shape any route.** Section 16 grants use "for personal purposes". Section 17 bars commercial use, "including charging third parties for access to Hevy features, routines or data", without written authorisation. Section 17 also says "Users must not use bots, scripts or other automated means without Hevy’s authorisation". So the user starts an export by hand, and rally never fetches one by script. Read the commercial limit again before rally serves invited users.
- **The export page states one limit.** "Export your entire workout history to a CSV file. Exported workouts data can not be imported back into Hevy." The Terms and Conditions and the Privacy Policy never use the word "export". The developer terms mention exports once, in clause 9: "Users may retain their lawful exports."
- **Hevy's help article invites use outside the app.** "Hevy allows you to export data from your profile so you can save a copy, review it in a spreadsheet, share it with a coach, or use it outside of the app." A help article is not a term.
- **The Privacy Policy gives a right to a copy.** Section 13: "you may receive personal data you provided in a structured, commonly used, machine-readable format and transmit them to another controller where processing is based on consent or a contract and carried out by automated means." The user asks Hevy by email. The policy does not tie this right to the export in the app.
- **Section 19 is about what Hevy sends.** A user can connect an account to ChatGPT or Claude, which then read workouts through Hevy's API. "Syncing with Apple Watch, WearOS or other health integrations does not in itself authorise data to be sent to artificial intelligence services." The trial agent reads that sentence as a limit on Hevy, not on the user.
- **Nothing that was read settles whether workouts from a personal key may go to a model [U].** The current Terms and Conditions and the Privacy Policy do not say. Clause 5 of the developer terms allows an AI feature that Hevy has approved, but those terms do not cover a personal key. The outdated terms bar transmitting content beyond the single personal copy "without prior written permission from us or the specific content provider", and whether they still bind an older account is not settled. D74 allows a user's own key while no term that applies forbids it.

### The CSV export

The export is one comma-separated file with 14 columns. Each row is one set, and the newest workout comes first. The trial account has Hevy Pro, so whether the export needs it is untested [U]. Hevy's article on Pro does not list the export. It gives "Data history" as "3 months" on the free version and "All time" on Pro, and it does not say whether that limit shortens the file [U].

| Column | Filled in the trial file | Note |
|---|---|---|
| `title` | All rows | The workout title, repeated on each row. |
| `start_time`, `end_time` | All rows | `D Mon YYYY, HH:MM`, with an English month, a 24-hour clock, minute precision, and no offset or zone. The owner confirmed that the times are local clock times. |
| `description` | Some rows | |
| `exercise_title` | All rows | A title. The file has no exercise identifier. |
| `superset_id` | Some rows | |
| `exercise_notes` | Some rows | |
| `set_index` | All rows | Starts at 0. |
| `set_type` | All rows | The API specification names four set types: `normal`, `warmup`, `dropset`, and `failure`. |
| `weight_kg` | Some rows | Rows with reps and no weight exist. Not tested on an account set to pounds [U]. |
| `reps` | Some rows | Empty on a row that has `duration_seconds`. |
| `distance_km` | Some rows | |
| `duration_seconds` | Some rows | A timer for one set. It is not the length of the workout. |
| `rpe` | No row | The column exists. |

- **The file has no workout identifier.** In the trial file, `start_time` alone separated every workout, and the title, the end time, and the description were constant for one start time. That key is precise to the minute, and an edit to a workout's start time in Hevy changes it.
- **Row order carries the order of sets.** Inside one workout, a pair of `exercise_title` and `set_index` repeats.
- **A second export was not compared.** No identifier exists to compare.

### The API

The fields and endpoints come from the specification. The rate limit and the Hevy Pro rule come from the developer site. No one called the API.

- A workout has `id`, `title`, `routine_id`, `description`, `start_time`, `end_time`, `created_at`, `updated_at`, `media`, and `exercises`. The times are ISO 8601, and the examples are in UTC.
- An exercise has `index`, `title`, `pinned_notes`, `notes`, `exercise_template_id`, `superset_id`, and `sets`. The specification marks `notes` as deprecated and points to `pinned_notes`.
- A set has `index`, `type`, `weight_kg`, `reps`, `distance_meters`, `duration_seconds`, `rpe`, and `custom_metric`. The example value of `rpe` is 9.5.
- `GET /v1/workouts` returns at most 10 workouts per page. `GET /v1/workouts/events` returns update and deletion events since a given time. An update carries the workout. A deletion carries the workout's `id` and can carry the time of deletion.
- Every request counts toward a limit of 1,000 per 5 minutes per IP address.
- A request carries a personal key in the `api-key` header, or an OAuth bearer token. The key and its webhooks need Hevy Pro. A webhook needs an address that Hevy can reach, and D44 publishes none.

### Against the gym record

D10 stores lifting as sets × reps × weight with reps in reserve. The logging card requires effort (D45), stored as a whole number from 0 to 10 (D38).

| The record needs | CSV export | API |
|---|---|---|
| A date | Local clock time, with no zone | ISO 8601 time, which needs the zone that O11 asks about |
| Minutes | From the start and the end, to the minute | From the start and the end |
| Sets, reps, and weight | Yes, one row per set | Yes, one object per set |
| Reps in reserve | No | No |
| Effort for the session | No | No |
| A workout identifier | No | `id`, with `updated_at` and deletion events |

- **`rpe` rates one set.** It is not effort, which rates the session, and it is not reps in reserve. Whether rally converts it is undecided, and the trial file holds none.
- **The user enters effort by hand on either route.** An imported gym session arrives without effort, and a logged session cannot be saved without it. The import task has to say where such a session waits.

### Recommendation

The owner set the test on 2026-12-21: choose the route that costs the user the least each week. The owner then ruled out the CSV file (D71).

| Route | What the user does | What stands in the way |
|---|---|---|
| Personal API key | Enters the key once. Rally then asks Hevy for new, changed, and deleted workouts. | The key is a new data source, so it needs its own trial and its own decision entry (D71). It reads one account, and that account needs Hevy Pro. Rally has to store a secret. No one has called the API. |
| [intervals.icu](#intervalsicu) | Connects Hevy there once. The same connection can bring Suunto runs. | Its own trial and decision entry. Whether its API passes Hevy data on is unknown. One more company holds the user's data. |
| CSV file | Exports the whole history from Hevy and uploads the file, every time. | D71 rules it out. It would also need a rule for duplicates on `start_time`. |
| OAuth app | Connects a Hevy account once. | Hevy's approval, which clause 5 calls "generally less likely" for an import into another tracker. |

- **Try intervals.icu first ([#66](https://github.com/flwrenn/rally/issues/66)).** It costs the user nothing each week, it can cover Suunto as well, and an approved integration needs no Hevy Pro (clause 4 of the developer terms).
- **Otherwise, for the owner: the personal API key ([#58](https://github.com/flwrenn/rally/issues/58)).** It costs nothing each week either, and it supplies the identifier and the deletions that the file lacks.
- **Two things come before any code on either route.** The owner runs a short trial. A decision entry records the source.
- **Ruled out: the CSV file (D71).** The columns above stay as the record of what the file holds.
- **For an invited user, later: intervals.icu or an OAuth app at Hevy.** The first depends on the answer to the question in its section. The second needs Hevy's approval, which clause 5 calls "generally less likely" for an import into another tracker. Ask both before rally serves invited users. Whether an invited user may enter their own personal key instead is not answered by the terms that were read [U].

### Not checked

- Which version of the Terms and Conditions covers an account opened before 30 November 2026. A notice from Hevy to the account holder may not be enough. The terms also name "where legally required, the user’s acceptance".
- Whether the export needs Hevy Pro, whether the free version shortens it, and whether `weight_kg` holds kilograms on an account set to pounds.
- Any call to the API, and what an API time looks like for a workout logged outside UTC.
- What Hevy writes to Apple Health. The finding of 2026-12-04 stands: one "Strength Training" workout with a calorie estimate [P].

## Nutrition

| Service | API | Apple Health |
|---|---|---|
| Yazio | No in-app export on any platform. A GDPR Article 20 request goes through support. [P] No official API or partner program found, and no statement either way [U]. | Writes activities, body values, and "macro and micronutrients". [P] Eight nutrient types and active energy arrived through the bridge [Ran 2026-12-05]. |
| MyFitnessPal | "We are not accepting requests for API access at this time." [P] | Meal summaries and most nutrients, without timestamps. [P] |
| Cronometer | By partner application only. [S] | Exports "13 different nutrients". [P] |

Unofficial Yazio clients exist. They use the app's embedded credentials plus the user's password [S]. D74 rules them out, and the user's own `yazio-log-mcp` project uses that route, so do not reuse its code here.

Sources: [Yazio export](https://help.yazio.com/hc/en-us/articles/52664956728337), [Yazio and Apple Health](https://help.yazio.com/hc/en-us/articles/360018833998), [MyFitnessPal API](https://myfitnesspalapi.com/), [MyFitnessPal and Apple Health](https://support.myfitnesspal.com/hc/en-us/articles/360032271092), [Cronometer and Apple Health](https://cronometer.com/blog/apple-health/).

## Apple Health

- **Native only.** HealthKit data is stored on the device and encrypted when the phone is locked, so background reads can fail. [P] Apple's docs describe no server-side API. That last point is the research agent's inference. On the user's iPhone, a locked phone held the bridge at its first Health read behind a "Tap to run" prompt [Ran 2026-12-08].
- **Readable types.** Workouts, routes, heart rate, HRV, sleep, and dietary energy. [P] A workout can also carry the person's own [effort rating](https://developer.apple.com/documentation/updates/healthkit) [P 2026-12-22]. Which apps write one was not checked [U]. The macro identifiers were not on the page the agent checked [U]. Through the Shortcuts app, the eight macro and micronutrient types read fine, and workouts cannot be read at all [Ran 2026-12-05].
- **App Review.** Guideline 5.1.2(i) requires disclosing sharing "with third-party AI" and explicit permission. Guideline 5.1.3 bans advertising or data-mining use. [P] HealthKit docs allow third-party sharing only if that party "also provide[s] a health or fitness service to the user". Whether a general LLM API passes that test is unresolved [U]. These rules bind the later mobile app, not the bridge.
- **The export file.** The Health app exports everything as one file. It can run to hundreds of megabytes, which is why D8 reads it in the browser. The size figure is the design agent's statement, not a measured one. No one has read a real export for rally, so its workout fields and heart-rate detail are untested [U]. That trial is parked (D72).
- **A daily automation in the Shortcuts app** can post Health data to a server [Ran 2026-12-05 to 2026-12-09]. Reports from other people said it fails when the phone is locked, struggles with heart-rate detail, and can count the same data twice across sources [S]. The locked phone and samples of two or three apps overlapping in time were confirmed [Ran 2026-12-05, 2026-12-09]. That they record the same activity is an inference [U]. Heart-rate detail is missing because Suunto writes one value per ten minutes, and the bridge read 1000 heart-rate samples without trouble [Ran 2026-12-08].
- **A free Apple account** can build and run an app that reads Apple Health on the developer's own iPhone, for 7 days per install. The limits come from [Apple's account overview](https://developer.apple.com/help/account/basics/about-your-developer-account/), which the design agent read. The Apple Health row comes from secondary sources [S].

Sources: [Protecting user privacy](https://developer.apple.com/documentation/healthkit/protecting-user-privacy), [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/).

### What other services write to Apple Health

The design agent read these from search results on the vendors' support pages on 2026-12-05, not from the full articles. Treat each as expected, not tested. Milestone 8 tests them.

| Service | Writes to Apple Health |
|---|---|
| Garmin | Workouts, all-day heart rate, sleep, and weight. Only high and low heart rate inside a workout. ([Garmin support](https://support.garmin.com/en-US?faq=lK5FPB9iPF5PXFkIpFlFPA)) |
| COROS | Workouts and daily data. ([COROS support](https://support.coros.com/hc/en-us/articles/360041549551-Connecting-Apple-Health-with-COROS-App)) |
| MyFitnessPal | Meal summaries and most nutrients, without timestamps. Whether its Health sync is on the free plan is unchecked. |

## Android and Google

An agent read these pages on 2026-12-22. [P 2026-12-22]

- **Health Connect** is Android's counterpart of Apple Health. It [needs an Android app](https://developer.android.com/health-and-fitness/guides/health-connect). Google [reviews each app](https://support.google.com/googleplay/android-developer/answer/12991134) that asks for health data. Its [permissions policy](https://support.google.com/googleplay/android-developer/answer/9888170) lets an app pass Health Connect data to third parties with explicit consent only for security, for legal duties, or in a merger, and says that "All other transfers, uses, or sale of Health Connect data is prohibited". Whether that rules out a model provider is unresolved [U]. Which apps write food or workouts to Health Connect was not checked [U].
- **The [Google Health API](https://developers.google.com/health)** is "the next generation of the Fitbit Web API". It covers Fitbit and Pixel Watch through a sign-in with Google. Its terms are unread [U].

## Aggregators

Paid aggregators are out. All rows are [P], read from the pricing pages on 2026-12-04, and the prices will go stale.

| Service | Price | Note |
|---|---|---|
| [Terra](https://tryterra.co/pricing) | From $499 a month | |
| [Junction](https://www.junction.com/pricing) | $300 a month for 1 to 500 users | Strava only with your own Strava app |
| [Rook](https://www.tryrook.io/pricing) | $399 a month | No Suunto or COROS listed |
| [Spike](https://www.spikeapi.com/pricing) | From $450 a month | |
| [Open Wearables](https://github.com/the-momentum/open-wearables) | $0, self-hosted, MIT | Uses your own provider apps |

None lists Hevy or Yazio as a source. All five need a native SDK for Apple Health. Open Wearables also accepts an upload of the Apple Health export.

## Climbing apps

No franchise app that was checked offers an API. Griptonite offers an export.

- **Oblyk**: an open API with a key for personal or open-source projects [P]. Whether it exposes personal ascent logs is unverified [U].
- **TopLogger**: no official API found [S].
- **Vertical-Life and 8a.nu**: an official logbook export [S].
- **KAYA**: only CSV import is documented [P].
- **Arkose**: its own Arkose+ app, with no API found [P].
- **Griptonite**: with Griptonite Pro, a climber [exports](https://griptonite.io/climbers/docs/data-export/) sessions, routes, and attempts as XLSX, CSV, or JSON. A session has its date, its gym, and its attempts, and no duration. An API is planned. [P 2026-12-22]
- Stōkt, Boulderwelt, Boulderbar, Climb Up, Block'Out, and Vertical'Art: no API or export documentation found [U].

## intervals.icu

intervals.icu is a free training site that syncs several platforms and has an [open API](https://www.intervals.icu/features/open-api/). It is a candidate route for Suunto runs and Hevy gym sessions at once. No one has called its API for rally. The owner tries it in [#66](https://github.com/flwrenn/rally/issues/66).

An agent read the pages linked here on 2026-12-22. [P 2026-12-22]

- **What it syncs.** The [integrations page](https://www.intervals.icu/integrations/) shows Suunto, Garmin, COROS, Polar, and Wahoo among others, and a "Works with Hevy" badge.
- **The Hevy integration is new and approved by Hevy.** The [developer's post of 14 December 2026](https://forum.intervals.icu/t/integration-with-hevy/114887/61) says that it "has been approved and is visible to everyone". It [downloads sets, reps, and weights](https://forum.intervals.icu/t/intervals-icu-news-2026-12-18/134358). When a watch recorded the same session, it [copies the sets onto that activity and hides the Hevy one](https://forum.intervals.icu/t/intervals-icu-news-2026-12-18/134358/5). The two must start within 5 minutes of each other, with durations within about 20%.
- **The terms allow AI use and storage.** The [API terms](https://www.intervals.icu/api-terms/) state an effective date of 31 December 2026. Clause 4.2 lets a developer "store, combine, transform" the data and use it in "artificial-intelligence or machine-learning systems". Clause 10.4 asks the app to explain AI processing and data transfers to its users. The [older terms](https://forum.intervals.icu/t/intervals-icu-api-terms-and-conditions/114087) of 23 October 2025 allow "any lawful purpose, including commercial use".
- **An app with several users needs a sign-in flow.** Clause 3.1 asks for "OAuth or another approved user-authorisation process" and bars "collecting or sharing personal API keys" for such an app. A personal key is for data that its holder may access.
- **A source's own limits can follow the data.** Clause 7.1: "Availability of a field or endpoint does not mean that every downstream use is authorised." Where that is unclear, clause 7.3 asks for "reasonable enquiries" before a use with "a material risk of infringement or unlawful disclosure". The owner's own key falls under the same source limits. The API returns an empty stub for a Strava activity. Clause 6 of Hevy's developer terms bars an integration from being "a general-purpose proxy" for third parties, so intervals.icu may have to hold Hevy data back. Garmin's developer agreement bars an API that passes user data to services "that have not been approved by Garmin in writing" (5.2(o)). The intervals.icu developer [wrote on 24 October 2026](https://forum.intervals.icu/t/api-access-to-intervals-icu/609/883) that an app needs its "own connection to Garmin to get activity data". A [later post](https://forum.intervals.icu/t/api-access-to-intervals-icu/609/908) expects a Garmin activity to become "probably a stub like Strava", with no date yet. Wahoo's own agreement bars most transfers to third parties. Polar's agreement bars sending data to "external sources without the explicit Member permission" (3.1.1). Whether Suunto or COROS limits what intervals.icu passes on was not stated in anything that was read [U]. Ask intervals.icu before rally uses this route for anyone but the owner.
- **The fields look sufficient.** In the [API specification](https://intervals.icu/api/v1/docs), an activity has a `source` that can be `SUUNTO` or `HEVY`, a UTC start, a local start, a `timezone`, a duration, and strength sets with `reps` and `kg`. It has fields for the session's effort, and whether any is filled is unknown [U]. One user [reports](https://forum.intervals.icu/t/intervals-icu-news-2026-12-18/134358/7) that activities from Hevy arrive with RPE [S]. In Hevy that rates one set, not the session.
- **It is one more company that holds the user's data.** The user connects Suunto and Hevy to intervals.icu, and rally reads from there.
