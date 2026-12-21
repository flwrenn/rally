# Data sources

Which platforms rally may take data from, what their terms say, and how far each finding was checked. Read this before you add or change a data source.

The rule is D7 in `docs/DECISIONS.md`: Apple Health, file imports, and APIs whose terms allow AI use. No Strava API. No unofficial Yazio API.

**A new source needs its terms read and recorded here first.** Platform terms change. Every finding below is dated, and a finding older than the work that depends on it needs a fresh read.

## How far this was verified

Research agents gathered these findings on 2026-12-04 during the design thread (T3 Code thread `487f1031-0554-49d8-bdb2-d1d9aab4495a`). They read vendor pages. The design agent read two sources itself, and the text says where. Milestone 1 then tested the Apple Health bridge on the user's iPhone and laptop from 2026-12-05 to 2026-12-09. Those findings carry the tag Ran and the date, and `docs/APPLE-HEALTH-BRIDGE.md` holds the observations behind them. No one has tested an API.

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
| Hevy | Official API with conditions [P] | One "Strength Training" workout with a calorie estimate [P]. Sets and reps in Apple Health: secondary sources contradict each other [U]. |
| The franchise's bouldering app | No API found for any franchise app checked | None |

Milestone 1 tested what Suunto and Yazio deliver through the Apple Health bridge, in `docs/APPLE-HEALTH-BRIDGE.md`. Milestone 2 reads a Hevy export file and decides the gym route. Bouldering is logged by hand.

## Strava

Strava cannot be a data source for rally. The research agent read the primary sources, and the design agent read the API Policy itself.

Source: [Strava API Policy](https://www.strava.com/legal/api_policy), effective 2026-06-01.

- **No AI use (§5.3).** "You may not use the Strava API Materials or Strava Data, directly or indirectly, in connection with the development, training, evaluation, or operation of any AI Application." The listed activities include "ingestion into a context window or working memory". The ban covers inference, and it extends to derived, aggregated, or anonymized data. [P]
- **No analytics or combining (§5.4).** [P]
- **No transfer to AI providers "even if a user… consents" (§5.10).** [P]
- **No persistent record (§6.2).** Caching is capped at 7 days. [P]
- **Own data only (§2.3).** Strava Data "may be displayed or disclosed in your Developer Application only to that user." [P]
- **The only exception** is Strava's own MCP connector, for a subscriber's personal use of their own data (§3.5). Running your own MCP server over Strava data is banned (§5.16). [P]
- "AI Application" is capitalized in the Policy and defined nowhere in the Agreement text. [P]
- The Strava API FAQ says "Applications that expose athlete data to third party AI tools… will not be approved." [P]

Other sources: [API Agreement](https://www.strava.com/legal/api), [API FAQ](https://communityhub.strava.com/developers-knowledge-base-14/strava-api-faq-12906), [press post of November 2024](https://press.strava.com/articles/updates-to-stravas-api-agreement), which predates the 2026 Policy.

**A user's own Strava archive is a different matter.** Any Strava user can download their full archive, and rally could import it as a file. The design agent's reading is that the API rules do not govern a user's own export. No one checked that reading against Strava's terms. Check it before building a Strava archive import.

## Watch platforms

| Platform | Open to a solo developer | Finding |
|---|---|---|
| Suunto | No | The partner API is free and for "companies, organizations… We currently don't offer the API access for personal use." Applicants are reviewed and sign an API agreement. [P] AI terms are shown only during application [U]. Whether a sole trader counts as a company is unconfirmed [U]. |
| Garmin | Own data only | The program reopened on 2026-10-21 with three tiers. Personal: a self-generated key for your own data, "not intended for commercial applications serving multiple end users." Starter: by application, for organizations. Enterprise: commercial terms. [P] Fees and the Starter cap of about 1,000 users are secondary [S]. The Starter form returned 403, and Garmin's AI terms are unread [U]. |
| COROS | Yes | Partner API: needs a "registered company" and an "established platform with demonstrated user base". Build on COROS MCP: "No application or approval required", OAuth 2.0 per user, and COROS lists "AI coaching apps" as an intended use. No webhooks, so an app must poll. [P] |
| Polar | Yes | "Any registered Polar Flow user can create API client." [P] Its licence was not checked for AI terms [U]. |
| Wahoo | By approval | Application and approval required. The agreement bans transfer of Wahoo data to third parties except as expressly permitted. No AI clause found in the part read, and the page was truncated. [P, partial] |

Sources: [Suunto API Zone](https://apizone.suunto.com/), [Suunto FAQ](https://apizone.suunto.com/faq), [Garmin program overview](https://developer.garmin.com/gc-developer-program/overview/), [Garmin Personal FAQ](https://developer.garmin.com/gc-developer-program/personal/personal-faq/), [COROS Partner API](https://support.coros.com/hc/en-us/articles/53181766856724-Partner-API-Access), [Build on COROS MCP](https://support.coros.com/hc/en-us/articles/53181619102996-Build-on-COROS-MCP), [Polar AccessLink](https://www.polar.com/accesslink-api/), [Wahoo Cloud API](https://developers.wahooligan.com/cloud), [Wahoo API agreement](https://www.wahoofitness.com/wahoo-api-agreement).

## Gym: Hevy

### The developer API

Source: [developers.hevy.com](https://developers.hevy.com/). The site renders in the browser only. The research agent read it from its JavaScript bundle, and the design agent could not load it to check.

- **Access.** An official API with a personal key (Hevy Pro required) or OAuth apps for other users. An app works for 10 accounts before review. [P]
- **Data.** Workouts with sets, reps, and weights, routines, exercises, and body measurements. A `workout.created` webhook. [P]
- **Terms** ([developers.hevy.com/terms](https://developers.hevy.com/terms)). They prohibit "Import workout data into a different workout tracker", continuous sync for a "replacement strength logger", and training AI models. AI features need Hevy's approval and disclosure of AI providers. [P]
- **Apple Health.** One "Strength Training" workout with a calorie estimate. [P]

These findings are about the API only. They say nothing about a file the user exports from the app.

### A user's own export

An agent read Hevy's user-facing pages on 2026-12-21 for issue #23. The live pages on www.hevyapp.com and help.hevyapp.com answered every request without a browser with HTTP 403 and a Cloudflare page that says "Enable JavaScript and cookies to continue". They render only in a browser that passes that check. The agent did not use a browser. It read the copies that the Internet Archive's Wayback Machine holds, which keep Hevy's own text as captured on the date given. Here **[P, archived]** means the agent read Hevy's text in full on 2026-12-21 from that copy, not from the live page. Check the live pages in a browser before a decision rests on them.

| Page | Date on the page | Archived copy read |
|---|---|---|
| [Terms and Conditions](https://www.hevyapp.com/legal/terms-and-conditions/) | Effective 30 November 2026 | [2026-12-20](https://web.archive.org/web/20261220000303/https://www.hevyapp.com/legal/terms-and-conditions/) |
| [Privacy Policy](https://www.hevyapp.com/legal/privacy-policy/) | Effective 30 November 2026 | [2026-12-09](https://web.archive.org/web/20261209023206/https://www.hevyapp.com/legal/privacy-policy/) |
| [How to Import Strong App CSV Files and Export Your Data in Hevy](https://help.hevyapp.com/hc/en-us/articles/38001424401943-How-to-Import-Strong-App-CSV-Files-and-Export-Your-Data-in-Hevy) | None | [2026-10-04](https://web.archive.org/web/20261004205055/https://help.hevyapp.com/hc/en-us/articles/38001424401943-How-to-Import-Strong-App-CSV-Files-and-Export-Your-Data-in-Hevy) |

Not read, because the live page returned 403 and the Wayback Machine holds no copy:

- The help article [Exporting Your Data from Hevy](https://help.hevyapp.com/hc/en-us/articles/43708290987415-Exporting-Your-Data-from-Hevy), linked from the article above. It is likely the page that describes the export.
- The [pricing page](https://www.hevyapp.com/pricing/).
- The earlier terms at [/legal/terms-and-conditions-until-11-2026/](https://www.hevyapp.com/legal/terms-and-conditions-until-11-2026/), seen only as a search result titled "Terms and Conditions of Hevy (Outdated)". The current terms say: "This version takes effect on 30 November 2026 for new accounts. Existing account holders will be notified of the update in advance by email or another durable medium". Which version governs an account opened before that date is unread [U].

What the pages say:

- **How to export.** "Hevy allows users to export the data from their profile. You can choose to export either your measurements data or your workout data." The path is "Profile > Settings > Export & Import Data > Export Data > Select ‘Export Measurements’ or ‘Export Workouts’". (Help article) [P, archived]
- **Use of the export.** "You can also export your Hevy profile to send to a coach or to input into a spreadsheet, etc." (Help article) [P, archived] The Terms and Conditions never mention an export. The word does not appear in the archived copy. [P, archived]
- **Ownership.** "The user retains the intellectual property rights they hold in photographs, comments, routines, workouts and other material uploaded or created through Hevy (“User Content”)." Hevy's licence to it is limited "solely to the extent necessary to" run the Services, display content, enable sharing, keep security, and meet legal duties. (Terms §16) [P, archived]
- **Limits on use.** "Hevy grants the user a limited, personal, non-exclusive, non-transferable and non-sublicensable right to use the Services for personal purposes." "Unless permitted by law or expressly authorised by Hevy, users may not: a. copy, distribute or commercially exploit the Services; b. modify or create derivative works of the Services; c. reverse engineer, decompile or disassemble the software". (Terms §16) "The user must also not use the Services for commercial purposes, including charging third parties for access to Hevy features, routines or data, without Hevy’s prior written authorisation." "Users must not use bots, scripts or other automated means without Hevy’s authorisation, or engage in mass or repetitive interactions to send spam or artificially manipulate activity, metrics or recommendations within the Services." (Terms §17) [P, archived] Each clause names the Services. None names an exported file, and whether they reach one is not stated [U].
- **Importing into another tracker.** No sentence on the three pages covers importing a Hevy export into another tracker. Hevy's own import takes one format: "Hevy only allows you to import CSVs from the Strong app." (Help article) [P, archived] The ban on importing into a different tracker is in the API terms above, and nothing on these pages extends it to the export.
- **Portability.** "Where applicable, you may exercise access, rectification, deletion, portability, restriction and objection rights at" an email address that the archived copy hides. "Portability: you may receive personal data you provided in a structured, commonly used, machine-readable format and transmit them to another controller where processing is based on consent or a contract and carried out by automated means." (Privacy §13) [P, archived] This is a request to Hevy, and the policy does not tie it to the in-app export.
- **AI.** The Terms list "ChatGPT (OpenAI), Claude (Anthropic) and other compatible integrations" among optional connections, and say "When a query is made, the AI service requests the necessary data from Hevy’s API and Hevy responds within the authorised scope." (Terms §19) The Privacy Policy says "You may choose to connect Hevy to a compatible external AI service for workout and routine features." (Privacy §7.1) [P, archived] Both describe Hevy's own connections through its API. No page says anything about an exported file and AI.
- **Format.** No page read names the file's format, delimiter, columns or units. The design agent named a CSV export from memory on 2026-12-04, and nothing read confirms it [U]. The owner's run of [`scripts/export-structure`](../scripts/export-structure/README.md) on a real export records the format.
- **Plan.** No page read says whether the export needs Hevy Pro [U]. The Terms say only: "Hevy may provide certain Services free of charge and reserve additional features for users with a paid subscription." (Terms §5) [P, archived]

Hevy's terms are the least clear of the user's sources. That is why the gym route waits for milestone 2 (T4), and gym sessions are entered by hand until then.

## Nutrition

| Service | API | Apple Health |
|---|---|---|
| Yazio | No in-app export on any platform. A GDPR Article 20 request goes through support. [P] No official API or partner program found, and no statement either way [U]. | Writes activities, body values, and "macro and micronutrients". [P] Eight nutrient types and active energy arrived through the bridge [Ran 2026-12-05]. |
| MyFitnessPal | "We are not accepting requests for API access at this time." [P] | Meal summaries and most nutrients, without timestamps. [P] |
| Cronometer | By partner application only. [S] | Exports "13 different nutrients". [P] |

Unofficial Yazio clients exist. They use the app's embedded credentials plus the user's password [S]. D7 rules them out, and the user's own `yazio-log-mcp` project uses that route, so do not reuse its code here.

Sources: [Yazio export](https://help.yazio.com/hc/en-us/articles/52664956728337), [Yazio and Apple Health](https://help.yazio.com/hc/en-us/articles/360018833998), [MyFitnessPal API](https://myfitnesspalapi.com/), [MyFitnessPal and Apple Health](https://support.myfitnesspal.com/hc/en-us/articles/360032271092), [Cronometer and Apple Health](https://cronometer.com/blog/apple-health/).

## Apple Health

- **Native only.** HealthKit data is stored on the device and encrypted when the phone is locked, so background reads can fail. [P] Apple's docs describe no server-side API. That last point is the research agent's inference. On the user's iPhone, a locked phone held the bridge at its first Health read behind a "Tap to run" prompt [Ran 2026-12-08].
- **Readable types.** Workouts, routes, heart rate, HRV, sleep, and dietary energy. [P] The macro identifiers were not on the page the agent checked [U]. Through the Shortcuts app, the eight macro and micronutrient types read fine, and workouts cannot be read at all [Ran 2026-12-05].
- **App Review.** Guideline 5.1.2(i) requires disclosing sharing "with third-party AI" and explicit permission. Guideline 5.1.3 bans advertising or data-mining use. [P] HealthKit docs allow third-party sharing only if that party "also provide[s] a health or fitness service to the user". Whether a general LLM API passes that test is unresolved [U]. These rules bind the later mobile app, not the bridge.
- **The export file.** The Health app exports everything as one file. It can run to hundreds of megabytes, which is why D8 reads it in the browser. The size figure is the design agent's statement, not a measured one.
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

No franchise app that was checked offers an API or an export.

- **Oblyk**: an open API with a key for personal or open-source projects [P]. Whether it exposes personal ascent logs is unverified [U].
- **TopLogger**: no official API found [S].
- **Vertical-Life and 8a.nu**: an official logbook export [S].
- **KAYA**: only CSV import is documented [P].
- **Arkose**: its own Arkose+ app, with no API found [P].
- Griptonite, Stōkt, Boulderwelt, Boulderbar, Climb Up, Block'Out, and Vertical'Art: no API or export documentation found [U].

## A possible route that no one checked

intervals.icu ingests Suunto data and has an [open API](https://www.intervals.icu/features/open-api/). No one checked its terms for this use. Check them before you rely on it.
