---
version: alpha
name: Rally
description: Fault Line, the visual direction for Rally's training week.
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
typography:
  display:
    fontFamily: Archivo Black
    fontWeight: 400
    fontSize: 3.35rem
    lineHeight: 1.04
    letterSpacing: -0.05em
  session:
    fontFamily: Archivo Black
    fontWeight: 400
    fontSize: 2rem
    lineHeight: 1.06
    letterSpacing: -0.04em
  body:
    fontFamily: Helvetica Neue
    fontWeight: 400
    fontSize: 1rem
    lineHeight: 1.35
  label:
    fontFamily: Helvetica Neue
    fontWeight: 600
    fontSize: 0.875rem
    lineHeight: 1.35
spacing:
  gap: 0.5rem
  inset: 1rem
  panel: 1.35rem
rounded:
  tile: 0px
  control: 0.28rem
  panel: 0.35rem
components:
  week:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
  week-caption:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.muted}"
    typography: "{typography.label}"
  divider:
    backgroundColor: "{colors.rule}"
    height: 1px
  logged-fill:
    backgroundColor: "{colors.berry}"
  planned-stripe:
    backgroundColor: "{colors.planned-edge}"
    width: 3px
  header:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.canvas}"
    typography: "{typography.display}"
  primary-action:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
  primary-action-hover:
    backgroundColor: "{colors.action-hover}"
    textColor: "{colors.ink}"
  session-planned:
    backgroundColor: "{colors.planned}"
    rounded: "{rounded.tile}"
    textColor: "{colors.ink}"
  session-logged:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.ink}"
  session-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.canvas}"
  session-panel:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.canvas}"
    rounded: "{rounded.panel}"
    padding: "{spacing.panel}"
    typography: "{typography.session}"
  session-panel-label:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-dark-muted}"
---

# Rally design system

## Overview

**Fault Line** is the visual direction for Rally. It should feel like an independent athletics club. The mountain print, race bibs and heavy lettering carry the identity. The calendar makes a busy training week easy to compare.

**Design status, 22 December 2026.** The desktop concept is the reference. The phone study shows how the same hierarchy can fit a narrow screen. Exact sizes and interactions are prototype choices. The current app still uses its existing styles. Product behavior comes from Rally's project docs and application code.

![A week with seven columns of sessions, a mountain header and the selected hill repeats on the right](desktop.png)

| Reference | What to look for |
|---|---|
| [Desktop, 1440 × 900](desktop.png) | All seven days, six Saturday sessions, selected session and week totals |
| [Phone study, 390 × 844](phone.png) | All seven dates and one day's sessions above the details |
| [Rally wordmark](rally.svg) | A single-color mark with the ridge and lettering in fixed proportions |

Both screenshots use the same fictional week. Their skies are illustrative, and the phone's crescent does not match its date. The phone study also omits the week arrows and gives sessions without a log the logged color. Follow the desktop for both. The [agent workflow](AGENT-WORKFLOW.md) covers implementation and review.

## Colors

The values above describe the light theme. The warm background is deliberate. Keep it visible between sessions and on empty days.

| Token | Use | Foreground |
|---|---|---|
| `canvas` · Bone | Page, forms, space between days | `ink` for text, `muted` for secondary text |
| `ink` · Plum | Header, selection, session details | `canvas` for text, `primary` for display, `on-dark-muted` for labels |
| `primary` · Ridge pink | Primary actions, logged tiles, mountain lines | `ink` for text and icons |
| `berry` · Deep rose | Emphasis, focus on Bone, filled marks for logged sessions | `canvas` when a label sits on it |
| `planned` | Planned sessions awaiting a log | `ink`, with a `planned-edge` stripe |
| `rule` | Decorative dividers | Never the only cue for a control or state |
| `action-hover` | Hovered primary action | `ink` |

Plum on Bone gives 14.19:1 contrast. Plum on Ridge pink gives 9.85:1. Ridge pink on Bone gives only 1.44:1. Use a dark outline, check mark or text where the distinction matters. Never use pale text on a pink action.

**Two details to correct in implementation.** The thin `rule` around the week arrows in the desktop concept has only 1.98:1 contrast on Bone. Where a boundary is needed, use `planned-edge` or Plum. Use Deep rose for focus on light backgrounds and Ridge pink on Plum. Deep rose on Plum reaches only 2.10:1.

## Typography

- **Archivo Black** carries the daily count, week heading, date numerals and selected session type. The face has a single heavy weight, loaded as 400. The wordmark is separate artwork.
- **Helvetica Neue**, then Helvetica, Arial and sans-serif, carries session tiles, controls, minutes and ratings. Use tabular numerals for comparisons.
- At desktop size the count reaches 3.35rem. The week heading is about 2.15rem and the selected session type about 2rem. On the phone, the count is about 1.7rem.
- Keep source labels in sentence case. Uppercase is a display treatment for the selected session. Allow long session types to wrap.

## Layout

The week runs from Monday to Sunday. The day owns the date and contains any number of sessions. Selecting a session changes the details without moving the week.

**Desktop.** A full-width plum header sits above the week toolbar. The calendar uses seven equal columns. A separate panel holds session details, the primary action and weekly totals. The reference uses about 51px outer margins, a 32px gap and a 331px panel at 1440px. All 16 example sessions fit in the 1440 × 900 reference. Six sessions are a test case, never a limit.

**Phone.** Keep all seven dates in view at the reference size. Show the selected day's sessions horizontally and its details below. Give overflow an explicit count and buttons. A swipe can supplement the buttons. At large text sizes, wrap or reflow before shrinking labels.

## Shapes

Use square session tiles with a 3px leading stripe. Day controls have a thin plum outline and a slight forward lean, about 5 degrees. Keep the text upright. Controls and the detail panel have small corner radii. Use flat fills and rules to separate regions.

## Motion

The sun or moon moves behind an angular ridge. Keep the ridge in a foreground SVG layer and the sky behind it. Derive the position from local time and the moon phase from the date. Refresh on opening or returning to the app. A continuous animation loop is unnecessary. The left side remains clear for the wordmark, date and session count. Keep the artwork independent of the training data.

**Recommended default.** Keep one mountain design. Use the same composition every time the app opens. A new illustration needs a reason, such as a user-selected club identity. An alternative should fit the same text area and sky path at both sizes. Switching by sport is ambiguous on a mixed day. Random or scheduled rotation remains open. No AI-generated photography.

**Prototype only.** The original HTML prototype, which is not in this repository, uses local time, daylight from 06:00 to 18:00 and an approximate moon phase. The clock opens preview controls. Exact sunrise, location access and a phase picker are outside the agreed design. A static ridge works without time data. Respect reduced motion and provide a still state.

## Voice & Content Strategy

Use Rally's terms, including **session**, **planned**, **logged**, **tier** and **effort**. State what happened. Use **No sessions** for an empty day. Keep **No log this week** when the result only covers that week. Avoid advice, risk labels, calorie flags and readiness colors. Keep zero distinct from a missing value.

## Components

The app has no session selection, details panel or week totals yet. Build one only when the issue asks for it.

| Element | Intended treatment |
|---|---|
| Header | Summarize today even when another date is selected. What it shows while another week is open is undecided, because the app loads only the visible week. Keep text readable without artwork. Use the wordmark in Ridge pink on Plum or Plum on Bone. |
| Week controls | Show the date range, previous and next week and **This week**. The concept labels **This week** as **Today**. Keep the app's label. Its **Add session** button stands in for the app's New session form. Retain the year at a year boundary. |
| Date bib | Distinguish today from the selected date. Include a text or underline cue for today. Expose both states to assistive technology. Small bars represent planned minutes by session. A count can replace crowded bars. |
| Session tile | Show the session type, sport and minutes. A logged session shows a check and actual minutes. Keep effort on the tile until a details panel exists. Selection uses Plum and an explicit selected state. Selection preserves the log status. |
| Details | Show date, position within the day, sport and session type. Show planned minutes and tier only when the plan is in the week, and logged minutes and effort only for a session with a log. The concept's **Unrated** effort and bare **No log** are not product copy. Change sessions with named previous and next controls. |
| Logging | Follow D45 in [DECISIONS.md](../DECISIONS.md). Minutes start at the planned duration, effort starts blank and is required, and one collapsed panel holds the optional body-area ratings. Keep entries on save failure. |
| Week totals | Pair counts and durations with labels. The segmented bar supplements the numbers. Never imply that unplanned logs complete a planned session. |

A selected tile may also be logged. An unplanned log and a log whose plan lies outside the visible week are separate states. The two Easy runs on Friday keep distinct identities. Match a log to its plan by ID.

The concept images omit daily nutrition and some editing and failure states. Preserve existing behavior when applying this visual system. Their placement still needs design work.

## Do's and Don'ts

- Keep the week usable with the illustration hidden, at 200% text size and with a keyboard. Preserve focus when the selection changes.
- Use visible focus rings with contrast against the adjacent surface. Aim for 44px targets where space permits. Pair every icon-only action with an accessible name.
- Check normal text at 4.5:1 or better and essential control and state indicators at 3:1 or better. Review against [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/). A screenshot cannot establish conformance.
- Keep decorative marks out of the accessibility tree. Provide text equivalents for meaningful quantities.
- Leave dark theme, additional illustrations and exact responsive breakpoints open. A plum header alone does not define a dark theme.
