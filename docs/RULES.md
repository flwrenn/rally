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
| L2 | A fixed session does not move, and it is dropped only when it can't stay. When the user can't attend it, it leaves the week, and the replanner may propose one alternative: the same session done alone, at another time. The proposal labels it as the alternative. | Convention | Design choice | None |
| L3 | A session goes only in hours that are still ahead, that are not blocked for its sport, and that no other session needs. A session that the user planned in blocked hours may stay there. | Convention | Design choice | None |
| L4 | No optional session is left to do while a key session of the same sport that can still take place is dropped. | Convention | Coaching convention | None |
| L5 | When the note mentions pain, injury, illness, or an emergency sign, the replanner offers a lighter week beside the other proposals, and the app points to a professional. The lighter week starts from the planned week as the note's assumptions describe it, without a session that the note asks to add. It only drops sessions or moves them to a later day, and it holds no alternative from L2. For an emergency sign, the app points to medical help first, and shows the proposals only if the user continues. | Convention | Product boundary | None |

Notes on the limits:

- **L1 has this form because no threshold has support.** Load-spike ratios and the 10% rule failed their trials [29 A, 31 A, 32 A]. The design chose a rule that needs no threshold. That reasoning explains the form of the rule. It is not evidence that the rule is safe or sufficient.
- **L1 covers what the replanner does, not what the user did.** No edit makes a session longer (D57, D58). A session that the user logged beyond the plan does not make the replanner drop another, unless the note asks for it (D59).
- **The note adds a session only when it asks for one.** It says that the user will do a sport on a day. When the week already has a session of that sport on that day that is done or can still take place, the note means that one, unless it asks for an extra session (D87). A done session counts on the day it was logged, and an unplanned one does not count. A note such as "no gym on Thursday" blocks time instead (D63, D83). The added session joins the week as an assumption, with the optional tier. A type that the note leaves out comes from the user's logged sessions of that sport, and a length is their average plus 10%, rounded up to 5 minutes (D59, D87).
- **What the note asks for holds in every proposal.** No edit touches a session that the note adds or puts on a day (D87).
- **The alternative in L2 is the only substitute.** It has the sport, session type, tier, and minutes of the fixed session (D58). The user marks the session "can't attend", or the note says so (D88). The mark no longer counts once a logged session carries the session out (D58, D62).
- **L3 reads the blocked times.** Every hour is open unless the user blocks it, for every sport or for some (D83). Nights are blocked at first (D84). The note can block or open hours, and the engine judges the week that results (D63). Planning a session in blocked hours opens them for that session (D92). The hours of today that have passed are closed (D93). A session that runs past midnight holds the first hours of the next day too (D101).
- **Sessions share a day as long as their hours fit.** There is no maximum number (D83). A session without a start time only needs enough open time on its day.
- **L4 leaves alone a key session that is already lost.** A key session that is missed, marked "can't attend", given up in the note, or without room on any day still ahead does not cost the user an optional session of the same sport. Room that another key session of the proposal needs does not count as room (D100). For a fixed session, only its own day and time count (D62, D83).
- **L5 has two detectors, and either one is enough.** The engine holds two word lists in English and French, one for pain, injury, and illness and one for emergency signs. The model reports which of these the note mentions. When either finds an emergency sign, medical help comes first (D64).
- **L5 is also where provider policy sits.** Model providers restrict medical guidance without a qualified person (`docs/PRIVACY-AND-HOSTING.md`). So the replanner never says what a pain is or how serious it is, and the user picks the week (D64).

## Preferences

| ID | Rule | Grade | Basis, as recorded in the design thread | Citation |
|---|---|---|---|---|
| P1 | Strength and endurance sessions on the same day sit at least 3 hours apart. The session in the higher tier goes first. | Trial evidence, lower body only. Endurance first is a convention. | Trial evidence, lower body only | Spacing [42 A], [43 A], [47 A]. Order [45 A], [46 A]. |
| P2 | No two sessions expected to rate high on the same body area fall on consecutive days. | Convention | Coaching convention, from the user's own history | None for the rule. The ratings follow [23 A], [24 A]. |
| P3 | A missed supporting or optional session is dropped, not moved, when the week is full. | Convention | Coaching convention | None for the rule. Related: [50 A]. |

Notes on the preferences:

- **P1 rests on abstracts of meta-analyses that are overwhelmingly lower-body.** The effect on maximal strength was small and non-significant. The loss was in explosive strength, and it was worse in the same session than with at least 3 hours between [42 A]. One meta-analysis found lower-body interference in males only [44 A]. One trial of 58 people found under 6 hours suboptimal and 24 hours best [47 A]. The review found no study that combines climbing with running or lifting, so P1 says nothing about climbing.
- **P1 reads the sport, the tier, and the start time.** A gym session is strength, and a trail-running session is endurance. The one in the higher tier goes first. With equal tiers, P1 asks for the hours and for no order. An order that the note asks for comes first (D63). The two reviews compare both orders within one session. They favour strength first for lower-body strength and find no difference in aerobic capacity. Neither shows which order helps running, so endurance first is a convention. The hours run from the end of the earlier session to the start of the later one. When either has no start time, the hours are unknown, and P1 does not judge the pair (D67, D89).
- **P1 has no maximum.** The rule asked for 3 to 6 hours until 2026-12-25. One trial found under 6 hours suboptimal and 24 hours best [47 A], so a proposal aims for 6 hours or more when it can choose. Nothing checks that (D89).
- **P2 has no published support.** The review found generic rules such as "48 hours between hard sessions" unsupported. The "expected" rating comes from the expected profile, which is learned from the user's history. The ratings follow differential RPE, which is published for team sports only.
- **P2 calls an expected rating of 7 or more "high".** A profile needs three logged sessions with the rating. With fewer, the replanner falls back to the user's sessions of the same sport and tier, or makes no estimate for that body area. It says so in both cases (D65, D66).
- **P2 looks past both ends of the week.** It reads what the user logged last week and what is planned for next week (D89).
- **P3 has no published support.** Nothing is published on a single missed session. A narrative review of maintenance doses suggests one missed session costs little [50 A]. That reading is the design agent's inference.
- **P3 calls the week "full" when no day has room for the missed session.** The replanner does not drop another session to make room (D66, D83).

## How the engine reads the rules

The rules above leave cases open. This section states how the engine decides each one. Where a rule can be read two ways, the engine takes the stricter reading of a limit and the more flexible reading of a preference (D78).

### The verdict

The engine answers a proposal with one verdict and the breaks that led to it. A break names a rule and the sessions concerned.

| Verdict | When | Breaks it lists |
|---|---|---|
| Withheld | The note mentions an emergency sign, and the user has not chosen to continue | One break of L5 with no session |
| Rejected | A limit is broken, or a preference is broken and the proposal does not say why | Every break that led to the rejection |
| Accepted | Otherwise | The preferences that the proposal breaks and says why |

A verdict also carries what the note mentions: nothing, health (pain, injury, or illness), or an emergency sign. The app reads it to point to a professional or to medical help.

A withheld proposal is not judged further. Otherwise the engine judges in three groups and stops at the first group with a break that leads to a rejection: L1, L2 and L5, then L3 and L4, then the preferences. A later group reads the week that the earlier groups have found to be sound. Within a group, the engine reports every break that led to the verdict.

### All proposals of one replan

The engine also judges the proposals of one replan together (D85). It gives each its own verdict. All of them answer the same note, so the most serious thing that the model reads in the note for one of them counts for all. An emergency sign that it reads for one withholds every proposal. It says which ones repeat an earlier one, because they lead to the same week after. That means the same sessions, by ID, sport, type, tier, and length, each as many times, on the same day, and with the same start time or none. Refused proposals count too. It says that the lighter week is missing when a verdict mentions health or an emergency sign, no proposal is withheld, and no accepted proposal is a lighter week.

It also says which accepted proposals have a name that is not true (D94):

- **Keep everything** is not true when a planned session is missing from the week after and still fits there. That is a session that is not fixed and is ahead or missed. It still fits when some day from the day of the request to Sunday has room for it beside the sessions of the week after, as for a session that an edit places without a start time.
- **Easier days** is not true when some day has a session of the week after and more than two sessions in all. The sessions logged on that day count too.
- **Smallest change** is not true when another accepted proposal changes fewer sessions. A proposal changes a session when only one of the week before the edits and the week after has it, or when they have it on another day or with another start time.
- **The lighter week** needs no such check, because L5 judges it.

### Hours

- **The week** runs from Monday to Sunday. A day runs from 00:00 to 24:00.
- **The time of the request** comes with the day of the request. The hours of that day before it have passed.
- **A session takes the minutes from its start time on.** Without a start time, its hours are unknown. Two sessions, or a session and a blocked time, overlap when they share a minute. One that starts when the other ends does not overlap it. A time that ends when it starts, or before, has no minute and blocks or opens nothing.
- **Every hour is open unless it is blocked.** The blocked times of the request come first. Then the note blocks and opens times, in the order of its assumptions, and the later one wins where two of them overlap. A blocked time or an opened one that names sports counts only for those.
- **A done session holds its hours** when it carries out a planned session with a start time and was logged on the day of that planned session. It holds its logged minutes from that start time on. Any other done session holds none (D93).
- **Hours after 24:00 are hours of the next day.** A session with a start time that runs past midnight holds them there, and so does a done one (D101). Without a start time, nobody knows when a session ends, and it holds nothing on the next day.

### The note's assumptions

Without a note, or with a blank one, the assumptions change nothing, because there is nothing to take them from (D63). A text is blank when it holds nothing but white space and characters that show nothing. Unicode calls them `White_Space` and `Default_Ignorable_Code_Point`, and a byte order mark counts too. They can say these things about a planned session:

- The user *gives it up*.
- The user *skipped* it. This counts only for a session of today.
- The user *can't attend* it. This counts only for a fixed session.
- The user *puts it* on a day, with or without a start time (D87).

None of them counts for a session that is done. When several count for one session, the last one does, and the others change nothing (D86).

They can also block or open time, ask for an order between strength and endurance on one day, or *add* a session. An added session has a day, maybe a start time, and the optional tier. It is not a planned session.

### Each planned session before the edits

A planned session of the week is in one state:

- *Done* when a logged session carries it out, whatever its day.
- *Given up*, *missed*, or *away* when the last assumption about it says that the user gives it up, skipped it, or can't attend it.
- *Ahead* on the day that the note puts it, when that is the last assumption. It then has the start time that the note gives, or none. This also holds for a session that was missed or that the user marked "can't attend".
- With no assumption about it, *away* when it is fixed and marked "can't attend", whatever its day. Otherwise *missed* when its day is before the day of the request. Otherwise *ahead* on its own day and at its own time (D62).

The mark counts only on a fixed session (D61). **The note's sessions** are the added ones and the ones that the note puts on a day. A session *may be over* when it is ahead on the day of the request, the note does not put it there, and one of these holds:

- Its start time is before the time of the request (D93).
- It has no start time, and it no longer fits the day by itself because hours have passed (D99). It fitted the day without the note and before any hour of it had passed. With the hours that have passed, it fits neither without the blocked and opened times of the note nor with them. The hours that a done session holds are closed each time, and no other session counts. So a session of today still has to move when only the note leaves it no room, as in "no time today".

The user may have done it and not logged it yet.

**A session stays** when no proposal may move it. The note's sessions stay, and so does each session that may be over, and each fixed one that is ahead. A fixed one may still be dropped when it has no room, as L2 says below.

**The week before the edits** holds every session that is ahead and every added session. **The week after** holds the same sessions, without the planned ones that an edit names. It also holds each session that a move or a substitute names, on the day and at the time of the edit. A session keeps no start time that the edit does not give.

### Room on a day

A session *fits* on a day beside a set of other sessions there. The engine decides that for all of them at once. Some hours are *closed* to a session, and who gave the session its place decides which ones (D92, D93):

| Who gave the place | Closed hours | May it run past 24:00? |
|---|---|---|
| An edit | The blocked times for its sport, and the hours of today that have passed | No |
| The note | The hours of today that have passed. The blocked times for its sport too, unless it has a start time or the day has no other room. | Yes |
| The user's plan | The hours of today that have passed. The blocked times for its sport too. When the user planned it in blocked time, only the times that the note blocks. | Yes |

*The day has no other room* when some of the note's sessions there have no start time and do not fit with the blocked times closed to them. That looks only at the sessions of the set that stay, because a proposal can move the others away. The blocked times are then open to all of the note's sessions on that day (D87).

The hours that a done session holds are closed to every session. Then:

- **A session with a start time** fits when its hours overlap no closed hours of the day it starts on, and no other session of the set with a start time, on the same day or another (D101).
- **A session without a start time** fits when some start time before 24:00 would meet the same conditions. When several of them each fit by themselves, they also have to fit together: one after another in some order, with no overlap. When they do not, none of them fits.
- **A session that may be over** always fits. With a start time, it still takes its hours from the others. Without one, it takes none.

### The limits

- **L1** is broken by an edit that names no planned session of the week, a session that is done, a session that may be over, a session that the note puts on a day, or a session that another edit also names. It is broken by a move or a substitute of a session that the note gave up. Dropping a given-up session changes nothing and is allowed. L1 is also broken by an added session, when its ID is already the ID of a planned session, of this week, an earlier one, or the next one, or of another added session. It is broken for an added session when the proposal says that the type comes from the logged sessions, and no logged session of the sport has it. It is broken for one when the proposal says that the length comes from the logged sessions, and it is not the average of their minutes plus 10%, rounded up to 5 minutes, or there is none. It is broken for an added session that the note does not call extra, when its day already has a session of the same sport (D87). That is a session of the week before the edits that can still take place, as L4 says below, whatever the proposal does with it. The added session itself takes no room for this, because it could otherwise push out the session that the note means. It is also a session logged on that day that carries out a planned one, of this week or an earlier one, and another added session on that day that is not extra. A logged session that carries out no planned one does not count. Each session ID is one break.
- **L2** is broken by a move of a fixed session. It is broken by a drop of a fixed session that can stay, except in the lighter week. A fixed session can stay when it is ahead, it fits its own day and time beside the other sessions that stay, and it takes no room from them. It takes room from a session that fits there without it and not with it (D88). L2 is broken by a substitute for a session that is not away. It is broken by a substitute on the day that the plan gave the session, unless both have a start time. It is broken by a substitute whose hours overlap those of the session itself, also after midnight (D101). A substitute that names no planned session breaks L2 as well as L1. Each session ID is one break.
- **L3** judges every session of the week after, whether or not an edit placed it. It is broken for a session on a day before the day of the request or outside the week. It is broken for a session that does not fit its day beside the other sessions of the week after. Each session is one break.
- **L4** is broken for a key session that the proposal drops while it can still take place, when the week after holds an optional session of the same sport. A session can still take place when it is ahead and, for a fixed one, when it can stay, as L2 says. Any other one can when it has room beside some other sessions, and takes none from them. Those are the ones that stay, without the fixed ones that can't, and the key sessions of the week after, at the places they have there (D100). The room is at its own day and time, on a day from the day of the request on. It is also on any day from then to Sunday, without a start time, as for a session that an edit places. No other session takes room here. Where another rule asks whether a session can still take place, the week after does not count. An added session is optional. Each such key session is one break.
- **L5** takes what the note mentions from two signals, the word lists below and the model's own reading, and the more serious of the two counts. An emergency sign outranks health, and health outranks nothing. The model's reading counts even when there is no note. L5 then judges only a proposal that says it is the lighter week, whatever the note mentions. It is broken by an added session, by a substitute, and by a move of a planned session to a day that is not later than the day the plan gave it. Each session ID is one break.

Sports are the same when they are the same sport of rally's list, or have the same name when they are outside it, ignoring letter case and accents. An accent is a combining mark from U+0300 to U+036F, as in é. The marks of other scripts, such as the vowel signs of Hindi, are part of the word. Session types compare the same way (D65).

### The preferences

A preference judges pairs or sessions in the week after, also those that no edit touches (D89). A pair is one break of a preference, however many ways it breaks it. A pair needs at least one session in the week after, because the proposal cannot change the others. A break names only the sessions in the week after. It is explained when the proposal gives a reason for that rule that is not blank and names the same sessions as the break, no more and no fewer, in any order. So a reason for one pair says nothing about another pair that shares a session with it. Two breaks that name the same sessions can share a reason.

- **P1** pairs a gym session and a trail-running session on the same day, when both have a start time. It is broken when fewer than 180 minutes lie between the end of the earlier session and the start of the later one. It is broken when the session in the lower tier starts first. When the note asks for an order on that day, the order counts and the tiers do not, and two orders that contradict each other cannot both be met. Two sessions that start at the same time are too close, whatever their order. A session in the week after lasts its planned minutes. A done session counts with the hours it holds, and one that holds none is not judged.
- **P2** pairs two sessions on consecutive days, among the sessions of the week after, the logged sessions, and the planned sessions of next week. It is broken when both rate high on the same body area. A session in the week after or of next week rates what it is expected to rate. A logged session rates what it was rated, and what it is expected to rate for an area with no rating. The expected rating of an area is the average over the logged sessions of the same sport and session type that have a rating for it, when there are at least three. Otherwise it is the average over the logged sessions of the same sport and tier that have a rating for it, when there are at least three. Otherwise there is none, and the area is not high. High is an average of 7 or more, with no rounding (D65, D66). A logged session has the tier of the planned session it carries out, of this week or an earlier one.
- **P3** judges each missed supporting or optional session that a move places. It is broken when no day from the day of the request to Sunday has room for it: when the session, placed by an edit without a start time, fits on none of those days beside the sessions of the week before the edits.

### Words for L5

The engine matches whole words and phrases after removing letter case, accents, and every other mark. The lists are a convention. The model's reading covers wording that they lack (D64).

- **English:** a bad cold, ache, aches, aching, achy, backache, blister, blisters, bronchitis, bruise, bruised, catching a cold, caught a cold, concussion, cough, coughing, covid, cramp, cramping, cramps, diarrhea, diarrhoea, dislocated, dizziness, dizzy, fever, feverish, flu, food poisoning, fracture, fractured, getting a cold, got a cold, had a cold, has a cold, have a cold, having a cold, headache, headaches, hurt, hurting, hurts, ill, illness, infected, infection, inflamed, inflammation, injured, injuries, injury, limp, limping, migraine, migraines, nausea, nauseous, numb, numbness, pain, painful, pains, shin splints, sick, sickness, sore, soreness, sprain, sprained, strain, strained, swelling, swollen, tear, tendinitis, tendinopathy, tendonitis, tingling, torn, unwell, virus, vomiting, with a cold
- **French:** ai mal, ampoule, ampoules, angine, blesse, blessee, blessees, blesses, blessure, blessures, bronchite, claquage, commotion, contracture, contractures, courbature, courbatures, crampe, crampes, dechirure, diarrhee, douleur, douleurs, douloureuse, douloureuses, douloureux, elongation, enflamme, enrhume, enrhumee, entorse, fait mal, fievre, font mal, foulure, gastro, gonfle, gonflee, grippe, grippee, hernie, lumbago, luxation, mal a l, mal a la, mal au, mal aux, mal de dos, mal de gorge, mal de tete, mal de ventre, mal partout, malade, malades, maladie, maux, nausee, nausees, periostite, rhume, sciatique, souffrant, souffrante, souffre, tendinite, tendinites, tousse, toux, vertige, vertiges, vomi, vomis, vomissements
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
