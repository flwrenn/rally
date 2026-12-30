# Evidence review

What the sports science literature supports for rally's data model and rules, and how far each source was checked. Reference numbers such as [42] are stable. `docs/RULES.md` and the code cite them.

## How far this was verified

A research agent wrote this review on 2026-12-04 during the design thread (T3 Code thread `487f1031-0554-49d8-bdb2-d1d9aab4495a`). **It read no complete paper.** The design agent that used the review did not check the references itself. No one has read a full text since.

Each reference carries the level the research agent reported:

| Level | Meaning |
|---|---|
| A | The agent read the abstract on PubMed that day. |
| P | The agent read an open-access excerpt of the full text that day. |
| M | The agent checked that the citation exists. The content comes from the agent's recall, not from reading. |
| U | The agent could not verify the source. |

References 69 to 80 were added on 2026-12-30. An agent read each abstract on PubMed that day, and no full paper. They belong to [section 9](#9-organising-training-over-months), and section 5 also cites reference 74.

Do not raise a level unless you read the source. When you do, change the level here, say what you read, and date it.

`scripts/check-doi-links.sh` checks that each DOI below is registered at doi.org. A registered DOI proves the identifier exists. It does not prove the paper says what this review claims. The result of the last run is in [DOI check](#doi-check).

Statements marked "inference" are the research agent's own reasoning, not a finding of any paper.

## Verdict

| Building block | Strength, as the review rated it | Best citation | What rally has to invent |
|---|---|---|---|
| Session load as effort × minutes | Moderate. Strong for endurance and team sport, weaker for strength, none for climbing. | [2], caveat [6] | Adding load up across sports |
| A fixed stress level per body region for each session type | None | Nearest is [23] | The whole scale. The design dropped this idea. |
| A weekly load-spike flag | Weak and contested | [29], [35] | Any threshold |
| Spacing of hard sessions across sports | Moderate for lower-body strength with endurance. None for climbing or across sports. | [42], [43] | Hour rules beyond "separate by at least 3 to 6 hours" |
| A fueling flag set against load | Moderate for carbohydrate bands in g/kg, which are an expert guideline. Weak and contested for energy availability from logs. | [60], [56] | Any energy-availability cut-off |
| Detraining and return rules | Moderate for the maintenance dose. None for return progressions. | [50], [51] | Rules for a missed session or a week off |

The recording layer can use published units. The decision layer cannot claim trial support. Almost no replanning rule has a trial behind it.

## 1. Session load

- **Session RPE** is the effort rating on the CR-10 scale multiplied by minutes, in arbitrary units [1 M]. A review of 36 validation studies found it valid and reliable across endurance, team, combat, and resistance sessions [2 A, P].
  - The criterion is almost always a heart-rate TRIMP, which is itself unvalidated.
  - Correlations fall for resistance sessions, r about 0.25 to 0.52 [2 P].
- **Strength sessions.** The rating is reliable (ICC 0.88), but it tracks the percentage of one-rep max, not the work done. Heavy sessions with few reps rate harder despite less total work [3 A, 4 A].
- **Short intense work.** Multiplying by minutes understates it. This is the agent's inference from [3], [4], and [6], not a tested finding.
- **Timing.** Ratings did not differ from 5 minutes to 24 hours after cycling [5 A]. The 30-minute delay is convention.
- **Deeper caveat.** "Training load" has never been validated as a measure of training dose, and duration confounds it [6 A].
- **TRIMP variants.** Banister [7 M], Edwards, whose zone weights are arbitrary and never validated physiologically [2 P], and Lucia [8 M] are all based on heart rate. They suit strength and climbing poorly.
- **TSS, CTL, and ATL** come from Coggan's book and web material, not from a peer-reviewed validation [9 M]. They are a recognisable convention.
- **Volume load**, sets × reps × kg, is the standard descriptive external load [10 M]. It is not comparable across exercises. Counting hard sets is supported for hypertrophy [11 M]. Proximity to failure influences hypertrophy but not strength, and that analysis is exploratory [12 A].

## 2. Climbing

- **Session RPE validity.** PubMed searches found nothing. One ResearchGate item on 15 young Italian climbers exists, but the agent could not verify its details [13 U]. A 2026 study of nine speed climbers uses indices derived from session RPE and is exploratory [14 A].
- **Indices built from grade and attempts.** None is validated. The nearest is the Climbing Intensity Score, an epidemiological exposure composite associated with injury [15 A]. "Average V-grade" and "session density" are practitioner blog content.
- **Session types.** The agent found no consensus. Limit, volume, power endurance, and hangboard are coaching convention.
- **IRCRA** is a real reporting standard. It gives a numeric scale that converts all grade systems, and five ability groups: lower grade, intermediate, advanced, elite, and higher elite [16 P]. Use it to store grades. It is not a load measure.
- **Injury.** Fingers are the most common site and pulleys the most common structure. Previous injury is a risk factor [17 A].
  - A systematic review of 34 studies links higher climbing intensity, bouldering, crimp grip, and low finger strength to overuse injury. Findings on training volume conflicted [18 A].
  - The crimp and pulley mechanism is biomechanical [19 M]. No load threshold exists.
  - Finger-flexor resistance training improves strength tests [20 A]. Narrative advice limits fingerboard and campus use in lower-grade climbers [21 A].

## 3. Load per body system

- **Internal and external load** is an accepted conceptual framework [22 M].
- **Differential RPE** is a set of separate ratings after the session for breathlessness, leg exertion, upper-body exertion, and technical demand [23 A], on a CR100 scale (level M).
  - It discriminates session types. The upper-body rating against upper-body lifting gave r = 0.92.
  - The ratings jointly explain 66% to 91% of overall session RPE, with noise within a player of 8% to 12% [23 A, 24 A].
  - The evidence is from team sports only, with no outcome validation.
- **Separate physiological and biomechanical pathways** is explicitly theoretical [25 A].
- **A fixed 0 to 3 stress per body region for each session type.** Nothing is published. It is an invented heuristic. The closest defensible design is differential RPE rated by the athlete for each session.

## 4. Load over time

- **The acute to chronic workload ratio** [26 M]. The IOC statement of 2016 endorsed a ratio of 0.8 to 1.3, or weekly increases under 10%, from three team sports [27 P].
- **Since then:**
  - Mathematical coupling was identified [28 M].
  - A critique concluded there is "no evidence supporting the use of ACWR" [29 A].
  - Random chronic loads reproduce the association [30 A].
  - A cluster randomised trial of 34 teams found no benefit [31 A].
- **The 10% rule.** A randomised trial in 532 novice runners found 20.8% against 20.3% injured [32 A]. A systematic review found "very limited evidence" [33 A]. Progressing more than 30% over two weeks may matter [34 A].
- **Newest signal.** In 5,205 runners, a single session more than 10% longer than the longest in the prior 30 days raised the rate of overuse injury (hazard rate ratio 1.64). The week-to-week ratio showed no relationship and the acute to chronic ratio an inverse one [35 A]. The study is observational and covers running distance only.
- **Monotony and strain.** The original study had 25 athletes [36 A]. A systematic review calls their role "not currently supported" [37 P].
- **What reviews recommend.** Display absolute load and its change descriptively. No validated threshold exists [29, 38 A]. A relationship between load and injury does exist, and it is strongest for subjective internal load [39 A].

## 5. Concurrent training

- **Interference is small and specific.** Hickson reported the original finding [40 M]. Wilson found it depended on modality (running, not cycling), frequency, and duration [41 A].
- **Schumann, 43 studies.** Maximal strength SMD −0.06 and hypertrophy −0.01, both non-significant. Explosive strength −0.28. The explosive loss was worse in the same session than with at least 3 hours between [42 A].
- **Petré.** Trained lifters −0.35, driven by same-session work: −0.66 against −0.10 on different sessions [43 A].
- **Sex.** Lower-body interference appeared in males only [44 A].
- **Order.** Strength first helps lower-body dynamic strength, with no cost to VO2max [45 A, 46 A]. Both reviews compare the two orders within one session.
- **Spacing.** One trial (n = 58) found under 6 hours suboptimal and 24 hours best [47 A].
  - In a second trial (n = 16), men did fewer leg press repetitions 4 and 8 hours after endurance work. No difference was found after 24 hours. The loss stayed in the muscles that the endurance work used [74 A].
- **Supported.** Separate sessions by at least 3 to 6 hours when strength or power is the priority, and lift first if they are combined.
- **Unsupported.** Generic rules such as "48 hours between hard sessions".
- **Climbing with running or lifting.** The agent found no studies. The meta-analyses are overwhelmingly lower-body.

## 6. Detraining and missed sessions

- **Under 4 weeks.** VO2max and blood volume fall quickly in highly trained athletes. Strength losses are limited [48 A].
- **Strength cessation.** A meta-analysis of 103 studies shows a dose-response with duration [49 A].
- **Maintenance dose**, from a narrative review. Intensity is the key variable, and data for athletes are insufficient [50 A].
  - Endurance holds for about 15 weeks at 2 sessions a week, or with volume cut 33% to 66%, if intensity is kept.
  - Strength holds for about 32 weeks at 1 session a week and 1 set per exercise, if load is kept.
- **Return after a break.** The only guidance is expert consensus, the CSCCa and NSCA 50/30/20/10 volume step-back for collegiate athletes [51 M]. There are no trials.
- **A single missed session.** Nothing is published. Any rule here is a heuristic.

## 7. Fueling

- **REDs.** IOC consensus of 2023 [52 A]. The threshold of 30 kcal per kg of fat-free mass per day comes from short laboratory studies in sedentary women [53 M].
- **How contested.** A later analysis found a linear relationship with no threshold [54 A]. The REDs model itself has been challenged as hard to falsify [55 A].
- **Estimating energy availability from logs** is not defensible as a daily flag.
  - There is no standard protocol and every term carries error [56 A].
  - Self-reported intake under-reads by about 19% against doubly labelled water [57 A].
  - Energy expenditure from wearables is variable, with high heterogeneity [58 A].
  - The combined error plausibly exceeds the gap between 30 and 45 kcal per kg of fat-free mass. This is the agent's inference.
- **Carbohydrate by load.** 3 to 5, 5 to 7, 6 to 10, and 8 to 12 g/kg/day for light training, about 1 hour, 1 to 3 hours, and over 4 to 5 hours a day [59 M, 60 M]. This is an expert guideline, and a standard that coaches recognise. **Both sources are level M, so these band values come from recall. Read [59] and [60] before any code uses the numbers.**
- **Protein.** No further gain in fat-free mass beyond about 1.6 g/kg/day [61 A]. Position stands give 1.2 to 2.0 [60 M] and 1.4 to 2.0 [62 M].

## 8. Vocabulary

Formal or published:

- CR-10, Borg 6 to 20 [63 M], and CR100.
- Session RPE in arbitrary units. Internal and external load.
- RPE based on reps in reserve for lifting [64 M, 65 M]. Percentage of one-rep max. Sets × reps × load.
- The three-zone model anchored to the two lactate or ventilatory thresholds [66 M].
- The IRCRA scale.
- g/kg/day.

Convention:

- Five-zone and seven-zone schemes, which are mutually incompatible and have contested anchors [67 M].
- "Polarized" and "pyramidal". A network meta-analysis found no overall difference [68 A].
- Macrocycle, mesocycle, and microcycle. Base, build, peak, and taper. Deload.
- A, B, and C race priority, from Friel's books.
- TSS, CTL, ATL, and TSB.
- Climbing session names.

## 9. Organising training over months

An agent wrote this section on 2026-12-30, after the owner asked rally to take one coaching video into account: [The New Rules of Climbing Training for 2027](https://www.youtube.com/watch?v=DmKWuaCjgyY) by Paradigm Climbing. The agent read the automatic captions of the whole video and the abstract of each study below. The searches on PubMed were short and not systematic, so "no trial found" does not mean that none exists.

The video is one coach's practice, told with quotes from clients. By itself it supports the grade convention. Its count of over 80 messages about good days after a deload comes from messages that the coach chose to keep, so it is not a result.

| What the video says | What the studies found | What rally does or plans |
|---|---|---|
| Train in phases, each with one main focus: capacity, strength, power, power endurance, and performance. | Periodized lifting raised maximal strength more than non-periodized lifting, with an effect size of 0.43 [69 A], and 0.31 at equal volume [70 A]. In trained lifters, changing volume and intensity from day to day or week to week did better than a linear plan [70 A]. No trial of the video's order in climbers was found. | Planned for milestone 4: the user can write training blocks (D96). Rally never writes them (D1). |
| Keep strength and power sessions away from fatigue. | Leg strength work was reduced 4 and 8 hours after endurance work, and no loss was found after 24 hours [74 A]. | Planned for milestone 3, as three preferences of the replanner. P1 spaces a gym session and a run on the same day, when their hours are known. P2 keeps two sessions that rate high on the same body area off consecutive days, in every sport. P4 keeps a hard session off the day before a key session that works the same body area, as a convention (D98). |
| One athlete improved after a change to one day on, one day off. | No difference in strength was found between lifting on three days in a row and on three separate days, in 30 men [75 A] and in 21 men [76 A]. | Has no rule for it. |
| A deload often comes before progress. | In 39 trained lifters, a week off in the middle of nine weeks led to a smaller gain in leg strength, and to no clear difference in leg muscle size [71 A]. In 19 untrained men, fewer sets and sessions in weeks 4 and 8 of eight made no difference that the trial could detect, in muscle thickness or strength endurance [72 A]. Strength coaches agreed on a definition [73 A]. | Planned for milestone 5: the load view says when a deload was planned (D96). Rally never recommends one. |
| Measure in a consistent way what a phase is meant to improve, for example with a standard hangboard test, and look at it when the phase ends. | Tests of maximum isometric finger strength on an edge of about 20 to 23 mm are reliable, in a review of 15 studies [77 A]. In 31 climbers, no gain in bouldering was found after five weeks, with or without added finger training [78 A]. | Planned for milestone 5: progress compares the start of a training block with its end (D96). Open: whether the user can add the result of a repeated test (O47). |
| Muscles adapt faster than tendons. | A narrative review says that the two adapt at different speeds. Much of it is about adolescent athletes [79 A]. | Shows no warning (D16). |
| Two or three sessions a week can be enough. | In well-trained lifters, the number of sessions a week made no clear difference to strength over 6 to 12 weeks [80 A]. | Has no rule about it. |

The description of the video also asks three questions: "What am I trying to improve? How much stress am I applying? Am I actually getting better?" Rally keeps the same three things apart as value, load, and progress (D12). The load and progress views are planned for milestone 5.

## References

Each line ends with the DOI when one was reported, so that `scripts/check-doi-links.sh` can read it.

1. [M] Foster C, Florhaug JA, Franklin J, et al. (2001). A new approach to monitoring exercise training. J Strength Cond Res 15(1):109–115. PMID 11708692.
2. [A, P] Haddad M, Stylianides G, Djaoui L, et al. (2017). Session-RPE method for training load monitoring: validity, ecological usefulness, and influencing factors. Front Neurosci 11:612. doi:10.3389/fnins.2017.00612
3. [A] Day ML, McGuigan MR, Brice G, et al. (2004). Monitoring exercise intensity during resistance training using the session RPE scale. J Strength Cond Res 18(2):353–358. doi:10.1519/R-13113.1
4. [A] Sweet TW, Foster C, McGuigan MR, et al. (2004). Quantitation of resistance training using the session rating of perceived exertion method. J Strength Cond Res 18(4):796–802. doi:10.1519/14153.1
5. [A] Christen J, Foster C, Porcari JP, et al. (2016). Temporal robustness of the session rating of perceived exertion. Int J Sports Physiol Perform 11(8):1088–1093. doi:10.1123/ijspp.2015-0438
6. [A] Passfield L, Murias JM, Sacchetti M, et al. (2022). Validity of the training-load concept. Int J Sports Physiol Perform 17(4):507–514. doi:10.1123/ijspp.2021-0536
7. [M] Banister EW (1991). Modeling elite athletic performance. In: MacDougall JD, Wenger HA, Green HJ (eds), Physiological Testing of the High-Performance Athlete. Human Kinetics. Book chapter, not re-verified by the agent.
8. [M] Lucía A, Hoyos J, Santalla A, et al. (2003). Tour de France versus Vuelta a España: which is harder? Med Sci Sports Exerc 35(5):872–878. doi:10.1249/01.MSS.0000064999.82036.B4
9. [M] Allen H, Coggan A (2006). Training and Racing with a Power Meter. VeloPress. Book, not peer-reviewed.
10. [M] Scott BR, Duthie GM, Thornton HR, et al. (2016). Training monitoring for resistance exercise: theory and applications. Sports Med 46(5):687–698. doi:10.1007/s40279-015-0454-0
11. [M] Baz-Valle E, Fontes-Villalba M, Santos-Concejero J (2021). Total number of sets as a training volume quantification method for muscle hypertrophy: a systematic review. J Strength Cond Res 35(3):870–878. doi:10.1519/JSC.0000000000002776
12. [A] Robinson ZP, Pelland JC, Remmert JF, et al. (2024). Exploring the dose-response relationship between estimated resistance training proximity to failure, strength gain, and muscle hypertrophy: a series of meta-regressions. Sports Med 54(9):2209–2231. doi:10.1007/s40279-024-02069-2
13. [U] "Monitoring training load in climbing: a validation of the Session RPE method." Authors, journal, and year not confirmed. https://www.researchgate.net/publication/390413878 The page was blocked and the agent saw a search snippet only.
14. [A] Lu S, Han S, Lin L, et al. (2026). Associations between time-series features of training-load monitoring indicators and relative composite performance in elite speed climbers. Front Physiol 17:1959824. doi:10.3389/fphys.2026.1959824
15. [A] Woollings KY, McKay CD, Emery CA (2015). Risk factors for injury in sport climbing and bouldering: a systematic review. Br J Sports Med 49(17):1094–1099. doi:10.1136/bjsports-2014-094372
16. [P] Draper N, Giles D, Schöffl V, et al. (2015). Comparative grading scales, statistical analyses, climber descriptors and ability grouping: IRCRA position statement. Sports Technol 8(3–4):88–94. doi:10.1080/19346182.2015.1107081
17. [A] Jones G, Johnson MI (2016). A critical review of the incidence and risk factors for finger injuries in rock climbing. Curr Sports Med Rep 15(6):400–409. doi:10.1249/JSR.0000000000000304
18. [A] Quarmby A, Zhang M, Geisler M, et al. (2023). Risk factors and injury prevention strategies for overuse injuries in adult climbers: a systematic review. Front Sports Act Living 5:1269870. doi:10.3389/fspor.2023.1269870
19. [M] Schweizer A (2001). Biomechanical properties of the crimp grip position in rock climbers. J Biomech 34(2):217–223. doi:10.1016/S0021-9290(00)00184-6
20. [A] Stien N, et al. Effects of climbing- and resistance-training on climbing-specific performance: a systematic review and meta-analysis. PMID 36636194. Journal details were not captured. The agent believes Biol Sport 2023.
21. [A] Saeterbakken AH, Stien N, Pedersen H, et al. (2024). The connection between resistance training, climbing performance, and injury prevention. Sports Med Open 10:10. doi:10.1186/s40798-024-00677-w
22. [M] Impellizzeri FM, Marcora SM, Coutts AJ (2019). Internal and external training load: 15 years on. Int J Sports Physiol Perform 14(2):270–273. doi:10.1123/ijspp.2018-0935
23. [A] McLaren SJ, Smith A, Spears IR, et al. (2017). A detailed quantification of differential ratings of perceived exertion during team-sport training. J Sci Med Sport 20(3):290–295. doi:10.1016/j.jsams.2016.06.011
24. [A] Weston M, Siegler J, Bahnert A, et al. (2015). The application of differential ratings of perceived exertion to Australian Football League matches. J Sci Med Sport 18(6):704–708. doi:10.1016/j.jsams.2014.09.001
25. [A] Vanrenterghem J, Nedergaard NJ, Robinson MA, et al. (2017). Training load monitoring in team sports: a novel framework separating physiological and biomechanical load-adaptation pathways. Sports Med 47(11):2135–2142. doi:10.1007/s40279-017-0714-2
26. [M] Gabbett TJ (2016). The training-injury prevention paradox: should athletes be training smarter and harder? Br J Sports Med 50(5):273–280. doi:10.1136/bjsports-2015-095788
27. [P] Soligard T, Schwellnus M, Alonso JM, et al. (2016). How much is too much? (Part 1) IOC consensus statement on load in sport and risk of injury. Br J Sports Med 50(17):1030–1041. doi:10.1136/bjsports-2016-096581
28. [M] Lolli L, Batterham AM, Hawkins R, et al. (2019). Mathematical coupling causes spurious correlation within the conventional acute-to-chronic workload ratio calculations. Br J Sports Med 53(15):921–922. doi:10.1136/bjsports-2017-098110
29. [A] Impellizzeri FM, Tenan MS, Kempton T, et al. (2020). Acute:chronic workload ratio: conceptual issues and fundamental pitfalls. Int J Sports Physiol Perform 15(6):907–913. doi:10.1123/ijspp.2019-0864
30. [A] Impellizzeri FM, Woodcock S, Coutts AJ, et al. (2021). What role do chronic workloads play in the acute to chronic workload ratio? Time to dismiss ACWR and its underlying theory. Sports Med 51(3):581–592. doi:10.1007/s40279-020-01378-6
31. [A] Dalen-Lorentsen T, Bjørneboe J, Clarsen B, et al. (2021). Does load management using the acute:chronic workload ratio prevent health problems? A cluster randomised trial of 482 elite youth footballers. Br J Sports Med 55(2):108–114. doi:10.1136/bjsports-2020-103003
32. [A] Buist I, Bredeweg SW, van Mechelen W, et al. (2008). No effect of a graded training program on the number of running-related injuries in novice runners. Am J Sports Med 36(1):33–39. doi:10.1177/0363546507307505
33. [A] Damsted C, Glad S, Nielsen RO, et al. (2018). Is there evidence for an association between changes in training load and running-related injuries? A systematic review. Int J Sports Phys Ther 13(6):931–942. PMID 30534459.
34. [A] Nielsen RØ, Parner ET, Nohr EA, et al. (2014). Excessive progression in weekly running distance and risk of running-related injuries. J Orthop Sports Phys Ther 44(10):739–747. doi:10.2519/jospt.2014.5164
35. [A] Schuster Brandt Frandsen J, Hulme A, Parner ET, et al. (2025). How much running is too much? Identifying high-risk running sessions in a 5200-person cohort study. Br J Sports Med 59(17):1203–1210. doi:10.1136/bjsports-2024-109380
36. [A] Foster C (1998). Monitoring training in athletes with reference to overtraining syndrome. Med Sci Sports Exerc 30(7):1164–1168. doi:10.1097/00005768-199807000-00023
37. [P] Jones CM, Griffiths PC, Mellalieu SD (2017). Training load and fatigue marker associations with injury and illness: a systematic review of longitudinal studies. Sports Med 47(5):943–974. doi:10.1007/s40279-016-0619-5
38. [A] Wang C, Vargas JT, Stokes T, et al. (2020). Analyzing activity and injury: lessons learned from the acute:chronic workload ratio. Sports Med 50(7):1243–1254. doi:10.1007/s40279-020-01280-1
39. [A] Eckard TG, Padua DA, Hearn DW, et al. (2018). The relationship between training load and injury in athletes: a systematic review. Sports Med 48(8):1929–1961. doi:10.1007/s40279-018-0951-z
40. [M] Hickson RC (1980). Interference of strength development by simultaneously training for strength and endurance. Eur J Appl Physiol 45(2–3):255–263. doi:10.1007/BF00421333
41. [A] Wilson JM, Marin PJ, Rhea MR, et al. (2012). Concurrent training: a meta-analysis examining interference of aerobic and resistance exercises. J Strength Cond Res 26(8):2293–2307. doi:10.1519/JSC.0b013e31823a3e2d
42. [A] Schumann M, Feuerbacher JF, Sünkeler M, et al. (2022). Compatibility of concurrent aerobic and strength training for skeletal muscle size and function: an updated systematic review and meta-analysis. Sports Med 52(3):601–612. doi:10.1007/s40279-021-01587-7
43. [A] Petré H, Hemmingsson E, Rosdahl H, et al. (2021). Development of maximal dynamic strength during concurrent resistance and endurance training in untrained, moderately trained, and trained individuals. Sports Med 51(5):991–1010. doi:10.1007/s40279-021-01426-9
44. [A] Huiberts RO, Wüst RCI, van der Zwaard S (2024). Concurrent strength and endurance training: a systematic review and meta-analysis on the impact of sex and training status. Sports Med 54(2):485–503. doi:10.1007/s40279-023-01943-9
45. [A] Murlasits Z, Kneffel Z, Thalib L (2018). The physiological effects of concurrent strength and endurance training sequence: a systematic review and meta-analysis. J Sports Sci 36(11):1212–1219. doi:10.1080/02640414.2017.1364405
46. [A] Eddens L, van Someren K, Howatson G (2018). The role of intra-session exercise sequence in the interference effect: a systematic review with meta-analysis. Sports Med 48(1):177–188. doi:10.1007/s40279-017-0784-1
47. [A] Robineau J, Babault N, Piscione J, et al. (2016). Specific training effects of concurrent aerobic and strength exercises depend on recovery duration. J Strength Cond Res 30(3):672–683. doi:10.1519/JSC.0000000000000798
48. [A] Mujika I, Padilla S (2000). Detraining: loss of training-induced physiological and performance adaptations. Part I. Sports Med 30(2):79–87. doi:10.2165/00007256-200030020-00002
49. [A] Bosquet L, Berryman N, Dupuy O, et al. (2013). Effect of training cessation on muscular performance: a meta-analysis. Scand J Med Sci Sports 23(3):e140–149. doi:10.1111/sms.12047
50. [A] Spiering BA, Mujika I, Sharp MA, Foulis SA (2021). Maintaining physical performance: the minimal dose of exercise needed to preserve endurance and strength over time. J Strength Cond Res 35(5):1449–1458. doi:10.1519/JSC.0000000000003964
51. [M] Caterisano A, Decker D, Snyder B, et al. (2019). CSCCa and NSCA joint consensus guidelines for transition periods: safe return to training following inactivity. Strength Cond J 41(3):1–23. doi:10.1519/SSC.0000000000000477
52. [A] Mountjoy M, Ackerman KE, Bailey DM, et al. (2023). 2023 IOC consensus statement on Relative Energy Deficiency in Sport (REDs). Br J Sports Med 57(17):1073–1097. doi:10.1136/bjsports-2023-106994
53. [M] Loucks AB, Thuma JR (2003). Luteinizing hormone pulsatility is disrupted at a threshold of energy availability in regularly menstruating women. J Clin Endocrinol Metab 88(1):297–311. doi:10.1210/jc.2002-020369
54. [A] Lieberman JL, De Souza MJ, Wagstaff DA, et al. (2018). Menstrual disruption with exercise is not linked to an energy availability threshold. Med Sci Sports Exerc 50(3):551–561. doi:10.1249/MSS.0000000000001451
55. [A] Jeukendrup AE, Areta JL, Van Genechten L, et al. (2024). Does Relative Energy Deficiency in Sport (REDs) syndrome exist? Sports Med 54(11):2793–2816. doi:10.1007/s40279-024-02108-y
56. [A] Burke LM, Lundy B, Fahrenholtz IL, et al. (2018). Pitfalls of conducting and interpreting estimates of energy availability in free-living athletes. Int J Sport Nutr Exerc Metab 28(4):350–363. doi:10.1123/ijsnem.2018-0142
57. [A] Capling L, Beck KL, Gifford JA, et al. (2017). Validity of dietary assessment in athletes: a systematic review. Nutrients 9(12):1313. doi:10.3390/nu9121313
58. [A] O'Driscoll R, Turicchi J, Beaulieu K, et al. (2020). How well do activity monitors estimate energy expenditure? A systematic review and meta-analysis. Br J Sports Med 54(6):332–340. doi:10.1136/bjsports-2018-099643
59. [M] Burke LM, Hawley JA, Wong SH, Jeukendrup AE (2011). Carbohydrates for training and competition. J Sports Sci 29(Suppl 1):S17–27. doi:10.1080/02640414.2011.585473
60. [M] Thomas DT, Erdman KA, Burke LM (2016). ACSM joint position statement: nutrition and athletic performance. Med Sci Sports Exerc 48(3):543–568. doi:10.1249/MSS.0000000000000852
61. [A] Morton RW, Murphy KT, McKellar SR, et al. (2018). A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength. Br J Sports Med 52(6):376–384. doi:10.1136/bjsports-2017-097608
62. [M] Jäger R, Kerksick CM, Campbell BI, et al. (2017). ISSN position stand: protein and exercise. J Int Soc Sports Nutr 14:20. doi:10.1186/s12970-017-0177-8
63. [M] Borg GA (1982). Psychophysical bases of perceived exertion. Med Sci Sports Exerc 14(5):377–381. doi:10.1249/00005768-198205000-00012
64. [M] Zourdos MC, Klemp A, Dolan C, et al. (2016). Novel resistance training-specific rating of perceived exertion scale measuring repetitions in reserve. J Strength Cond Res 30(1):267–275. doi:10.1519/JSC.0000000000001049
65. [M] Helms ER, Cronin J, Storey A, Zourdos MC (2016). Application of the repetitions in reserve-based rating of perceived exertion scale for resistance training. Strength Cond J 38(4):42–49. doi:10.1519/SSC.0000000000000218
66. [M] Seiler S (2010). What is best practice for training intensity and duration distribution in endurance athletes? Int J Sports Physiol Perform 5(3):276–291. doi:10.1123/ijspp.5.3.276
67. [M] Jamnick NA, Pettitt RW, Granata C, et al. (2020). An examination and critique of current methods to determine exercise intensity. Sports Med 50(10):1729–1756. doi:10.1007/s40279-020-01322-8
68. [A] Rosenblat MA, Watt JA, Arnold JI, et al. (2025). Which training intensity distribution intervention will produce the greatest improvements in maximal oxygen uptake and time-trial performance in endurance athletes? Sports Med 55(3):655–673. doi:10.1007/s40279-024-02149-3
69. [A] Williams TD, Tolusso DV, Fedewa MV, Esco MR (2017). Comparison of periodized and non-periodized resistance training on maximal strength: a meta-analysis. Sports Med 47(10):2083–2100. doi:10.1007/s40279-017-0734-y
70. [A] Moesgaard L, Beck MM, Christiansen L, et al. (2022). Effects of periodization on strength and muscle hypertrophy in volume-equated resistance training programs: a systematic review and meta-analysis. Sports Med 52(7):1647–1666. doi:10.1007/s40279-021-01636-1
71. [A] Coleman M, Burke R, Augustin F, et al. (2024). Gaining more from doing less? The effects of a one-week deload period during supervised resistance training on muscular adaptations. PeerJ 12:e16777. doi:10.7717/peerj.16777
72. [A] Pancar Z, Ilhan MT, Darendeli MK, et al. (2026). Effects of deload periods in resistance training on muscle hypertrophy and strength endurance in untrained young men using a randomized within subject design. Sci Rep 16(1):10299. doi:10.1038/s41598-026-40612-5
73. [A] Bell L, Strafford BW, Coleman M, et al. (2023). Integrating deloading into strength and physique sports training programmes: an international Delphi consensus approach. Sports Med Open 9(1):87. doi:10.1186/s40798-023-00633-0
74. [A] Sporer BC, Wenger HA (2003). Effects of aerobic exercise on strength performance following various periods of recovery. J Strength Cond Res 17(4):638–644. doi:10.1519/1533-4287(2003)017<0638:eoaeos>2.0.co;2
75. [A] Yang Y, Bay PB, Wang YR, et al. (2018). Effects of consecutive versus non-consecutive days of resistance training on strength, body composition, and red blood cells. Front Physiol 9:725. doi:10.3389/fphys.2018.00725
76. [A] da Silva Carvalho AD, Rodrigues Santos JA (2018). Nonconsecutive versus consecutive-day resistance training in recreationally trained subjects. J Sports Med Phys Fitness 58(3):233–240. doi:10.23736/S0022-4707.16.06660-3
77. [A] Pérez-Cordero J, Jerez-Mayorga D, Rodríguez-Perea Á, et al. (2025). Reliability of finger strength assessment methods in climbing: a systematic review. Front Sports Act Living 7:1650198. doi:10.3389/fspor.2025.1650198
78. [A] Saeterbakken AH, Bratland E, Andersen V, Stien N (2024). Five weeks of dynamic finger flexor strength training on bouldering performance and climbing-specific strength tests. A randomized controlled trial. Front Physiol 15:1461820. doi:10.3389/fphys.2024.1461820
79. [A] Mersmann F, Bohm S, Arampatzis A (2017). Imbalances in the development of muscle and tendon as risk factor for tendinopathies in youth athletes: a review of current evidence and concepts of prevention. Front Physiol 8:987. doi:10.3389/fphys.2017.00987
80. [A] Cuthbert M, Haff GG, Arent SM, et al. (2021). Effects of variations in resistance training frequency on strength development in well-trained populations and implications for in-season athlete training: a systematic review and meta-analysis. Sports Med 51(9):1967–1982. doi:10.1007/s40279-021-01460-7

## DOI check

Last run on 2026-12-30: all 74 DOIs are registered at doi.org. References 1, 7, 9, 13, 20, and 33 carry no DOI and were not checked. Run `scripts/check-doi-links.sh` to repeat the check. It needs the network, so `pnpm check` does not run it.

The check also guards against copying errors, because this file was transcribed from the research agent's report.
