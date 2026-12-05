# The Apple Health bridge

How the bridge of D8 works, what was observed while building it, and what milestone 1 found. Read this before you touch the bridge endpoint, the shortcut, or the list of Health types.

**Status: in trial since 2026-12-05.** Everything marked "simulator" was observed on an iPhone 17 Pro simulator running iOS 26.1, with invented Health entries. Everything marked "iPhone" was observed on the user's iPhone 15 Pro, which reports iOS 27.2 in its requests, either in the payloads the laptop stored or by the user on the phone's screen. The trial runs for several days. "What arrived" holds the first day, and "Recommendation" is written when the trial ends.

## How it works

1. A shortcut named "rally bridge" runs in the iOS Shortcuts app, started each day by a personal automation.
2. For each Health type in its list, the shortcut reads the latest samples and posts them to `POST /api/bridge/apple-health` with the header `Authorization: Bearer <token>`.
3. The endpoint checks the token and keeps each request body as one file in the folder that `RALLY_BRIDGE_DIR` names. There is no database until milestone 2.
4. `scripts/bridge-report.ts` reduces the stored files to counts and names.

| Part | File |
|---|---|
| The endpoint | `apps/web/app/api/bridge/apple-health/` |
| The parser | `packages/ingest/src/apple-health-bridge.ts` |
| The shortcut generator and the list of Health types | `packages/ingest/src/apple-health-shortcut.ts` |
| The report | `packages/ingest/src/bridge-report.ts` |

The shortcut is generated, not built by hand. `node scripts/bridge-shortcut.ts <file>` writes it from the same type list the parser knows. The file holds placeholders where the URL and the token go.

### Configuration

| Variable | Meaning |
|---|---|
| `RALLY_BRIDGE_TOKEN` | The bearer token, at least 32 characters. |
| `RALLY_BRIDGE_DIR` | An absolute folder outside every git checkout. The endpoint refuses a folder inside one, because real health data never goes into git and a worktree can be removed. |

With either variable missing or refused, the endpoint answers 503 and logs which variable, never its value.

### What one run posts

One run posts a start, then one body per Health type, then an end. Each body carries `run`, the time the run began, which groups them.

```json
{ "run": "2026-01-02T04:04:00+01:00", "stage": "start", "types": "Protein\nHeart Rate" }
{ "run": "2026-01-02T04:04:00+01:00", "stage": "data", "type": "Protein",
  "value": "12.5\n34", "unit": "g\ng",
  "start": "2026-01-01T19:30:00+01:00\n2026-01-01T12:10:00+01:00",
  "end": "2026-01-01T19:30:00+01:00\n2026-01-01T12:10:00+01:00",
  "duration": "0\n0", "source": "Invented App\nInvented App", "name": "12.5 g\n34 g" }
{ "run": "2026-01-02T04:04:00+01:00", "stage": "end" }
```

The values above are invented. A data body holds one line per sample in every column. The parser splits the columns into samples and rejects a body whose columns disagree. `source` is the app that wrote the sample to Apple Health.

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

Set up on 2026-12-05. Nothing in this section is in the repo except the commands.

**On the laptop**

| Piece | Where | Note |
|---|---|---|
| Token and folder | `~/.config/rally/bridge.env`, mode 600 | Holds `RALLY_BRIDGE_TOKEN` and `RALLY_BRIDGE_DIR`. |
| Payload files | `~/.local/share/rally/bridge/` | One file per request. |
| The server | `~/Library/LaunchAgents/dev.rally.bridge.plist` | Runs `next start` on `127.0.0.1:4310` from the worktree at login and restarts it if it exits. Remove it with `launchctl bootout gui/$(id -u)/dev.rally.bridge` and delete the file. |
| Private access | `tailscale serve --bg --https=8445 http://127.0.0.1:4310` | Tailnet only. Undo with `tailscale serve --https=8445 off`. Never `tailscale serve reset`: the laptop serves other ports. |
| The signed shortcut | `~/.local/share/rally/shortcut/rally bridge.shortcut` | Written by `node scripts/bridge-shortcut.ts`, converted with `plutil -convert binary1`, signed with `shortcuts sign --mode anyone`. |

`shortcuts sign` timed out on an XML property list in `/tmp` and worked on a binary one under the home folder. Which of the two differences mattered was not isolated.

After a change to the bridge code, run `pnpm build`, then `launchctl kickstart -k gui/$(id -u)/dev.rally.bridge`.

**On the iPhone**

The labels are the ones the iOS 26.1 simulator showed. The user's iPhone runs iOS 27, so a label may differ.

1. Open the Tailscale app and connect. Leave VPN On Demand at its default.
2. AirDrop `rally bridge.shortcut` from the laptop to the iPhone and add it to the Shortcuts app.
3. Open the shortcut for editing. Replace the first "Text", `PASTE THE BRIDGE URL HERE`, with `https://<laptop>.<tailnet>.ts.net:8445/api/bridge/apple-health`. Replace the second "Text", `PASTE THE BRIDGE TOKEN HERE`, with the token. The "Get Contents of URL" actions send it as `Authorization: Bearer <token>`.
4. On every "Find Health Samples" action that says "Shortcuts does not have access to your … data", tap "Allow Access", then "Turn On All", then "Allow". There is one per Health type. A type left without access makes the run wait on a sheet that may never show.
5. Run the shortcut once by hand with the phone unlocked. Answer "Allow" to the question about connecting, and "Always Allow" to each question about sending health samples. There is one per Health type.
6. Run it a second time. It should ask nothing.
7. Automation, New Automation, "Time of Day", a time when the laptop is awake, "Daily", "Run Immediately", then choose "rally bridge" under "My Shortcuts".

If a run shows "No Samples Found", the type it names has no data. Remove that type from `bridgeTypes`, generate and sign the shortcut again, and repeat from step 2.

### The Health types the trial reads

The user read these in the Health app on 2026-12-05 as the types that have data. The Heart and Sleep categories had none ticked, which is checked again before it is recorded as a finding.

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

Each stored name was loaded into a "Find Health Samples" action on the simulator, and the action showed the label in the left column.

## What arrived

From the user's iPhone on 2026-12-05, over Tailscale. Three runs started by hand and one by an automation. Counts and names only. `scripts/bridge-report.ts` prints the tables.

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
| Walking + Running Distance | Suunto | One or two samples a day, each spanning tens of minutes up to about two hours. This looks like one sample per workout. It is not confirmed against a known workout yet. |
| Steps, Walking + Running Distance, Active Energy, Resting Energy, Flights Climbed | The iPhone, under its own device name | Spans of a few minutes. |

- `source` is the app's name, "Yazio" or "Suunto". The iPhone's own samples carry the name the user gave the phone.
- `value` is a plain decimal with a point, with up to 19 decimals. `name` is the same number rounded and written for the phone's region, with a decimal comma here. Use `value`.
- `duration` arrives as text in several shapes, such as `0`, `9:59`, and `1:02:03`. Compute a duration from `start` and `end`.
- `start` and `end` carry the offset of the sample's own date, `+01:00` or `+02:00`.

**Yazio writes per logged entry, not per day.** A day held up to 13 entries with distinct times. Whether an entry is one food item or one meal, and whether its time is when the food was eaten or when it was typed in, is not settled. The user could not say from memory. A day with noted entries settles it.

### Expected fields that did not arrive

| Expected | Result | Why |
|---|---|---|
| A workout: sport, total duration, the workout as one record | Did not arrive | The Shortcuts app has no action that reads workouts, on the simulator or on the iPhone. The Health app does show workouts. |
| Heart rate, and heart-rate detail inside a workout | Did not arrive | The Health app on the iPhone has no heart-rate data at all. This is upstream of the bridge: Suunto is not writing heart rate to Apple Health on this phone. The user is checking the Suunto app's settings. |
| Heart-rate variability, resting heart rate, cardio fitness, sleep | Not present in the Health app | The user ticked none of them as having data. |
| Water, weight, body fat | Not present in the Health app | The user ticked none of them as having data. |
| A sample identifier | Does not exist | The Shortcuts app exposes eight properties of a sample, and none is an identifier. |
| The food's name or the meal | Did not arrive | A nutrition sample carries a number, a unit, and a time. |

### The three reported failure modes

**A locked phone: confirmed.** An automation set for 20:10 fired on time with the phone locked. Its start post arrived at 20:10:02, so the trigger and the network path worked. No Health data followed in eight minutes. In the unlocked run the first data arrived 1.5 seconds after the start. The phone showed a notification, and its text was not captured. One run is one observation. The daily runs at 13:00 and 21:30 add to it.

**Heart-rate detail: not testable yet.** There is no heart-rate data in Apple Health on this phone. Volume was tested with other types instead. A type with 200 samples took about one second to read and post. A type with 1000 samples took 20 to 42 seconds. The whole run of 13 types and 6,000 samples took 121 seconds.

**The same data twice across source apps: confirmed.** "Find Health Samples" returns the samples of every source app, side by side. On the first day Active Energy came from three sources on 15 shared days, Steps from two on 23 shared days, and Walking + Running Distance from two on 26 shared days. No sample was identical across sources, so the repeat is in overlapping time, not in equal records. A sum across sources counts the same activity two or three times.

### Repeats between runs

Each run sends the latest samples of each type, so most of a run repeats the one before. Of the samples delivered twice on the first day, all were removed by treating type, source, start, end, and value together as the sample's identity. Five of 1000 Resting Energy samples were equal on all five and count once. Whether those five are true repeats in Apple Health cannot be told from what the Shortcuts app exposes.

## Recommendation

To be filled when the trial ends: reliability and deduplication (T1), and the private-access tool (T2).
