# The Apple Health bridge

How the bridge of D8 works, what was observed while building it, and what milestone 1 found. Read this before you touch the bridge endpoint, the shortcut, or the list of Health types.

**Status: the trial ran from 2026-12-05 to 2026-12-09 and closed milestone 1.** Everything marked "simulator" was observed on an iPhone 17 Pro simulator running iOS 26.1, with invented Health entries. Everything marked "iPhone" was observed on the user's iPhone 15 Pro, which reports iOS 27.2 in its requests, either in the payloads the laptop stored or by the user on the phone's screen. "What arrived" starts with the first day and adds each later finding with its date. "Recommendation" holds the outcome of T1 and T2.

## How it works

1. A shortcut runs in the iOS Shortcuts app, started by a personal automation. The trial began with "rally bridge" at a fixed time and ended with "rally bridge 2", started mostly when Yazio or Suunto closes (see "The trial setup").
2. For each Health type in its list, the shortcut reads the latest samples and posts them to `POST /api/bridge/apple-health` with the header `Authorization: Bearer <token>`.
3. The endpoint checks the token and keeps each authorized request body in a receipt file under `RALLY_BRIDGE_DIR`. For data posts from the current shortcut, it also applies the read to the current user's record. Each Health type commits independently, even if the run never reaches the end marker.
4. `scripts/bridge-report.ts` reduces the stored files to counts and names.

| Part | File |
|---|---|
| The endpoint | `apps/web/app/api/bridge/apple-health/` |
| The parser | `packages/ingest/src/apple-health-bridge.ts` |
| The shortcut generator and the list of Health types | `packages/ingest/src/apple-health-shortcut.ts` |
| The report | `packages/ingest/src/bridge-report.ts` |
| The receipt import | `scripts/bridge-import.ts`, `apps/web/lib/bridge-import.ts` |

The shortcut is generated, not built by hand. `node scripts/bridge-shortcut.ts <file>` writes it from the same type list the parser knows. The file holds placeholders where the URL and the token go.

### Configuration

| Variable | Meaning |
|---|---|
| `RALLY_BRIDGE_TOKEN` | The bearer token, at least 32 characters. |
| `RALLY_BRIDGE_DIR` | An absolute folder outside every git checkout. The endpoint refuses a folder inside one, because real health data never goes into git and a worktree can be removed. |
| `DATABASE_URL` | PostgreSQL database for live reads and receipt imports. |

The endpoint needs the token and directory for every post. If either is missing or invalid, it returns 503. The two trial shortcuts still write files only. A data post with a read time and limit also needs the database. If the database is unavailable, the endpoint retains the receipt and returns 503.

### Importing receipts

Import the trial files **before enabling live writes**. A later read of a type takes precedence even if an older file contains samples beyond the reach of that read. Use the same single-user database and private receipt directory as the server. Keep both outside git and arrange the encrypted backup in D32 before using real data.

1. With `DATABASE_URL` set, run `node scripts/db-migrate.ts`.
2. Set `RALLY_BRIDGE_DIR` to the absolute path of the receipt directory. Run `node scripts/bridge-import.ts`. This local command needs no bridge token.
3. Run `node scripts/daily-totals-rebuild.ts` with the same `DATABASE_URL`. It computes the daily totals of samples stored before totals existed. A rerun changes nothing. A database that already holds samples needs this step once after the migration that adds `daily_totals`. Run it again after any change to the source rule, and after code older than that migration has written to the database, as in a rollback. Such code stores samples without recomputing their totals.
4. Generate the new shortcut with `node scripts/bridge-shortcut.ts <file>`. Follow the [trial setup](#the-trial-setup) to sign and install it. The shortcut on the phone does not update automatically.
5. Before enabling the automation, run the shortcut by hand on the unlocked phone. Check the receipts locally. Each data post should be accepted, carry the limit for its type, and have a `readAt` close to its own `receivedAt` after accounting for the time zone and the query time. Check that the last type and the end marker arrived. The trial shortcuts did not test these new fields.

The import prints counts of applied and skipped data bodies. It ignores rejected receipts and never removes files. A trial body that parses but fails the record's validation counts as skipped. A corrupt file stops the import.

After a 503, check the private directory for a receipt from that post. If none exists, check the bridge configuration and directory permissions before running the shortcut again. If the receipt exists and was accepted, check the database connection and migration. A failed write rolls back the transaction for that read. Replay it before the next read of that type if possible. An already applied receipt cannot change the record a second time.

The importer reports failures without printing file names, payloads or database errors. To check for corruption locally, use `parseBridgeReceipt` on each JSON file and `parseBridgeBody` on the body of each accepted receipt. Keep the files in place. After fixing the cause, run the import again.

### Reading past nutrition once

A daily read of a nutrient reaches back weeks (see [how far back a read reaches](#repeats-between-runs)). For the entries before that, `node scripts/bridge-shortcut.ts <file> --history` writes a second shortcut. It reads only the eight nutrition types, over the same 3650 days as every read, with a limit of 20000 samples each. Older entries stay out. Sign and install it like the first one. Run it once by hand on the unlocked phone, after the receipts are imported and before the automation starts.

- A type with fewer samples than the limit is replaced over all 3650 days, so an old edit or deletion arrives too. A type that reaches the limit misses what lies beyond it.
- A daily read changes only the span it covers, so it leaves the older entries in place.
- If a post gets a 503, fix the cause and look for its receipt. If it exists, import the receipts again before the next daily read. After a daily read of that type, the import skips the older file. In that case, or without a receipt, run the shortcut again.

On 2026-12-22 a production build on the laptop stored invented bodies of up to 40000 samples (3.3 MB). Old receipts, one history read and a daily read, in that order, gave the right total on each of 1801 invented days, with one old edit and one old deletion among them.

On 2026-12-23 the owner ran it on the iPhone. All eight types and the end arrived in 2 minutes 15 seconds, each below its limit, so the record holds everything Yazio wrote to Apple Health in those 3650 days. An attempt minutes earlier stopped after two types, and its cause was not established. A daily run afterwards left the older days in place.

The very first attempt sent nothing and showed "Get Contents of URL failed because Shortcuts couldn't convert from Rich Text to URL." It worked after both texts were cleared and pasted again as plain text. So that message points at the first text: it has to hold the address and nothing else.

### What one run posts

One run posts a start, then one body per Health type, then an end. Each body carries `run`, the time the run began, which groups them.

```json
{ "run": "2026-01-02T04:04:00+01:00", "stage": "start", "types": "Protein\nHeart Rate" }
{ "run": "2026-01-02T04:04:00+01:00", "stage": "data", "type": "Protein",
  "readAt": "2026-01-02T04:04:01+01:00", "limit": "50",
  "value": "12.5\n34", "unit": "g\ng",
  "start": "2026-01-01T19:30:00+01:00\n2026-01-01T12:10:00+01:00",
  "end": "2026-01-01T19:30:00+01:00\n2026-01-01T12:10:00+01:00",
  "duration": "0\n0", "source": "Invented App\nInvented App", "name": "12.5 g\n34 g" }
{ "run": "2026-01-02T04:04:00+01:00", "stage": "end" }
```

The values above are invented. The shortcut takes `readAt` immediately before each Health query. The query and the post use the same `limit`. Every type uses the same 3650-day window. If that changes, each post will need its own window. The trial shortcuts sent neither field. A body with just one of the two is invalid.

A data body holds one line per sample in every column. The parser splits the columns into samples and rejects a body whose columns disagree. `source` is the app that wrote the sample to Apple Health.

A body the parser rejects is still stored, and answered 422. The unexpected payload is the one a trial needs to see.

## Observed on the simulator, 2026-12-05

Each item was seen on screen or in a stored request. None is taken from documentation or memory.

**What the Shortcuts app can read**

- "Find Health Samples" is the only action that reads Health data. Searching the action list for "health", "workout", and "fitness" shows no action that reads workouts. The workout actions are "Start Workout", "End Workout", and "Log Workout". The Type list of "Find Health Samples" runs from "Abdominal Cramps" to "Zinc" and has no workout entry. On the user's iPhone, which runs iOS 27, the user searched the actions for "workout" on 2026-12-05 and found the same three.
- A Health sample has eight properties: Type, Value, Unit, Start Date, End Date, Duration, Source, and Name. There is no sample identifier.
- The Type field stores a different name from the label it shows. The label "Dietary Energy" is stored as "Dietary Calories". The stored names were read from the simulator's `ActionKit` framework.
- A date formatted as ISO 8601 with time arrives as `2026-12-05T14:02:00+01:00`. A value entered as "12,5" on a comma keypad arrived as `12.5`. Every value arrives as text.

**What stops a run**

- **A read that finds nothing stops the whole shortcut.** The app shows "No Samples Found. There are either no Total Fat samples logged or you need to give Shortcuts access to the samples in the Health app." Nothing after that action runs. The message does not say which of the two causes applies.
- Reading through a second shortcut with "Run Shortcut" does not contain the stop. The calling shortcut stops too.
- "Any of the following are true" with several Type rows does not read several types. It reads the first.
- This is why the shortcut posts once per type, in order: the server learns which type stopped the run, the one after the last it received. It is also why each read asks for the latest samples of the past ten years with a limit, not for a few days. A type with any history then never comes back empty.

**Permissions, which decide whether a run can be unattended**

- Health access is granted per sample type. An action whose type has no access shows "Shortcuts does not have access to your Protein data." with an "Allow Access" button, then a sheet with "Turn On All" and "Allow".
- A run that meets a type without access waits on a permission sheet. When the run was started from the shortcut's tile, the sheet never appeared and the run hung until it was stopped. The hung request also blocked later permission sheets until the simulator restarted.
- The first run asks "Allow "rally bridge" to connect to "localhost"?", then, once per posting action, "Allow "rally bridge" to send 2 health samples to "localhost"?" with "Allow Once" and "Always Allow". After "Always Allow" on each, a second run of the unchanged shortcut asked nothing and finished in 0.2 seconds.
- Replacing the shortcut with a newly generated one brought the "send health samples" questions back.

**What the Shortcuts app sends**

- The request comes from `BackgroundShortcutRunner`, not from the Shortcuts app itself.
- A list of samples placed in a text field arrives as one text with a line per sample. This holds for each property, including formatted dates. It needs no "Repeat" loop.
- A variable that holds one dictionary arrives as a JSON object, and one that holds several arrives as an array. The one-body-per-type format avoids that difference.
- Plain `http://localhost` worked from the simulator. Whether a real iPhone accepts plain HTTP was not tested, and the trial uses HTTPS.

**The automation screens**

- Automation, New Automation, "Time of Day". Under "Repeat": "Daily", "Weekly", "Monthly". Then "Run After Confirmation" or "Run Immediately". Choosing "Run Immediately" shows a "Notify When Run" switch. No screen mentions a locked phone.

**Not observed on the simulator**

- A run while the device is locked. The simulator has no passcode, and the Health app says Health data is encrypted "when your device is locked" only once a passcode is set.
- A read of thousands of heart-rate samples.
- Any sample written by Suunto or Yazio. Every simulator sample has the source "Health".
- An automation firing on its own.

## The trial setup

Set up on 2026-12-05. Nothing in this section is in the repo except the commands. The table and steps name the first shortcut, "rally bridge". The second, "rally bridge 2", was set up the same way on 2026-12-08, described at the end of this section.

**On the laptop**

On 2026-12-23 [the real app](LAPTOP.md) replaced the server in this table, on the same port. The table shows the trial.

| Piece | Where | Note |
|---|---|---|
| Token and folder | `~/.config/rally/bridge.env`, mode 600 | Holds `RALLY_BRIDGE_TOKEN` and `RALLY_BRIDGE_DIR`. |
| Payload files | `~/.local/share/rally/bridge/` | One file per request. |
| The server | `~/Library/LaunchAgents/dev.rally.bridge.plist` | Runs `next start` on `127.0.0.1:4310` from the worktree at login and restarts it if it exits. Remove it with `launchctl bootout gui/$(id -u)/dev.rally.bridge` and delete the file. |
| Private access | `tailscale serve --bg --https=8445 http://127.0.0.1:4310` | Tailnet only. Undo with `tailscale serve --https=8445 off`. Never `tailscale serve reset`: the laptop serves other ports. |
| The signed shortcut | `~/.local/share/rally/shortcut/rally bridge.shortcut` | Written by `node scripts/bridge-shortcut.ts`, converted with `plutil -convert binary1`, signed with `shortcuts sign --mode anyone`. |

`shortcuts sign` timed out on an XML property list in `/tmp` and worked on a binary one under the home folder. Which of the two differences mattered was not isolated.

After a change to the bridge code, [update the real app](LAPTOP.md#update-the-app). The job `dev.rally.bridge` no longer exists.

**On the iPhone**

The labels are the ones the iOS 26.1 simulator showed. The user's iPhone runs iOS 27, so a label may differ.

1. Open the Tailscale app and connect. Leave VPN On Demand at its default.
2. AirDrop `rally bridge.shortcut` from the laptop to the iPhone and add it to the Shortcuts app.
3. Open the shortcut for editing. Replace the first "Text", `PASTE THE BRIDGE URL HERE`, with `https://<laptop>.<tailnet>.ts.net:8445/api/bridge/apple-health`. Replace the second "Text", `PASTE THE BRIDGE TOKEN HERE`, with the token. The "Get Contents of URL" actions send it as `Authorization: Bearer <token>`.
4. On every "Find Health Samples" action that says "Shortcuts does not have access to your … data", tap "Allow Access", then "Turn On All", then "Allow". There is one per Health type. A type left without access makes the run wait on a sheet that may never show.
5. Run the shortcut once by hand with the phone unlocked. Answer "Allow" to the question about connecting, and "Always Allow" to each question about sending health samples. There is one per Health type.
6. Run it a second time. It should ask nothing.
7. Automation, New Automation, "Time of Day", a time when the laptop is awake, "Daily", "Run Immediately", then choose "rally bridge" under "My Shortcuts".

The user built the automations with one shortcut of their own each, "Rally trigger : Time" and "Rally trigger : Yazio or Suunto". Each holds one "Run Shortcut" action that runs the bridge shortcut. So a notification about a run names the trigger shortcut, and the bridge shortcut can be swapped without touching the automations.

The first shortcut asked for 200 samples of the nine small types (the eight nutrients and Flights Climbed) and 1000 of the four dense ones (Walking + Running Distance, Active Energy, Resting Energy, and Steps). On 2026-12-08 a second shortcut, "rally bridge 2", replaced the first. It asks for 50 samples of the nine small types and 150 of the four dense ones, and adds Heart Rate last with 1000. AirDrop, the two pastes, the Health access for the new type, and 14 "Always Allow" answers took the user one pass. Both of its runs started by hand delivered all 14 types and the end.

If a run shows "No Samples Found", the type it names has no data. Remove that type from `bridgeTypes`, generate and sign the shortcut again, and repeat from step 2.

### The Health types the trial reads

The user read these in the Health app on 2026-12-05 as the types that have data. The Heart and Sleep categories had none ticked. That check missed heart rate, which the Health app showed on 2026-12-07, so it is no proof that sleep or HRV are absent.

| Health app label | Stored name |
|---|---|
| Dietary Energy | Dietary Calories |
| Carbohydrates | Carbohydrates |
| Protein | Protein |
| Total Fat | Total Fat |
| Saturated Fat | Saturated Fat |
| Fiber | Fiber |
| Dietary Sugar | Sugar |
| Sodium | Sodium |
| Flights Climbed | Flights Climbed |
| Walking + Running Distance | Walking + Running Distance |
| Active Energy | Active Calories |
| Resting Energy | Resting Calories |
| Steps | Steps |
| Heart Rate, added 2026-12-08 | Heart Rate |

Each of the first shortcut's 13 stored names was loaded into a "Find Health Samples" action on the simulator, and the action showed the label in the left column. Heart Rate was checked on the iPhone instead, where it delivered samples.

## What arrived

From the user's iPhone over Tailscale. The tables began as the snapshot of the first evening, 2026-12-05, from three runs started by hand and one by an automation. Rows added later say when. Counts and names only. `scripts/bridge-report.ts` prints the tables.

### Setting up, as it went on the iPhone

- The signed shortcut file arrived by AirDrop and was added to the Shortcuts app on iOS 27.
- The first run read 200 Dietary Energy samples and then stopped at the post: "This action is trying to share 200 Health items, which is not allowed. You can allow this in Settings." The switch is Settings, Apps, Shortcuts, Advanced, "Allow Sharing Large Amounts of Data". It is off by default and applies to every shortcut on the phone. Six items needed no switch on the simulator, so the threshold lies between 6 and 200. With the switch on, the run went on.
- The run in which the user answered the "Always Allow" questions stored 9 of 13 types and then stopped with no message at the first type that asks for 1000 samples. The cause was not established. The next run, started by hand, stored all 13 types and the end with no question asked.
- On the iPhone the user searched the actions for "workout" and found only "Start Workout", "End Workout", and "Log Workout".

### Fields that arrived, by source app

Every sample carries `value`, `unit`, `start`, `end`, `duration`, `source`, and `name`.

| Health type | Source app | What the samples look like |
|---|---|---|
| Dietary Energy, Carbohydrates, Protein, Total Fat | Yazio | Instants. Several per day, each with its own time to the second. The four types share the same times: one logged entry writes one sample per nutrient. |
| Saturated Fat, Dietary Sugar, Fiber, Sodium | Yazio | The same, on fewer entries. Not every entry carries them. |
| Active Energy | Yazio | Spans of about ten minutes. Yazio writes activity energy as well as nutrition. |
| Steps, Active Energy | Suunto | Spans of ten minutes through the day. |
| Walking + Running Distance | Suunto | One sample per workout, spanning the workout. The user confirmed two samples as trail runs. The span of the first is a little longer than the duration the watch reports for that run, so the span is start to end, not the watch's own duration. |
| Heart Rate | Suunto | One sample per ten minutes, each spanning exactly ten minutes and starting on the ten-minute mark, in `count/min`. First read on 2026-12-08. No other app wrote heart rate. |
| Steps, Walking + Running Distance, Active Energy, Resting Energy, Flights Climbed | The iPhone, under its own device name | Spans of a few minutes. |

- `source` is the app's name, "Yazio" or "Suunto". The iPhone's own samples carry the name the user gave the phone.
- `value` is a plain decimal with a point, with up to 19 decimals. `name` is the same number rounded and written for the phone's region, with a decimal comma here. Use `value`.
- `duration` arrives as text in several shapes, such as `0`, `9:59`, and `1:02:03`. Compute a duration from `start` and `end`.
- `start` and `end` carry the offset of the sample's own date, `+01:00` or `+02:00`.

**Yazio writes per logged entry, not per day.** A day held up to 13 entries with distinct times. Entries arrive seconds apart, for example three within 45 seconds, which fits one sample per added item and not one per meal. Eight of eleven entries stamped on 2026-12-06 and 2026-12-07 reached the laptop one to sixteen minutes after their stamp, so the stamp follows the moment of entry. Three entries first arrived at the same clock time as their stamp, a day later, which fits the diary day combined with the clock time of entry. Both readings come from the pattern of times. On 2026-12-07 the user confirmed the habit behind the second one: they often log a day's food the day after. So a day's nutrition can arrive a day late, the date of a stamp is likely the diary day, and its time of day is not the meal time. The user logs mostly through a client of their own, described below, and keeps no record of the entries, so one item per sample rests on the times alone. An entry made in the Yazio app itself has not been observed with notes.

The user also logs through a client of their own that is not the Yazio app, and reports that such entries behave differently from the app's Quick Add. rally does not use that route (D74). The bridge sees only what the Yazio app writes to Apple Health.

### Expected fields that did not arrive

| Expected | Result | Why |
|---|---|---|
| A workout: sport, total duration, the workout as one record | Did not arrive | The Shortcuts app has no action that reads workouts, on the simulator or on the iPhone. The Health app does show workouts, and on 2026-12-07 it showed that Suunto may write Workouts and Workout Routes, along with Heart Rate, Cardio Fitness, Active Energy, Steps, and three distance types. |
| Heart-rate detail inside a workout | Did not arrive | Heart rate does arrive, at one value per ten minutes, during a workout as at rest. An hour of running carries about six samples. The limit is in what Suunto writes to Apple Health, not in the bridge: the bridge delivered every heart-rate sample it asked for. On 2026-12-05 the user had found no heart-rate data in the Health app, and on 2026-12-07 it was there. Why it was missed is not known. |
| Heart-rate variability, resting heart rate, cardio fitness, sleep | Not found in the Health app | The user found none of them on 2026-12-05, in a check that also missed heart rate. |
| Water, weight, body fat | Not found in the Health app | The user found none of them on 2026-12-05, in the same check. |
| A sample identifier | Does not exist | The Shortcuts app exposes eight properties of a sample, and none is an identifier. |
| The food's name or the meal | Did not arrive | A nutrition sample carries a number, a unit, and a time. |

### The three reported failure modes

**A locked phone: confirmed.** An automation set for 20:10 fired on time with the phone locked. Its start post arrived at 20:10:02, so the trigger and the network path worked. No Health data followed in eight minutes. In the unlocked run the first data arrived 1.5 seconds after the start. The phone showed a notification, and its text was not captured. Five later fixed-time runs ended the same way (see "Runs per version of the shortcut and trigger").

**What the locked phone shows.** On 2026-12-08 the user sent the lock screen during a run: a banner titled "Find Health Samples Where" with the text "Tap to run "Find Health Samples Where"" and the buttons "Cancel" and "Continue". The user sees it often. So a locked phone does not fail the Health read. It holds the run at the first Health action until a person taps, and an unattended run ends there. This matches every unattended run that sent a start and nothing else. The one hand-started run without data stopped at the sharing limit instead. The user reports that tapping "Continue" shows nothing further, so the phone gives no sign of whether the run went on.

### Runs per version of the shortcut and trigger

The whole trial, 2026-12-05 to 2026-12-09, counted from the 65 runs whose start reached the laptop. 57 of them delivered Health data. At least two more runs reached nothing, one early in the afternoon of 2026-12-08 and the 13:00 automation on 2026-12-09, and are not counted. So every rate below is out of the runs that reached the laptop. A run is attributed to a trigger by the minute it started in, which is an inference. The five runs started by hand on 2026-12-05 and 2026-12-08 to set up a shortcut are left out of the table. One of them, the first, was refused at 200 items and delivered nothing. The eight runs without Health data are that one, five fixed-time runs of the first shortcut, one app-closed run, and the fixed-time run of the second shortcut.

| Version | Trigger | Runs | Complete | What the others did |
|---|---|---|---|---|
| First, 13 types | Time of day (20:10 test, 21:30, 13:00) | 8: the test, and 7 runs in 6 scheduled minutes, two of them at 21:30 on 2026-12-07 | 2 | Five sent their start and no Health data. One delivered ten types in 21 seconds and stopped. The user reports the phone was locked for the 20:10 test and for 13:00 on 2026-12-06. The complete runs, 21:30 on 2026-12-06 and 13:00 on 2026-12-08, took 71 seconds each. |
| First, 13 types | Yazio or Suunto closed | 46 | 30 | Ten delivered all eight nutrition types and stopped among the four large types. Five delivered fewer, four of them started within seconds of another run. One sent only its start. |
| Second, 14 types | Time of day (21:30, 13:00) | 1 of 2 scheduled | 0 | 21:30 on 2026-12-08 sent its start and no Health data. 13:00 on 2026-12-09 sent nothing, see below. |
| Second, 14 types | Yazio or Suunto closed | 5 | 2 | Three delivered all eight nutrition types and stopped among the dense types, about 20 to 26 seconds in. |

- For a run that stopped 9 seconds in, early in the afternoon of 2026-12-06, the phone showed "Shortcut Timed Out" under the name of the automation's shortcut. The user reports the phone was locked. Three types arrived before the stop, so Health stayed readable for a few seconds.
- A complete run took 71 to 232 seconds with the first shortcut, and 59 to 67 seconds unattended with the second. Nutrition is posted in the first ten seconds, which is why it arrived in 45 of the 51 app-closed runs while the whole run completed in 32.
- The long part of a run is the dense types. Every run that stopped after the nutrition types stopped there. The second shortcut lowered their limits to test this, and the next item shows the result.
- With the second shortcut, two app-closed runs on the evening of 2026-12-08 still stopped among the dense types, after 21 and 26 seconds, and the phone showed "Shortcut Timed Out" under "Rally trigger : Yazio or Suunto". The user reports opening Yazio without logging anything and probably locking the phone after closing it. So the lower limits did not keep a run going once the phone was locked.
- Early in the afternoon of 2026-12-08 the phone showed "The request timed out" under "Rally trigger : Yazio or Suunto", and no post of that run reached the laptop. The laptop's power log shows why: it entered idle sleep a few minutes before, on battery at 6%, was plugged in 23 seconds later, and stayed asleep apart from short maintenance wakes until a key press about 35 minutes later. Its settings keep it awake only on mains power, and plugging in did not wake it. This was the only sleep that day. So "The request timed out" names a server that cannot be reached, while "Shortcut Timed Out" names a run that stalled on the phone.
- Later on 2026-12-08, with the second shortcut: an app-closed run delivered all 14 types and the end in 59 seconds, Heart Rate included. The time-of-day run at 21:30 sent its start and no Health data in the next ten minutes, the pattern of a locked phone. The laptop had restarted at 21:27. The bridge's LaunchAgent and the Tailscale serve mapping came back without help, and the 21:30 start was stored, so the restart did not cause the gap.
- No run reached the laptop after the first hours of 2026-12-09, including the 13:00 automation. At 13:10 Tailscale listed the iPhone as offline since the first hours of the day. The laptop had not slept that day and the serve mapping was in place. Whether the phone was off, out of coverage, or had its Tailscale connection down was not established.

**Heart-rate detail: confirmed as missing, for a different reason than reported.** The report was that the automation struggles with heart-rate detail. It does not struggle. On 2026-12-08 a read of 1000 heart-rate samples took 10 seconds and posted 100 kB. But Suunto writes one heart-rate value per ten minutes, and the 1000 samples reach back 19 days. At that rate a full series would fill about 7 days, so the series has gaps. Each of the four workouts in that window holds one sample per ten minutes of its length. That is too coarse for the three-zone intensity model of D10. Whether the workout record that Suunto also writes holds a finer series was not tested, since the Shortcuts app cannot read workouts.

**Volume.** With the first shortcut, a type with 200 samples took about one second to read and post, and a type with 1000 samples took 13 to 20 seconds in the fastest runs and longer in slow ones. A run of 13 types and 5,800 samples took 71 to 232 seconds. With the second shortcut, the nine types at 50 samples took 0.4 to 1.5 seconds each, and the four types at 150 samples still took 8 to 14 seconds each. The whole run of 14 types took 59 to 67 seconds unattended. So the time of a dense type does not fall in step with its limit. The ten-year window that every read uses is a likely cause, and that was not tested.

**Samples of several source apps overlapping in time: confirmed.** "Find Health Samples" returns the samples of every source app, side by side. On the first day Active Energy came from three sources on 15 shared days, Steps from two on 23 shared days, and Walking + Running Distance from two on 26 shared days. No sample was identical across sources. In the last complete run, on 2026-12-09, many samples overlapped in time a sample of another source. Steps: Suunto 63 of 76, the iPhone 57 of 74. Active Energy: Suunto 31 of 31, Yazio 66 of 76, the iPhone 42 of 43. Distance: Suunto 4 of 4, the iPhone 34 of 146. So the repeat is in overlapping time, not in equal records, and a sum across sources counts the overlapping spans more than once, up to three times for Active Energy. That the overlapping samples record the same activity is an inference.

### Repeats between runs

Each run sends the latest samples of each type, so most of a run repeats the one before. Of the samples delivered twice on the first day, all were removed by treating type, source, start, end, and value together as the sample's identity. Five of 1000 Resting Energy samples were equal on all five and count once. Whether those five are true repeats in Apple Health cannot be told from what the Shortcuts app exposes.

Over the whole trial, two findings rule out a single identity key:

- **An edit in Yazio keeps the time and changes the value.** Four Yazio entries changed value between runs while their start and end stayed the same, for example one Dietary Energy entry between two runs minutes apart. The other nutrients of the same entries changed with them. A key that includes the value keeps the old and the new value and counts the entry twice. No other Yazio sample left a later run that still covered its time, so no deletion was observed.
- **The iPhone writes Resting Energy samples with equal times and different values.** A key without the value merges samples that Apple Health keeps apart.

**How far back a read reaches.** The reads take the newest samples by start date. In the last complete run, on 2026-12-09, Active Energy reached back 1.3 days, Steps 2.2, Resting Energy 2.7, distance 5.5, the nutrients 12 to 48, and Heart Rate 19. A gap between successful reads of a type longer than its reach loses that span of the type. A partial run that reached the type counts. Only a read that reaches further back recovers the span: one after a deletion, one after a raised limit, or one that returns fewer samples than its limit.

## Recommendation

Written on 2026-12-09 from the runs above. These recommendations close T1 and T2 for the bridge. Storing samples belongs to milestone 2.

### T1. What the bridge delivers, how reliable it is, and how to deduplicate it

**What it is for.** Daily nutrition from Yazio, and daily steps, distance, and energy. It is not a route for workouts, which the Shortcuts app cannot read, or for heart-rate detail, which Suunto writes at one value per ten minutes. Both wait for the export file (T3, parked by D72) or the mobile app, and whether either one delivers finer heart rate is untested.

**Reliability.**

1. Keep the trigger on closing Yazio or Suunto as the main trigger. It fires while the phone is in hand and unlocked. Of the runs that reached the laptop, it completed 32 of 51 and delivered nutrition in 45. A fixed time completed 2 of 9, mostly because a locked phone holds the run at the first Health read. Keep one fixed time at most, as a backstop.
2. Keep nutrition first in the type list, and add new types after it. A run cut short by a lock still delivers what it reached.
3. Treat every run as partial. Each type stands alone, and nothing waits for the end marker.
4. Keep the server reachable. The laptop must be on mains power, where its sleep is off. A lost run shows on the phone as "The request timed out".
5. Expect a lost span of a dense type when no run reads that type for more than about a day (see "How far back a read reaches"). A partial run that reached the type counts.

Lower limits did not make a run short enough to finish once the phone locks. A narrower search window for the dense types may, and it is untested.

**Deduplication.** Store each type of each run as a snapshot of a window, not as new rows. For one type, a run holds every sample of every source from its oldest start onward, up to its limit. A sample can start after the run's own stamp, because the stamp is taken before the reads. So when a type's body arrives:

1. Order bodies by read time, then arrival time, then file name. For trial receipts, arrival stands in for the missing read time. Overlapping trial runs can therefore arrive out of order. For each user and type, the database stores the last applied position in the same transaction as the samples. Skip positions at or before it. Older samples found only in a skipped body wait for a read that reaches that far.
2. If the run returned fewer samples than its limit, it holds the whole type over the ten-year window it reads. Replace every stored sample of that type inside that window. If the limit is unknown, skip this step.
3. Otherwise delete the stored samples of that type with a later start than the run's oldest start, and insert the run's samples from after that start. Compare starts as instants, since they carry `+01:00` or `+02:00`.
4. At exactly the oldest start, the limit may have cut through equal times. Keep the stored samples there, and add a sample of the run only where the run holds more copies of it than the store, matching on source, start and end as instants, and value.

- An edit in Yazio replaces the old value when the read covers that time. At the oldest start of a read that reached its limit, both values stay until a read reaches further back or a short read covers that time.
- A short read's window ends at `readAt`. If it includes a sample dated later, an edit can leave both values and a deletion can leave the old value until a later read covers that time. This happened with invented samples. Whether the phone returns future samples is untested.
- A deletion in Apple Health takes effect in the store on the next read that covers that time. The trial observed no deletions. If a type has no samples left, its read stops the run (see "What stops a run"), so no body arrives and the store keeps the deleted samples.
- A sample at a run's oldest start that the limit cut off, and that the store does not hold, waits for a run that reaches further back.
- A change older than the run's oldest start, such as an edit, a deletion, or an entry backdated in Yazio, does not arrive at all until a read reaches back past it, as in "How far back a read reaches".
- Equal-time samples stay as Apple Health holds them.
- Storing the same run twice gives the same rows, and a type missing from a partial run changes nothing.
- For trial files the importer matches the start body's ordered type list to the two known shortcuts. The first read 13 types at 200 or 1000 samples each. The second read 14 types at 50, 150, or 1000. Without a matching start, the limit stays unknown.

**Across source apps.** Never add up all sources. For each type and day, sum one source: Suunto for steps, distance, and active energy, the iPhone on a day without Suunto samples, and Yazio only for nutrition. The rule undercounts a day on which the iPhone recorded activity that Suunto did not. Suunto writes distance only per workout, so on a workout day the rule keeps only the workout's distance, and on a day with Suunto samples of that type it drops a walk without the watch. Check the rule at milestone 2 against the daily totals the Health app shows, which apply its own source order. Built at milestone 2 as D51 in `docs/DECISIONS.md`, with the iPhone found as the busiest source that is neither Suunto nor Yazio. The comparison with the Health app is still to do.

**Late entries.** A Yazio entry can arrive a day after its diary day. Recompute a day's totals whenever a run adds, changes, or removes samples of it. Built at milestone 2: each read recomputes those days in its own transaction, and a sample counts on the date of its start in the phone's offset (D50).

### T2. The private-access tool: Tailscale

Compared on 2026-12-05 from both vendors' current pages, before anything was installed:

| | Tailscale Serve | Cloudflare Tunnel with Access |
|---|---|---|
| Exposure | Reachable only from the user's own devices. Nothing is published. | A public hostname. Cloudflare's page: "Anyone on the Internet can now access the application at the specified hostname", until an Access application restricts it. Needs a domain on Cloudflare. |
| The phone | The Tailscale VPN must be up when a run fires. Only one VPN app can hold VPN On Demand. | No VPN. The shortcut sends a service token in headers, and the token expires. |
| HTTPS | Ends on the laptop, with a certificate for its tailnet name. | Ends at Cloudflare. That is an inference, not read on a Cloudflare page. |
| D32 | Matches "reached over private access only". | Contradicts it, and needs a decision entry first. |
| Install | Already on both devices. | `cloudflared` already runs on the laptop for something else. |

The user chose Tailscale on 2026-12-05, recorded as D44. The laptop runs `tailscale serve --bg --https=8445 http://127.0.0.1:4310`.

**Observed from 2026-12-05 to 2026-12-09:**

- Every post that reached the laptop came over the tailnet with a valid certificate, also while the user was away from home.
- The serve mapping and the bridge server came back without help when the laptop restarted on 2026-12-08.
- One loss on the laptop's side: it slept on battery for about 35 minutes on 2026-12-08.
- One gap on the phone's side: from the first hours of 2026-12-09 the iPhone was offline on the tailnet, and no run arrived. The cause was not established.

**Recommendation: keep Tailscale while the laptop is the server.** It matches D32, and no health data sits behind a public hostname. Its cost is that the phone's VPN must be up, and the gap of 2026-12-09 may be that cost. If such gaps recur, the fallback agreed on 2026-12-05 is Cloudflare Tunnel with Access, after a decision entry that amends D32. The cloud host (T9, milestone 6) reopens the question in any case.
