# The Apple Health bridge

How the bridge of D8 works, what was observed while building it, and what milestone 1 found. Read this before you touch the bridge endpoint, the shortcut, or the list of Health types.

**Status: in trial.** Everything below marked "simulator" was observed on an iPhone 17 Pro simulator running iOS 26.1 on 2026-12-05, with invented Health entries. Nothing here has run on the user's iPhone yet. The sections "What arrived" and "Recommendation" are filled from real payloads when the trial ends.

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

To be filled from real payloads.

## Recommendation

To be filled when the trial ends: reliability and deduplication (T1), and the private-access tool (T2).
