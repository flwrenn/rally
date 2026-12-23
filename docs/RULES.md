# Replanner rules

The rules the engine applies to a proposal, with each rule's kind, evidence grade, and citation. The code in `packages/engine` must carry the same ID, kind, grade, and citation for each rule. When this table and the code disagree, fix one of them in the same pull request.

**No coach has reviewed these rules.** The review is planned in two parts with no date (D27 in `docs/DECISIONS.md`).

## Kinds

| Kind | What the engine does |
|---|---|
| Limit | Rejects any proposal that breaks it. No exception. |
| Preference | Lets a proposal break it only when the proposal says why. |

## Evidence grades

The design thread named three grades and did not define them. These definitions were written at setup, and the owner confirmed them on 2026-12-21 (D68 in `docs/DECISIONS.md`).

| Grade | Meaning |
|---|---|
| Trial evidence | Published empirical studies support the claim for some population. The entry names the population. |
| Expert guideline | A position statement or consensus of a professional body states the claim. No trial tests it as rally uses it. |
| Convention | Coaching practice, a design choice, or a product boundary. No published support. |

A grade says where a rule comes from. It does not say the rule is right for you.

The citations point into `docs/EVIDENCE.md`. The letter after a reference number is how far the research agent verified that source: A means abstract read, P means open-access excerpt read, M means the citation was checked and the content came from recall, U means not verified. No complete paper was read.

## Limits

| ID | Rule | Grade | Basis, as recorded in the design thread | Citation |
|---|---|---|---|---|
| L1 | The replanner never adds a session on its own. Every session in the week after is one of the week's planned sessions, the alternative that L2 allows, or a session that the note asks to add. The replanner may drop, move, or substitute. | Convention | Design choice | None |
| L2 | A fixed session does not move. When the user marks it "can't attend", it leaves the week, and the replanner may propose one alternative: the same session done alone, in a free slot. The proposal labels it as the alternative. | Convention | Design choice | None |
| L3 | A session goes only in an available slot that lists its sport and is long enough for it. | Convention | Design choice | None |
| L4 | No optional session is left to do, in its own slot or in a new one, while a key session of the same sport that can still take place is dropped. | Convention | Coaching convention | None |
| L5 | When the note mentions pain, injury, illness, or an emergency sign, the replanner offers a lighter week beside an ordinary replan, and the app points to a professional. The lighter week starts from the planned week as the note's assumptions describe it, without a session that the note asks to add or the availability that only this session brings. It only drops sessions or moves them to a later day, and it holds no alternative from L2. For an emergency sign, the app points to medical help first, and shows both proposals only if the user continues. | Convention | Product boundary | None |

Notes on the limits:

- **L1 has this form because no threshold has support.** Load-spike ratios and the 10% rule failed their trials [29 A, 31 A, 32 A]. The design chose a rule that needs no threshold. That reasoning explains the form of the rule. It is not evidence that the rule is safe or sufficient.
- **L1 covers what the replanner does, not what the user did.** No edit makes a session longer (D57, D58). A session that the user logged beyond the plan does not make the replanner drop another, unless the note asks for it (D59).
- **The note adds a session only when it asks for one.** It says that the user will do a sport on a day. It adds nothing when the week already has a session of that sport on that day that is done or can still take place, or when the note places a planned session there. For this check, a done session counts on the day it was logged, and an unplanned one does not count. A note such as "no gym on Thursday" changes the availability instead (D63). The added session joins the week as an assumption, with the optional tier. A length or a type that the note leaves out comes from the user's logged sessions of that sport (D59). What a time in the note does is open, even when the week already has a session of that sport that day (O36).
- **The alternative in L2 is the only substitute.** It has the sport, session type, tier, and minutes of the fixed session (D58). A fixed session carries a type and a tier, even when its content is unknown until the day. The "can't attend" mark no longer counts once a logged session carries the session out (D58, D62).
- **L3 reads the weekly template.** A slot has a day, a start time, an end time, and the sports the user can do then (D60). The note can remove or add availability, and the engine checks each edit against the adjusted slots (D63).
- **L4 leaves alone a key session that is already lost.** A key session that is missed, marked "can't attend", given up in the note, or left with no slot that fits it does not cost the user an optional session of the same sport. For a fixed session, only its own slot counts (D62).
- **L5 has two detectors, and either one is enough.** The engine holds two word lists in English and French, one for pain, injury, and illness and one for emergency signs. The model reports which of these the note mentions. When either finds an emergency sign, medical help comes first (D64).
- **L5 is also where provider policy sits.** Model providers restrict medical guidance without a qualified person (`docs/PRIVACY-AND-HOSTING.md`). So the replanner never says what a pain is or how serious it is, and the user picks the week (D64).

## Preferences

| ID | Rule | Grade | Basis, as recorded in the design thread | Citation |
|---|---|---|---|---|
| P1 | Strength and endurance sessions on the same day sit 3 to 6 hours apart. The session in the higher tier goes first. | Trial evidence, lower body only. Endurance first is a convention. | Trial evidence, lower body only | Spacing [42 A], [43 A], [47 A]. Order [45 A], [46 A]. |
| P2 | No two sessions expected to rate high on the same body area fall on consecutive days. | Convention | Coaching convention, from the user's own history | None for the rule. The ratings follow [23 A], [24 A]. |
| P3 | A missed supporting or optional session is dropped, not moved, when the week is full. | Convention | Coaching convention | None for the rule. Related: [50 A]. |

Notes on the preferences:

- **P1 rests on abstracts of meta-analyses that are overwhelmingly lower-body.** The effect on maximal strength was small and non-significant. The loss was in explosive strength, and it was worse in the same session than with at least 3 hours between [42 A]. One meta-analysis found lower-body interference in males only [44 A]. One trial of 58 people found under 6 hours suboptimal and 24 hours best [47 A]. The review found no study that combines climbing with running or lifting, so P1 says nothing about climbing.
- **P1 reads the sport and the tier.** A gym session is strength, and a trail-running session is endurance. The one in the higher tier goes first. With equal tiers, P1 asks for the hours and for no order. An order that the note asks for comes first (D63). The two reviews compare both orders within one session. They favour strength first for lower-body strength and find no difference in aerobic capacity. Neither shows which order helps running, so endurance first is a convention. A session counts as starting when its slot starts, and the hours run from the end of the earlier session to the start of the later slot. A done session counts on the day it was logged, with its logged minutes, and in its planned slot only when that slot is on the same day (D66, D67).
- **P2 has no published support.** The review found generic rules such as "48 hours between hard sessions" unsupported. The "expected" rating comes from the expected profile, which is learned from the user's history. The ratings follow differential RPE, which is published for team sports only.
- **P2 calls an expected rating of 7 or more "high".** A profile needs three logged sessions with the rating. With fewer, the replanner falls back to the user's sessions of the same sport and tier, or makes no estimate for that body area. It says so in both cases (D65, D66).
- **P3 has no published support.** Nothing is published on a single missed session. A narrative review of maintenance doses suggests one missed session costs little [50 A]. That reading is the design agent's inference.
- **P3 calls the week "full" when no free slot fits the missed session.** The slot must list the session's sport and be long enough. The replanner does not drop another session to make room (D66).

## Not specified yet

Milestone 3 has to settle six questions before the engine can implement the rules. They are O13, O31, O32, O33, O35, and O36 in `docs/DECISIONS.md`.

- Whether a move or an alternative for a key session may take a slot that a session of a lower tier holds.
- Whether a slot holds one session only.
- What a note does when it says that the user can't attend a fixed session that has no mark, or will train alone instead of one that has the mark.
- Whether a planned session can have no slot.
- Whether a note that places a planned session on another day moves it.
- What a time in the note does.

D64 to D66 settled the earlier list on 2026-12-21: what "high" and "full" mean, how many logged sessions make an expected profile usable, and how the engine recognises a note for L5.

## Other claims the product relies on

These are not replanner rules. They are graded here so that the README and the interface can say what each rests on.

| Claim | Grade | Citation | Caveat |
|---|---|---|---|
| Load is effort (0 to 10) × minutes | Trial evidence for endurance and team sport, weaker for strength, none for climbing | [2 A, P], caveat [6 A] | The review rated it moderate. |
| Load adds up across sports | Convention | None | Rally's own choice. |
| Ratings for breathing, legs, and upper body | Trial evidence in team sports only, with no outcome validation | [23 A], [24 A] | The papers use a 0 to 100 scale. Rally uses 0 to 10. |
| Expected profiles learned from the user's history | Convention | None | |
| Three tiers: key, supporting, optional | Convention | None | Coaches rank races A, B, and C, from Friel's books. |
| No risk or readiness score | Trial evidence against the popular ratios | [29 A], [31 A], [32 A] | Reviews recommend showing load and its change descriptively [38 A]. |
| Carbohydrate bands in g/kg/day by training time | Expert guideline | [59 M], [60 M] | Band values come from recall. Read both sources before milestone 7 uses them. |
| Protein range in g/kg/day | Expert guideline | [60 M], [62 M], and [61 A] | |
| Calories are shown and never flagged | Trial evidence that the inputs are too noisy | [56 A], [57 A], [58 A] | |
| Session type names such as limit and volume bouldering | Convention | None | The review found no consensus taxonomy. |

## Storage units

These are units, not claims, so they carry no grade. The review listed each as "formal or published".

| Unit | Citation | Note |
|---|---|---|
| Climbing grades on the IRCRA scale | [16 P] | A reporting standard from a position statement. Not a load measure. |
| Lifting as sets × reps × weight, with reps in reserve | [10 M], [64 M], [65 M] | Volume load is not comparable across exercises. |
| Endurance intensity in the three-zone model | [66 M] | Anchored to the two lactate or ventilatory thresholds. |
| Effort on the 0 to 10 scale | [1 M], [2 A, P] | The CR-10 scale of session RPE. |
