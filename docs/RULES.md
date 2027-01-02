# Replanner rules

The rules the engine applies to a proposal, with each rule's kind, evidence grade, and citation. The code in `packages/engine` must carry the same ID, kind, grade, basis, and citation for each rule. When this table and the code disagree, fix one of them in the same pull request.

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
- **A slot holds one session.** D66 says so for a missed supporting or optional session, and the engine reads it for every session (O31). A key session may take the slot of a lower-tier session that the same proposal drops (D76). The engine lets no other session take the slot of a dropped one (O16).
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

## How the engine reads the rules

The rules above leave cases open. This section states how the engine decides each one. Where a rule can be read two ways, the engine takes the stricter reading (D78), except in O23 and in the second case of O16. The questions from O15 on in `docs/DECISIONS.md` ask the owner about these readings.

### The verdict

The engine answers with one verdict and the breaks that led to it. A break names a rule and the planned sessions concerned.

| Verdict | When | Breaks it lists |
|---|---|---|
| Withheld | The note mentions an emergency sign, and the user has not chosen to continue | One break of L5 with no session |
| Rejected | A limit is broken, or a preference is broken and the proposal does not say why | Every break that led to the rejection |
| Accepted | Otherwise | The preferences that the proposal breaks and says why |

A verdict also carries what the note mentions: nothing, health (pain, injury, or illness), or an emergency sign. The app reads it to point to a professional or to medical help.

A withheld proposal is not judged further. Otherwise the engine judges in three groups and stops at the first group with a break that leads to a rejection: L1, L2 and L5, then L3 and L4, then the preferences. A later group reads the week that the earlier groups have found to be sound. Within a group, the engine reports every break that led to the verdict.

### The week before and the week after

- **The week** runs from Monday to Sunday.
- **The note's assumptions apply first.** They give up a planned session, count a session of today as missed because the user skipped it, take away a slot or some of its sports, add a slot, add a session that the note asks for, or ask for an order between strength and endurance on one day. Without a note, or with a blank one, they change nothing, because there is nothing to take them from (D63). A text is blank when it holds nothing but white space and characters that show nothing. Unicode calls them `White_Space` and `Default_Ignorable_Code_Point`, and a byte order mark counts too.
- **A slot ID names one slot.** When an added slot reuses an ID, no slot with that ID is available. Taking a slot away wins over adding it. A slot that is not available keeps its day and its hours, so a session that is placed there still clashes with others. A reused ID then stands for the slot that had it first.
- **A planned session is in one state.** It is *done* when a logged session carries it out. Otherwise it is *given up* when an assumption gives it up. Otherwise it is *missed* when its day is before the day of the request, or when its day is the day of the request and the note says that the user skipped it. Otherwise it is *ahead* (D62, D63). A skipped session is one of today that is not done. For any other session, the assumption changes nothing.
- **A session marked "can't attend"** has left the week, unless a logged session carries it out. The mark counts only on a fixed session (D58, D61).
- **A session that the note adds** joins the week in the slot that the assumption gives, with the optional tier. It is not a planned session, and no state applies to it. The assumption also carries the slot that only this session brings, when no free slot of that day fits it (D59).
- **An available slot** is in the adjusted template, on a day of the week, and not before the day of the request. A slot today is still available (D62). The slot of a session that the user skipped today is not, because it has passed (D66).
- **Two slots clash** when they are the same slot, or are on the same day and their times overlap. One slot that starts when another ends does not clash with it.
- **A session holds its slot** when it is ahead, not marked "can't attend", and not edited by the proposal. A session that the note adds holds its slot. A done session holds its slot when it was logged on the day of that slot.
- **A free slot** is available and clashes with no slot that a session holds before the edits, when no session is edited yet (D66).
- **The week after** holds each session that is ahead, not marked "can't attend", and not edited, in its own slot. It also holds each session that a move, a substitute, or the note places, in the new slot.

### The limits

- **L1** is broken by an edit that names no planned session of the week, a session that is done, or a session that another edit also names. It is broken by a move or a substitute of a session that the note gave up. Dropping a given-up session changes nothing and is allowed. L1 is also broken by a session that the note adds, when its ID is already the ID of a planned session, of this week or an earlier one, or of another session that the note adds. It is broken for such a session when the proposal says that the length or the type comes from the logged sessions, and no logged session of the same sport has it. It is broken for such a session when the week already has a session of the same sport on the day of its slot (D59, O38). That is a planned session of that day that can still take place, as L4 says below, whatever the proposal does with it. It is also a session logged on that day that carries out a planned one, of this week or an earlier one, and another session that the note adds to that day. A logged session that carries out no planned session does not count. D59 also says that the note adds nothing where it places a planned session. The engine sees only the move, and cannot tell that the note asked for it, so L1 does not check that (O35). Each session ID is one break.
- **L2** is broken by a move of a fixed session, by a substitute for a session that is not both fixed and marked "can't attend", and by a substitute into a slot that is not free. The mark no longer counts once the session is done. For a key session, the slot counts as free when every session that holds a clashing slot is a lower-tier one that the proposal drops (D76). A drop that L1 refuses, such as that of a done session or of one that the note adds, counts here too, so that one mistake is one break. A slot that clashes with the session's own is not free for its alternative, because the user can't attend then (O37). It is free for any other session. Dropping a fixed session is not a move. A substitute that names no planned session breaks L2 as well as L1. Each session ID is one break.
- **L3** judges every session in the week after, whether or not an edit placed it, and a session that the note adds too. It is broken for a session when its slot is not available, does not list its sport, or is shorter than its minutes. It is broken for a session when another session holds or is placed in a clashing slot. It is also broken for a session that an edit or the note places in a slot clashing with one that a session held until the proposal dropped it, unless the placed session is key and the dropped one is not (D76, O16). A moved session, or one that the note adds, may take a slot that another session leaves by a move or a substitute. Each session is one break.
- **L4** is broken for a key session that the proposal drops while it can still take place, when the week after holds an optional session of the same sport. A session can still take place when it is ahead, it is not marked "can't attend", and some available slot lists its sport and is long enough for it, whether or not a session holds that slot (D62, O29). For a fixed session, only its own slot counts. A session that the note adds is optional. An optional session that is already done was not kept by the proposal. Each such key session is one break.
- **L5** takes what the note mentions from two signals, the word lists below and the model's own reading, and the more serious of the two counts. An emergency sign outranks health, and health outranks nothing. The model's reading counts even when there is no note. L5 then judges only a proposal that says it is the lighter week, whatever the note mentions. It is broken by a session that the note adds, by a substitute, and by a move of a planned session to a day that is not later than the day the plan gave it. So the lighter week has neither the added session nor the slot that only this session brings (D64). A move to a slot that no one knows has no day, and L3 judges it. Each session ID is one break.

Sports are the same when they are the same sport of rally's list, or have the same name when they are outside it, ignoring letter case and accents. An accent is a combining mark from U+0300 to U+036F, as in é. The marks of other scripts, such as the vowel signs of Hindi, are part of the word. Session types compare the same way (D65).

### The preferences

A preference judges pairs or sessions in the week after. A pair is one break of a preference, however many ways it breaks it. A pair needs at least one session in the week after, because the proposal cannot change two sessions that are done. A break names only the sessions in the week after. It is explained when the proposal gives a reason for that rule that names one of those sessions, and the reason is not blank.

- **P1** pairs a gym session and a trail-running session on the same day. It is broken when fewer than 180 or more than 360 minutes lie between the end of the earlier session and the start of the later one. It is broken when the session in the lower tier starts first. When the note asks for an order on that day, the order counts and the tiers do not, and two orders that contradict each other cannot both be met. A session in the week after starts with its slot and lasts its planned minutes. A logged session counts on the day it was logged. It starts with the slot of the planned session it carries out, when that slot is on that day, and lasts its logged minutes. Any other logged session has no known start, and its pair is broken.
- **P2** pairs two sessions on consecutive days. It is broken when both rate high on the same body area. A session in the week after rates what it is expected to rate. A logged session rates what it was rated, and what it is expected to rate for an area with no rating. The expected rating of an area is the average over the logged sessions of the same sport and session type that have a rating for it, when there are at least three. Otherwise it is the average over the logged sessions of the same sport and tier that have a rating for it, when there are at least three. Otherwise there is none, and the area is not high. High is an average of 7 or more, with no rounding (D65, D66). A logged session has the tier of the planned session it carries out.
- **P3** judges each missed supporting or optional session that a move places. It is broken when no free slot fits the session. A slot fits when it lists the session's sport and is at least as long as its minutes.

### Words for L5

The engine matches whole words and phrases after removing letter case, accents, and every other mark. The lists are a convention. The model's reading covers wording that they lack (D64).

- **English:** ache, aches, aching, achy, backache, blister, blisters, bronchitis, bruise, bruised, a cold, concussion, cough, coughing, covid, cramp, cramping, cramps, diarrhea, diarrhoea, dislocated, dizziness, dizzy, fever, feverish, flu, food poisoning, fracture, fractured, headache, headaches, hurt, hurting, hurts, ill, illness, infected, infection, inflamed, inflammation, injured, injuries, injury, limp, limping, migraine, migraines, nausea, nauseous, numb, numbness, pain, painful, pains, shin splints, sick, sickness, sore, soreness, sprain, sprained, strain, strained, swelling, swollen, tear, tendinitis, tendinopathy, tendonitis, tingling, torn, unwell, virus, vomiting
- **French:** ampoule, ampoules, angine, blesse, blessee, blessees, blesses, blessure, blessures, bronchite, claquage, commotion, contracture, contractures, courbature, courbatures, crampe, crampes, dechirure, diarrhee, douleur, douleurs, douloureuse, douloureuses, douloureux, elongation, enflamme, enrhume, enrhumee, entorse, fievre, foulure, gastro, gonfle, gonflee, grippe, grippee, hernie, lumbago, luxation, mal, malade, malades, maladie, maux, nausee, nausees, periostite, rhume, sciatique, souffrant, souffrante, souffre, tendinite, tendinites, tousse, toux, vertige, vertiges, vomi, vomis, vomissements
- **Emergency, English:** cannot breathe, can t breathe, cant breathe, chest hurts, chest pain, chest pains, chest tightness, difficulty breathing, faint, fainted, fainting, heart attack, lost consciousness, pain in my chest, passed out, shortness of breath, tight chest, trouble breathing, unconscious
- **Emergency, French:** crise cardiaque, difficulte a respirer, difficultes a respirer, douleur a la poitrine, douleur thoracique, douleurs a la poitrine, douleurs thoraciques, evanoui, evanouie, evanouissement, infarctus, mal a la poitrine, mal a respirer, malaise, perdu connaissance, perte de connaissance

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
