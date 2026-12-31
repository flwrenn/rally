---
version: alpha
name: Rally
description: Fault Line, the visual identity for Rally's training week.
colors:
  canvas: "#F6E8DF"
  ink: "#241920"
  primary: "#F2B7AE"
  berry: "#80384E"
  muted: "#53454D"
  planned: "#EFDBD3"
  planned-edge: "#975265"
  rule: "#BCA2A4"
  on-dark-muted: "#E0CFD2"
  action-hover: "#FFCFBF"
  effort-step: "#7D6472"
  unsaved: "#A8687A"
typography:
  title:
    fontFamily: Archivo Black
    fontWeight: 400
    fontSize: 2.125rem
    lineHeight: 1.04
    letterSpacing: -0.045em
  heading:
    fontFamily: Archivo Black
    fontWeight: 400
    fontSize: 1.5625rem
    lineHeight: 1.04
    letterSpacing: -0.045em
  date:
    fontFamily: Archivo Black
    fontWeight: 400
    fontSize: 1.875rem
    lineHeight: 1.1
    letterSpacing: -0.05em
  body:
    fontFamily: Archivo
    fontWeight: 400
    fontSize: 0.9375rem
    lineHeight: 1.35
  label:
    fontFamily: Archivo
    fontWeight: 600
    fontSize: 0.875rem
    lineHeight: 1.35
  action:
    fontFamily: Archivo
    fontWeight: 700
    fontSize: 1.0625rem
    lineHeight: 1.35
  small:
    fontFamily: Archivo
    fontWeight: 400
    fontSize: 0.8125rem
    lineHeight: 1.3
spacing:
  gap: 0.5rem
  inset: 1rem
rounded:
  tile: 0px
  control: 0.25rem
components:
  week:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
  week-caption:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.muted}"
    typography: "{typography.small}"
  hour-line:
    backgroundColor: "{colors.rule}"
    height: 1px
  header:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.canvas}"
    typography: "{typography.heading}"
  date:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.date}"
    rounded: "{rounded.tile}"
  layer-planned:
    backgroundColor: "{colors.planned}"
    textColor: "{colors.ink}"
    rounded: "{rounded.tile}"
  layer-planned-outline:
    backgroundColor: "{colors.planned-edge}"
    width: 1px
  layer-logged:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.ink}"
    rounded: "{rounded.tile}"
  effort-ledge:
    backgroundColor: "{colors.berry}"
  effort-ledge-unsaved-stripe:
    backgroundColor: "{colors.unsaved}"
  effort-step-off:
    backgroundColor: "{colors.effort-step}"
  ground:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.canvas}"
    typography: "{typography.title}"
  ground-label:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-dark-muted}"
  primary-action:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.ink}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
  primary-action-hover:
    backgroundColor: "{colors.action-hover}"
    textColor: "{colors.ink}"
---

# Rally design system

## Overview

**Fault Line** is Rally's visual identity. It should feel like an independent athletics club. Three things carry it: the mountain print, heavy lettering, and a week built like rock.

In rock, a fault is where a layer breaks and one side slides past the other. The mountain keeps standing. Rally does that to a week: a session is missed, the pieces move, and the week holds.

The week is called **Strata**. Each session is a layer, as tall as it is long, stacked on its day. Every mark has one meaning. If a mark means nothing, remove it.

**Design status, 31 December 2026.** The two images are the reference, with invented records. The app has all of it except the moving sky. Build a part only when an issue asks for it. Product behavior comes from Rally's project docs and application code.

![Seven days of stacked sessions above a plum band that holds the open session](desktop.png)

| Reference | What to look for |
|---|---|
| [Desktop, 1440 × 900](desktop.png) | The whole week, the open session on the ground below, an effort chosen but not saved |
| [Phone, 390 × 844](phone.png) | The same week and the same ground at phone width |
| [Wordmark](rally.svg) | One color, broken by the fault |
| [App icon](app-icon.svg) | The R, with the two colors swapped at the fault |
| [Mountain](mountain.svg), [phone version](mountain-phone.svg) | The ridge alone. The sky goes behind it |
| [Sport icons](icons) | [Trail running](icons/trail-running.svg), [gym](icons/gym.svg), [bouldering](icons/bouldering.svg), [other](icons/other.svg) |
| [Star](icons/star.svg) | The mark of a Key session |

## The mark

The wordmark is RALLY cut by one crack. The top slides right along it. The crack rises 4 degrees, the same angle the week leans.

- Use it in Ridge pink on Plum, or in Plum on Bone or Ridge pink. One color at a time.
- Keep it at least 112px wide. Below that the crack closes, so use the app icon.
- Use the drawing as it is. Do not type the word, move the crack or add an outline.

The **app icon** is the R alone. Ridge pink and Plum swap at the fault, so the break still shows at 16px. Its crack rises 14 degrees because the line is short. The file is a full square, and each platform rounds its own corners. On Bone its pink half has a weak edge, so use the wordmark there. Where the wordmark does not fit, give the icon a thin Plum outline.

## Sport icons

Each icon is a solid shape on a 24-unit grid. A cut through a shape is 2 units wide, and a gap between two parts is about 1.6 or wider. Keep the icons at 18px or larger, in one color, with the sport's name beside them. The layers of the week are the exception. They have no room for the name of the sport, so the text equivalent of the layer says it. On a laptop it is 13 to 20px there, by the room beside the words. On a phone it is 16px, and less on a short or narrow layer, so that it fits between the outlines.

| Sport | Drawing |
|---|---|
| Trail running | A mountain cut by a trail |
| Gym | A loaded barbell |
| Bouldering | Three climbing holds |
| Other | A stopwatch, because any sport has minutes |

## Colors

| Token | Use | Text on it |
|---|---|---|
| `canvas` · Bone | The page and the space between days | `ink`, or `muted` for secondary text |
| `ink` · Plum | Header, ground, the open day, outlines of logged sessions | `canvas`, `primary` for display, `on-dark-muted` for labels |
| `primary` · Ridge pink | What was logged, the main action, the mountain, today when it is open | `ink` |
| `berry` · Deep rose | Effort, today on Bone, focus on Bone | `canvas` |
| `planned` | What was planned, always with a `planned-edge` outline | `ink` |
| `rule` | Hour lines | Never the only cue for a control or state |
| `effort-step` | Effort steps that are not chosen, on Plum | None |
| `unsaved` | The stripes of a ledge that is not saved yet | None |

The tinted page is deliberate. Bone is Rally's own neutral.

Plum on Bone gives 14.19:1. Plum on Ridge pink gives 9.85:1. Deep rose on Bone gives 6.76:1. Ridge pink on Bone gives only 1.44:1 and `planned` on Bone only 1.11:1, so both need an outline. Deep rose on Plum reaches 2.10:1, so focus and the today bar turn Ridge pink on Plum.

Color never says good or bad. Effort grows wider, and no color marks a session as short, late or missing ([D16](../DECISIONS.md)).

## Typography

- **Archivo Black** carries the week, dates and the open session. It has one weight, loaded as 400.
- **Archivo** carries everything else, then Helvetica, Arial and sans-serif. It is the text version of the same family. Use tabular numerals.
- Archivo sets its words close together. Add `word-spacing: 0.08em`, and let buttons and inputs inherit it. Archivo Black needs none.
- Serve both fonts from Rally, with their SIL Open Font License files.
- Write in sentence case. Capitals are kept for one thing, the title on the ground. Set them with CSS and keep the source text in sentence case.

| Text | Token | Desktop | Phone |
|---|---|---|---|
| Title on the ground | `title` | 34px | 27px |
| Dates of the week | `heading` | 25px | 18px |
| Day numbers | `date` | 30px | 19px |
| Details on the ground | `body` | 15px | 15px |
| Main action | `action` | 17px | 17px |
| Session names on a layer | `label` at weight 700 | 14px, or 12.5px on a short layer | Not on the layer |
| Time above each day | `label` at weight 700 | 14px | Not shown |
| Day names, other controls | `label` | 14 to 15px | 12 to 15px |
| Minutes, captions, hour lines | `small` | 13px | 12 to 13px |

## The session

| Mark | Meaning |
|---|---|
| Height | Minutes, on one scale for the whole week. Layers touch, because a gap would add height. |
| Pale box with a thin outline | The plan |
| Pink inside the box | What was logged. It rises past the box when the session ran longer. |
| Pink with no box | A session that was not planned, or whose plan is not shown this week. The words say which. |
| Deep rose ledge on the right | Effort. One step wider for each point, so its area is minutes × effort. |
| Thick plum outline | The open session |
| Dashed outline and striped ledge | Entered or changed, not saved yet |
| Bar under a date | Today |
| Sport icon | The sport |
| Star on the sport icon | A Key session. No other tier has a mark |

The pale box follows the planned minutes and the pink follows the logged minutes, on the same scale. The ledge is as tall as the pink.

A logged session shows the effort in its log. A logged effort of zero has no width, so the ground states it. A session with no log has no ledge until milestone 3 can work out its usual effort ([D14](../DECISIONS.md)).

A log joins its plan by ID, so two Easy runs on one day stay apart. When both dates are in this week, the pair sits on the planned day and the ground names the other date. When they are in different weeks, each week shows its own half ([D70](../DECISIONS.md)).

Write the numbers too: **35 of 40 min**, **30 min, no log this week**, **55 min, unplanned**. Shape alone never carries a fact. Keep **this week** in the middle one, because the log may be in another week.

A short layer puts its name and numbers on one line and drops the words, such as **Mobility 12/15**. With no log, a layer for today or later shows only its planned minutes. When a log is too short for its words, they sit on the plan above it. The text equivalent of a layer always has the full wording.

The words of a layer keep their size and their place, and the sport icon takes room that they leave. It stands above the name on a tall layer, and also on a lower one in a narrow window. Otherwise it stands at the end of the line with the minutes, or of the name when a note such as **no log this week** takes the next line. A long name with a note has it above. A layer with one line has it before the name, which moves over for it. When a low or narrow log leaves room on its plan, the icon stands on the plan above it. Without room for it, the icon is left out, with its star.

On a phone, a layer shows the icon alone. When a log is too short for it, the icon goes to the plan above, like the words. Where less than about 20px is left, there is none.

The **star** is pinned to the top right corner of the sport icon, clear of the drawing. In a line of words, or with little height, it stands beside the icon instead. It shows wherever that icon does, also on the ground, so a short Key session keeps it. An unplanned log has no tier and no star. A new tier moves the star once it is saved. The key in the header explains it.

A 5-hour session makes the others short. Keep the scale true. When a layer is too short for its name, leave the name out and keep the session reachable from its day.

## The lean

Layers, dates, the open day and the swatches in the key lean 4 degrees to the right. Text stays upright. The lean changes neither height nor area. In the interface, nothing else leans.

## Layout

The week runs Monday to Sunday and never moves when something opens. The header is above it. The **ground** is the plum band below, and it holds whatever is open. The open day joins the ground.

**Header.** It shows the dates of the week, the controls for the previous week, the next week and **This week**, and the time planned and logged. Logged time includes unplanned sessions. Show both years when a week spans two, and the year of a week that is not in this one.

**Days.** Above each day, desktop shows the time logged up to today, and the time planned after today. A log counts on the day where its layer sits.

| When | The ground shows |
|---|---|
| Rally opens | Today, on the first session with no log |
| Every session that day is logged | The day, with no session chosen |
| The day has no sessions | **No sessions**. Today also shows the latest session with no log and the next planned one |
| Nothing is open | The week, with the sessions so far that have no log and the nutrition totals of each day |

An open session shows its date, its place in the day, type, sport, planned minutes and tier. With no log it holds the logging card ([D45](../DECISIONS.md)). Minutes start at the plan, effort starts blank and one closed panel holds the body-area ratings. A blank effort lights no number, and a zero lights the 0. With a log it shows the logged minutes, effort and ratings instead. A plan with a log also offers **Log another attempt**. A session with no plan in this week has no planned minutes, no tier and no such offer. Every open session has an **Edit** button, beside **Add session**, or beside the tier on a phone. After today, the card waits behind **Log session**.

**Another attempt.** A session can be stopped and done again, and a plan takes one log ([D43](../DECISIONS.md)). **Log another attempt** opens the card with today's date and says what happens to the log that is there. The week draws the attempt at once with a dashed outline, and with a striped ledge once an effort above 0 is chosen. That log never hides it. Saving puts the new log on the plan, and the earlier one stays as unplanned. When another client changed the log on the plan meanwhile, the card says so, keeps what was entered and names the log that is there now. When a save or a move cannot be confirmed and the week cannot be read either, the week goes until **Retry** reads it, because it could be wrong. What was entered comes back with it, unless it was saved. **Cancel** closes the card. A double tap counts once. Taps that follow each other within 400 ms are one run. The logs to choose from, the card and the buttons that open it ignore a run that began less than 400 ms after they appeared. The logs, those buttons, **Add session**, **Edit** and every card and form also ignore one that began less than 400 ms after a save or a move ended, because the second tap of a double tap would send what nobody has read yet. The keyboard is never ignored.

When a plan has more than one log to choose from, the ground shows them under **Log on the plan**, by date. They are the log on the plan and the unplanned logs of the week with the same sport and session type. The one on the plan is filled with Bone and says so. A click on another moves the plan to it.

**Nutrition.** The totals of the open day sit at the right of the ground. On a phone, and where the ground is too narrow for a column, they sit below the card.

**New session.** The ground always has an **Add session** button. The form takes the place of the open session. A click on a day sets the date. Closing the form brings back what was open.

One switch says whether the session is **Planned** or **Logged**, with the two marks of the header. It starts on Logged up to today and on Planned after today, and it follows the date. It stops following once the switch, a tier, an effort or a rating is used. A planned session asks for a tier. A logged one asks for effort and offers the body-area ratings, like the logging card, and it is saved with no plan. Its minutes start blank.

For a logged session, the form also offers the session types that the week already has for the chosen sport, and for **Other** once its name is entered. The chosen one is filled with Bone.

The new session is drawn on its day once its minutes are entered. A planned one is a dashed box. A logged one is a dashed layer, with a striped ledge once an effort above 0 is chosen, and its words say unplanned.

A log that cannot be confirmed keeps the form open, with what was entered. Another try never makes a second log. When an earlier try had saved it, the ground says so, and says when values entered since were not saved. Closing the form after a failed try first looks for the log by its id, and holds the screen meanwhile, like a save. The ground names the log when it was saved, and says when it was not or when it was deleted since. The next form repeats the name of a log that was found. When that cannot be found out, **Add session** looks again, and brings the same entries back unless the record has the log. A week that shows the log settles it too. A refusal leaves nothing to look for. The form ignores a run of taps that began less than 400 ms after it appeared, like the logging card.

**Edit session.** **Edit** opens the New session form with what is stored ([D90](../DECISIONS.md)). A planned session with a log has two halves, and the switch with the two marks of the header picks one. It starts on Logged, and each half keeps its own entries. A session with one half names it instead. A click on a day sets the date, also in another week. The week draws a change at once: on the layer while the session stays on its day, and as a dashed layer on the day that it moves to. The saved one stays in its place until then. A striped ledge takes the place of the saved one, so that a lower effort shows. A log on a planned session of the week stays with it, whatever its date.

Saving one half stays on the form while the other one holds changes. When the session was changed elsewhere meanwhile, nothing is saved, the form keeps what was entered and takes the other values as they are stored, and another try saves. **Close** or Escape leaves the form and drops its entries.

**Delete** is on the form, below the switch, or at its end on a phone. It asks once, in the place of the form, and says what goes and what stays. **Keep** goes back to the form. The question ignores a run of taps that began less than 400 ms after it appeared, so a double tap deletes nothing. Deleting a log leaves its planned session open for another one. Deleting a planned session leaves its log, as unplanned. The week does not know of a log that is dated in another one, so the question then says that such a log stays.

Entries on a logging card that are not saved stay with their session when another day opens. Minutes and a date that nobody entered follow the plan when it changes.

The open day closes from its date, the close button or Escape. Focus stays on the date.

**Phone.** Use the same week and the same ground. This layout also serves a window narrower than 1024px, or a wider one with large text. Session names move from the layers to the ground. The time planned and logged sits in a strip below the header. **This week** shows only when another week is open.

## Shapes

Layers and dates have square corners. Controls have a small radius, except the square session tabs on a phone. The effort steps are square, like the session tabs on a phone. Use flat fills and outlines, with no shadows and no gradients.

## The mountain

The mountain is artwork. It never shows training data. Keep [one drawing](mountain.svg), with a [narrower version](mountain-phone.svg) for phones. Hold it to the bottom right of the header. The sun and moon move behind it with the local time and the date, and they refresh when the app opens. Use the device's time and date only, with no location and no exact sunrise. Respect reduced motion. Keep controls and text off the ridge. A control that has to cross it on a phone keeps a solid Plum background. No AI-generated photography.

## Voice & Content Strategy

Say what happened. Use Rally's terms: **session**, **planned**, **logged**, **tier** and **effort**. Never advise, warn, praise or flag. Keep zero distinct from a missing value.

| Rally says | Rally never says |
|---|---|
| 35 of 40 min | 5 min short |
| 30 min, no log this week | Missed |
| No sessions | Rest day, enjoy it |
| The connection failed. The log could not be confirmed. | Oops, something went wrong |

## Open

These are not decided. Do not build them from the images.

- **Dark theme**, loading and failed weeks.
- **Trademarks.** Nobody has searched for the name or the mark.

## Do's and Don'ts

- Keep the week usable without the artwork, at 200% text size and with a keyboard.
- Aim for 44px targets where space permits. Give every icon-only action a name.
- Check text at 4.5:1 or better, and essential marks at 3:1 or better, against [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/). A screenshot cannot establish conformance.
- Hide decoration from assistive technology. Give each layer a text equivalent.
