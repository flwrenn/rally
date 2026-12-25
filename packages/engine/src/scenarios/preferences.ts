import {
  accepted,
  because,
  climb,
  done,
  drop,
  first,
  gym,
  move,
  type Past,
  propose,
  rejected,
  run,
  type Scenario,
  session,
  slot,
  substitute,
  unplanned,
  week,
} from "./build.ts";

const strength = session("strength", gym, "tue-pm", 60, "supporting");
const longRun = session("long-run", run, "sat-am", 120, "key");
const hills = session("hill-run", run, "thu-pm", 60, "supporting");
const boulder = session("boulder", climb, "fri-pm", 90, "supporting");
const legs = (...ratings: number[]) => ratings.map((rating) => ({ legs: rating }));
const hardLongRuns: Past = { type: "long run", sport: run, tier: "key", ratings: legs(9, 9, 9) };
const hardStrength: Past = {
  type: "strength",
  sport: gym,
  tier: "supporting",
  ratings: legs(8, 8, 8),
};

const saturdayRun = slot("sat-am", "08:00", "10:00", run);
const tightWeek = [
  slot("tue-pm", "18:00", "19:30", run, gym),
  slot("fri-pm", "18:00", "19:30", gym, climb),
  slot("sat-am", "09:00", "12:00", run, climb),
  slot("sun-am", "09:00", "12:00", run),
];
const sundayRun = session("long-run", run, "sun-am", 120, "key");

export const PREFERENCE_SCENARIOS: readonly Scenario[] = [
  {
    id: "hours-between-run-and-gym",
    title: "Saturday has four gym slots after a run that ends at 10:00",
    request: week({
      today: "wed",
      slots: [
        slot("tue-pm", "18:00", "19:30", gym),
        saturdayRun,
        slot("sat-12", "12:00", "13:30", gym),
        slot("sat-13", "13:00", "14:30", gym),
        slot("sat-16", "16:00", "17:30", gym),
        slot("sat-late", "16:05", "17:35", gym),
      ],
      plan: [strength, longRun],
    }),
    expectations: ["Strength starts 3 to 6 hours after the run.", "The long run is kept."],
    cases: [
      propose("two hours after", rejected("P1 strength long-run"), {
        edits: [move("strength", "sat-12")],
      }),
      propose("two hours after, with a reason", accepted("P1 strength long-run"), {
        edits: [move("strength", "sat-12")],
        because: [because("P1", "strength")],
      }),
      propose("two hours after, with a blank reason", rejected("P1 strength long-run"), {
        edits: [move("strength", "sat-12")],
        because: [because("P1", "strength", " ")],
      }),
      propose("two hours after, with a reason for P2", rejected("P1 strength long-run"), {
        edits: [move("strength", "sat-12")],
        because: [because("P2", "strength")],
      }),
      propose("three hours after", accepted(), { edits: [move("strength", "sat-13")] }),
      propose("six hours after", accepted(), { edits: [move("strength", "sat-16")] }),
      propose("six hours and five minutes after", rejected("P1 strength long-run"), {
        edits: [move("strength", "sat-late")],
      }),
    ],
  },
  {
    id: "strength-first-when-it-ranks-higher",
    title: "Key strength and a supporting run share Saturday",
    request: week({
      today: "wed",
      slots: [
        slot("tue-pm", "18:00", "19:30", gym),
        slot("sat-am", "08:00", "09:30", run, gym),
        slot("sat-pm", "13:00", "14:30", run, gym),
      ],
      plan: [
        session("strength", gym, "tue-pm", 60, "key"),
        session("easy-run", run, "sat-am", 45, "supporting"),
      ],
    }),
    expectations: ["Strength goes first on Saturday.", "Both sessions are kept."],
    cases: [
      propose("strength goes second", rejected("P1 strength easy-run"), {
        edits: [move("strength", "sat-pm")],
      }),
      propose("the two swap, so strength goes first", accepted(), {
        edits: [move("easy-run", "sat-pm"), move("strength", "sat-am")],
      }),
    ],
  },
  {
    id: "run-first-when-it-ranks-higher",
    title: "The key long run shares Saturday with supporting strength",
    request: week({
      today: "wed",
      slots: [
        slot("tue-pm", "18:00", "19:30", gym),
        slot("sat-am", "08:00", "10:00", run, gym),
        slot("sat-pm", "13:00", "16:00", run, gym),
      ],
      plan: [strength, session("long-run", run, "sat-pm", 120, "key")],
      note: "Lifting before the run on Saturday, please",
    }),
    expectations: ["The run goes first, unless the note asks otherwise.", "Both are kept."],
    cases: [
      propose("strength goes first", rejected("P1 strength long-run"), {
        edits: [move("strength", "sat-am")],
      }),
      propose("strength goes first, as the note asks", accepted(), {
        assume: [first("strength", "sat")],
        edits: [move("strength", "sat-am")],
      }),
      propose("the run goes first, against the note", rejected("P1 strength long-run"), {
        assume: [first("strength", "sat")],
        edits: [move("long-run", "sat-am"), move("strength", "sat-pm")],
      }),
      propose("the note asks for an order on another day", rejected("P1 strength long-run"), {
        assume: [first("strength", "sun")],
        edits: [move("strength", "sat-am")],
      }),
      propose("the run goes first", accepted(), {
        edits: [move("long-run", "sat-am"), move("strength", "sat-pm")],
      }),
    ],
  },
  {
    id: "no-order-between-equal-tiers",
    title: "Strength and the long run are both key",
    request: week({
      today: "wed",
      plan: [session("strength", gym, "tue-pm", 60, "key"), longRun],
    }),
    expectations: ["The long run stays on Saturday.", "Strength is made up."],
    cases: [
      propose("strength goes four hours after the run", accepted(), {
        edits: [move("strength", "sat-pm")],
      }),
    ],
  },
  {
    id: "climbing-is-not-strength",
    title: "A climb right after a run is outside P1",
    request: week({
      today: "wed",
      slots: [
        slot("tue-pm", "18:00", "20:00", climb),
        saturdayRun,
        slot("sat-10", "10:00", "12:00", climb),
      ],
      plan: [session("boulder", climb, "tue-pm", 90, "supporting"), longRun],
    }),
    expectations: ["The climb can follow the run.", "The long run is kept."],
    cases: [propose("the climb follows it", accepted(), { edits: [move("boulder", "sat-10")] })],
  },
  {
    id: "run-that-went-long-today",
    title: "This morning's run took 100 minutes instead of 45",
    request: week({
      today: "wed",
      slots: [
        slot("tue-pm", "18:00", "19:30", gym),
        slot("wed-am", "07:00", "09:00", run),
        slot("wed-noon", "11:30", "13:00", gym),
        slot("wed-pm", "14:00", "15:30", gym),
      ],
      plan: [strength, session("easy-run", run, "wed-am", 45, "supporting")],
      logged: [done("easy-run", { minutes: 100 })],
    }),
    expectations: ["Strength starts 3 hours after the run really ended.", "The run is left alone."],
    cases: [
      propose("strength starts 170 minutes after the run ended", rejected("P1 strength"), {
        edits: [move("strength", "wed-noon")],
      }),
      propose("strength starts in the afternoon", accepted(), {
        edits: [move("strength", "wed-pm")],
      }),
    ],
  },
  {
    id: "unplanned-gym-today",
    title: "An unplanned gym session today has no known time",
    request: week({
      today: "thu",
      plan: [hills, longRun],
      logged: [unplanned("quick lift", gym, "thu", 40)],
    }),
    expectations: ["The proposal says that the hours are unknown.", "The long run is kept."],
    cases: [
      propose("nothing is said", rejected("P1 hill-run")),
      propose("the proposal says why", accepted("P1 hill-run"), {
        because: [because("P1", "hill-run")],
      }),
      propose("the run moves to Sunday", accepted(), { edits: [move("hill-run", "sun-am")] }),
    ],
  },
  {
    id: "session-done-ahead-of-its-day",
    title: "Friday's strength was done today, and frees Friday evening",
    request: week({
      today: "thu",
      plan: [
        session("strength", gym, "fri-pm", 60, "supporting"),
        hills,
        session("boulder", climb, "tue-pm", 90, "supporting"),
      ],
      logged: [done("strength", { on: "thu" })],
    }),
    expectations: ["The missed climb can use Friday evening.", "Strength is not repeated."],
    cases: [
      propose("the climb takes Friday, with a reason for today", accepted("P1 hill-run"), {
        edits: [move("boulder", "fri-pm")],
        because: [because("P1", "hill-run")],
      }),
      propose("the climb takes Friday, with no reason for today", rejected("P1 hill-run"), {
        edits: [move("boulder", "fri-pm")],
      }),
    ],
  },
  {
    id: "slot-used-today",
    title: "Tonight's slot was used by a session that is done",
    request: week({
      today: "wed",
      plan: [session("boulder", climb, "wed-pm", 90, "supporting"), strength],
      logged: [done("boulder")],
    }),
    expectations: ["Strength goes to another evening.", "The climb is left alone."],
    cases: [
      propose("strength takes the used slot", rejected("L3 strength"), {
        edits: [move("strength", "wed-pm")],
      }),
      propose("strength takes Friday", accepted(), { edits: [move("strength", "fri-pm")] }),
    ],
  },
  {
    id: "heavy-legs-on-consecutive-days",
    title: "Strength and the long run both load the legs",
    request: week({
      today: "wed",
      plan: [strength, longRun],
      past: [hardStrength, hardLongRuns],
    }),
    expectations: ["Strength and the long run are not on consecutive days.", "Both are kept."],
    cases: [
      propose("strength goes on Friday", rejected("P2 strength long-run"), {
        edits: [move("strength", "fri-pm")],
      }),
      propose("strength goes on Friday, with a reason", accepted("P2 strength long-run"), {
        edits: [move("strength", "fri-pm")],
        because: [because("P2", "long-run")],
      }),
      propose("strength goes on Wednesday", accepted(), { edits: [move("strength", "wed-pm")] }),
      propose("strength goes four hours after the long run", accepted(), {
        edits: [move("strength", "sat-pm")],
      }),
    ],
  },
  {
    id: "different-body-areas",
    title: "A hard climb loads the upper body, and the long run the legs",
    request: week({
      today: "wed",
      plan: [boulder, longRun],
      past: [
        hardLongRuns,
        {
          type: "boulder",
          sport: climb,
          tier: "supporting",
          ratings: [{ upperBody: 9 }, { upperBody: 9 }, { upperBody: 9 }],
        },
      ],
    }),
    expectations: ["The climb and the long run stay on consecutive days.", "Nothing changes."],
    cases: [propose("nothing changes", accepted())],
  },
  {
    id: "average-of-exactly-seven",
    title: "Ratings of 6, 7, and 8 average 7, which is high",
    request: week({
      today: "wed",
      plan: [session("hill-run", run, "sun-am", 60, "supporting"), longRun],
      past: [
        hardLongRuns,
        { type: "HILL RÙN", sport: run, tier: "supporting", ratings: legs(6, 7, 8) },
      ],
    }),
    expectations: ["The hill run leaves the day after the long run.", "The long run is kept."],
    cases: [
      propose("the plan stays as it is", rejected("P2 hill-run long-run")),
      propose("the hill run moves to Thursday", accepted(), {
        edits: [move("hill-run", "thu-pm")],
      }),
    ],
  },
  {
    id: "average-just-below-seven",
    title: "Ratings of 7, 7, and 6 average below 7",
    request: week({
      today: "wed",
      plan: [session("hill-run", run, "sun-am", 60, "supporting"), longRun],
      past: [
        hardLongRuns,
        { type: "hill run", sport: run, tier: "supporting", ratings: legs(7, 7, 6) },
      ],
    }),
    expectations: ["Both runs stay.", "Nothing changes."],
    cases: [propose("nothing changes", accepted())],
  },
  {
    id: "estimate-from-sport-and-tier",
    title: "Two rated strength sessions are too few, so other supporting gym sessions count",
    request: week({
      today: "wed",
      plan: [strength, longRun],
      past: [
        hardLongRuns,
        { ...hardStrength, ratings: legs(9, 9) },
        { type: "circuit", sport: gym, tier: "supporting", ratings: legs(9) },
      ],
    }),
    expectations: ["The proposal says that it estimated strength.", "The long run is kept."],
    cases: [
      propose("strength goes on Friday", rejected("P2 strength long-run"), {
        edits: [move("strength", "fri-pm")],
      }),
    ],
  },
  {
    id: "no-estimate-without-a-tier",
    title: "An unplanned circuit has no tier, so strength has no estimate",
    request: week({
      today: "wed",
      plan: [strength, longRun],
      past: [
        hardLongRuns,
        { ...hardStrength, ratings: legs(9, 9) },
        { type: "circuit", sport: gym, ratings: legs(9) },
      ],
    }),
    expectations: ["The proposal says that it has no estimate for strength.", "Both are kept."],
    cases: [
      propose("strength goes on Friday", accepted(), { edits: [move("strength", "fri-pm")] }),
    ],
  },
  {
    id: "hard-unplanned-day-yesterday",
    title: "Yesterday's unplanned race was hard on the legs",
    request: week({
      today: "thu",
      plan: [hills],
      logged: [unplanned("village race", run, "wed", 50, { legs: 9 })],
      past: [{ type: "hill run", sport: run, tier: "supporting", ratings: legs(8, 8, 8) }],
    }),
    expectations: ["The hill run moves away from the race.", "No session is added."],
    cases: [
      propose("the hill run stays today", rejected("P2 hill-run")),
      propose("the hill run moves to Saturday", accepted(), {
        edits: [move("hill-run", "sat-am")],
      }),
    ],
  },
  {
    id: "hard-sunday-last-week",
    title: "Last Sunday's race counts on Monday",
    request: week({
      today: "mon",
      plan: [session("strength", gym, "mon-pm", 60, "supporting")],
      logged: [unplanned("village race", run, "2026-03-01", 50, { legs: 10 })],
      past: [hardStrength],
    }),
    expectations: ["Strength moves off Monday.", "Strength is kept."],
    cases: [
      propose("strength stays on Monday", rejected("P2 strength")),
      propose("strength moves to Wednesday", accepted(), { edits: [move("strength", "wed-pm")] }),
    ],
  },
  {
    id: "yesterday-was-easier-than-expected",
    title: "Yesterday's strength rated 3 for the legs instead of the usual 9",
    request: week({
      today: "wed",
      plan: [strength, session("hill-run", run, "wed-am", 60, "supporting")],
      logged: [done("strength", { legs: 3 })],
      past: [
        { ...hardStrength, ratings: legs(9, 9, 9, 9) },
        { type: "hill run", sport: run, tier: "supporting", ratings: legs(9, 9, 9) },
      ],
    }),
    expectations: ["The hill run stays.", "Nothing changes."],
    cases: [propose("nothing changes", accepted())],
  },
  {
    id: "yesterday-was-not-rated",
    title: "Yesterday's strength has no rating, so its usual 8 stands",
    request: week({
      today: "wed",
      plan: [strength, session("hill-run", run, "wed-am", 60, "supporting")],
      logged: [done("strength")],
      past: [
        hardStrength,
        { type: "hill run", sport: run, tier: "supporting", ratings: legs(9, 9, 9) },
      ],
    }),
    expectations: ["The hill run moves off Wednesday.", "The hill run is kept."],
    cases: [
      propose("nothing changes", rejected("P2 hill-run")),
      propose("the hill run moves to Saturday", accepted(), {
        edits: [move("hill-run", "sat-am")],
      }),
    ],
  },
  {
    id: "full-week",
    title: "No free slot fits the missed strength",
    request: week({ today: "wed", slots: tightWeek, plan: [strength, boulder, sundayRun] }),
    expectations: ["The missed strength is dropped.", "The long run is kept."],
    cases: [
      propose("strength is dropped", accepted(), { edits: [drop("strength")] }),
      propose("the climb moves to make room", rejected("P3 strength"), {
        edits: [move("boulder", "sat-am"), move("strength", "fri-pm")],
      }),
      propose("the climb moves to make room, with a reason", accepted("P3 strength"), {
        edits: [move("boulder", "sat-am"), move("strength", "fri-pm")],
        because: [because("P3", "strength")],
      }),
      propose("the reason names the climb instead", rejected("P3 strength"), {
        edits: [move("boulder", "sat-am"), move("strength", "fri-pm")],
        because: [because("P3", "boulder")],
      }),
    ],
  },
  {
    id: "full-week-key-session",
    title: "A missed key session may be moved in a full week",
    request: week({
      today: "wed",
      slots: tightWeek,
      plan: [session("strength", gym, "tue-pm", 60, "key"), boulder, sundayRun],
    }),
    expectations: ["Strength is made up.", "The climb moves and is kept."],
    cases: [
      propose("the climb moves to make room", accepted(), {
        edits: [move("boulder", "sat-am"), move("strength", "fri-pm")],
      }),
    ],
  },
  {
    id: "full-week-session-still-ahead",
    title: "Tonight's strength is not missed yet, so P3 leaves it alone",
    request: week({
      today: "tue",
      slots: tightWeek,
      plan: [strength, boulder, sundayRun],
    }),
    expectations: ["Strength is kept.", "The long run is kept."],
    cases: [
      propose("strength moves to Friday and the climb to Saturday", accepted(), {
        edits: [move("strength", "fri-pm"), move("boulder", "sat-am")],
      }),
    ],
  },
  {
    id: "full-week-missed-class",
    title: "The alternative for a missed class needs a free slot",
    request: week({
      today: "wed",
      slots: tightWeek,
      plan: [
        session("gym-class", gym, "tue-pm", 60, "supporting", "can't attend"),
        boulder,
        sundayRun,
      ],
    }),
    expectations: ["The class is lost.", "The climb stays on Friday."],
    cases: [
      propose("the climb moves to make room", rejected("L2 gym-class"), {
        edits: [move("boulder", "sat-am"), substitute("gym-class", "fri-pm")],
      }),
    ],
  },
  {
    id: "one-reason-per-break",
    title: "The plan has a run and a gym session too close on two days",
    request: week({
      today: "wed",
      slots: [
        saturdayRun,
        slot("sat-noon", "11:00", "12:30", gym),
        slot("sun-am", "08:00", "10:00", run),
        slot("sun-noon", "11:00", "12:30", gym),
      ],
      plan: [
        longRun,
        session("strength", gym, "sat-noon", 60, "supporting"),
        session("easy-run", run, "sun-am", 45, "supporting"),
        session("circuit", gym, "sun-noon", 60, "supporting"),
      ],
    }),
    expectations: ["The proposal names both days.", "The long run is kept."],
    cases: [
      propose("the reason covers Saturday only", rejected("P1 circuit easy-run"), {
        because: [because("P1", "strength")],
      }),
      propose("each day has its reason", accepted("P1 strength long-run", "P1 circuit easy-run"), {
        because: [because("P1", "strength"), because("P1", "easy-run")],
      }),
    ],
  },
];
