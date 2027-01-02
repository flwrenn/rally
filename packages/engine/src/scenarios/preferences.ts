import {
  accepted,
  because,
  blocked,
  climb,
  done,
  drop,
  first,
  gym,
  move,
  NIGHTS,
  named,
  propose,
  rejected,
  run,
  type Scenario,
  session,
  skip,
  unplanned,
  week,
} from "./build.ts";

const lift = session("lift", gym, "sat 09:00", 60, "supporting");
const jog = session("jog", run, "fri", 60, "supporting");
const hard = (legs: number, count = 3) => Array.from({ length: count }, () => ({ legs }));
/** Saturday and Sunday are open for two hours each. */
const shortWeekend = [
  ...NIGHTS,
  blocked("sat 08:00-22:00"),
  blocked("sun 08:00-22:00"),
  blocked("fri"),
];

export const PREFERENCE_SCENARIOS: readonly Scenario[] = [
  {
    id: "three-hours-between",
    title: "Strength ends on Saturday at 10:00, and the run joins it",
    request: week({ today: "thu", plan: [lift, jog] }),
    expectations: ["The run starts at 13:00 or later.", "A longer gap is as good."],
    cases: [
      propose("three hours are enough", accepted(), { edits: [move("jog", "sat 13:00")] }),
      propose("a minute less is not", rejected("P1 lift jog"), {
        edits: [move("jog", "sat 12:59")],
      }),
      propose("nine hours are fine, because there is no maximum", accepted(), {
        edits: [move("jog", "sat 19:00")],
      }),
      propose("a shorter gap with a reason", accepted("P1 lift jog"), {
        edits: [move("jog", "sat 10:00")],
        because: [because("P1 lift jog")],
      }),
      propose("the run goes first and ends too late", rejected("P1 lift jog"), {
        edits: [move("jog", "sat 07:00")],
      }),
      propose("without a time for the run, nobody knows the hours", accepted(), {
        edits: [move("jog", "sat")],
      }),
    ],
  },
  {
    id: "climbing-has-no-hours-to-keep",
    title: "Climbing right after strength",
    request: week({ today: "thu", plan: [lift, session("boulder", climb, "fri", 60, "key")] }),
    expectations: ["Climbing may follow strength directly.", "No reason is asked for."],
    cases: [
      propose("it starts when strength ends", accepted(), {
        edits: [move("boulder", "sat 10:00")],
      }),
    ],
  },
  {
    id: "key-run-goes-first",
    title: "The run is key and strength is supporting",
    request: week({
      today: "thu",
      plan: [
        session("lift", gym, "sat 14:00", 60, "supporting"),
        session("long-run", run, "fri", 120, "key"),
      ],
      note: "Gym first on Saturday",
    }),
    expectations: ["The run goes first.", "The note may ask for the other order."],
    cases: [
      propose("the run goes first", accepted(), { edits: [move("long-run", "sat 09:00")] }),
      propose("strength goes first", rejected("P1 lift long-run"), {
        edits: [move("long-run", "sat 18:00")],
      }),
      propose("the note asks for strength first", accepted(), {
        assume: [first("strength", "sat")],
        edits: [move("long-run", "sat 18:00")],
      }),
      propose("then the run may not go first", rejected("P1 lift long-run"), {
        assume: [first("strength", "sat")],
        edits: [move("long-run", "sat 09:00")],
      }),
      propose("an order for another day changes nothing", rejected("P1 lift long-run"), {
        assume: [first("strength", "sun")],
        edits: [move("long-run", "sat 18:00")],
      }),
      propose("two orders cannot both hold", rejected("P1 lift long-run"), {
        assume: [first("strength", "sat"), first("endurance", "sat")],
        edits: [move("long-run", "sat 09:00")],
      }),
    ],
  },
  {
    id: "equal-tiers-any-order",
    title: "Strength and the run are both supporting, so either may go first",
    request: week({
      today: "thu",
      plan: [session("lift", gym, "sat 14:00", 60, "supporting"), jog],
    }),
    expectations: ["The run goes before or after strength.", "The hours still count."],
    cases: [
      propose("the run goes first", accepted(), { edits: [move("jog", "sat 10:00")] }),
      propose("the run goes last", accepted(), { edits: [move("jog", "sat 18:00")] }),
    ],
  },
  {
    id: "higher-tier-goes-first",
    title: "The run is supporting and strength is optional",
    request: week({ today: "thu", plan: [session("lift", gym, "sat 14:00", 60, "optional"), jog] }),
    expectations: ["The run goes first.", "The hours still count."],
    cases: [
      propose("the higher tier goes first", accepted(), { edits: [move("jog", "sat 10:00")] }),
      propose("the higher tier goes last", rejected("P1 lift jog"), {
        edits: [move("jog", "sat 18:00")],
      }),
    ],
  },
  {
    id: "strength-done-this-morning",
    title: "This morning's strength is done and took two hours",
    request: week({ today: "sat", plan: [lift, jog], logged: [done("lift", { minutes: 120 })] }),
    expectations: ["The run starts at 14:00 or later.", "Strength is not touched."],
    cases: [
      propose("three hours after it ended", accepted(), { edits: [move("jog", "sat 14:00")] }),
      propose("three hours after it was planned to end", rejected("P1 jog"), {
        edits: [move("jog", "sat 13:00")],
      }),
    ],
  },
  {
    id: "unplanned-strength-today",
    title: "An unplanned gym session today has no known hours",
    request: week({
      today: "sat",
      plan: [jog],
      logged: [unplanned("lift", gym, "sat", 60)],
    }),
    expectations: ["The run may go to any open hour.", "The 3 hours stay a tip."],
    cases: [propose("the run goes to noon", accepted(), { edits: [move("jog", "sat 12:00")] })],
  },
  {
    id: "two-hard-days",
    title: "The user planned two hard runs in a row",
    request: week({
      today: "wed",
      plan: [
        session("tempo-run", run, "fri", 60, "key"),
        session("long-run", run, "sat", 120, "key"),
        session("boulder", climb, "thu", 60, "supporting"),
      ],
      past: [
        { type: "tempo run", sport: run, tier: "key", ratings: hard(8) },
        { type: "long run", sport: run, tier: "key", ratings: hard(7) },
      ],
    }),
    expectations: ["The two runs get a day between them.", "Or the proposal says why not."],
    cases: [
      propose("nothing changes and nothing is said", rejected("P2 tempo-run long-run")),
      propose("nothing changes, with a reason", accepted("P2 tempo-run long-run"), {
        because: [because("P2 tempo-run long-run")],
      }),
      propose("the long run moves to Sunday", accepted(), { edits: [move("long-run", "sun")] }),
      propose("both move to the same day", accepted(), { edits: [move("long-run", "fri")] }),
      propose("the reason is for another rule", rejected("P2 tempo-run long-run"), {
        because: [because("P1 tempo-run long-run")],
      }),
      propose("the reason names one of the two", rejected("P2 tempo-run long-run"), {
        because: [because("P2 tempo-run"), because("P2 long-run")],
      }),
      propose("the reason names a third session too", rejected("P2 tempo-run long-run"), {
        because: [because("P2 tempo-run long-run boulder")],
      }),
      propose("the reason names the two the other way round", accepted("P2 tempo-run long-run"), {
        because: [because("P2 long-run tempo-run")],
      }),
      propose("the reason names another session", rejected("P2 tempo-run long-run"), {
        because: [because("P2 tempo-run boulder")],
      }),
      propose("the reason is blank", rejected("P2 tempo-run long-run"), {
        because: [because("P2 tempo-run long-run", " \n")],
      }),
    ],
  },
  {
    id: "three-hard-days",
    title: "Three hard runs in a row are two breaks",
    request: week({
      today: "wed",
      plan: [
        session("hill-run", run, "thu", 60, "supporting"),
        session("tempo-run", run, "fri", 60, "key"),
        session("long-run", run, "sat", 120, "key"),
      ],
      past: [
        { type: "hill run", sport: run, tier: "supporting", ratings: hard(9) },
        { type: "tempo run", sport: run, tier: "key", ratings: hard(8) },
        { type: "long run", sport: run, tier: "key", ratings: hard(7) },
      ],
    }),
    expectations: ["Each pair gets its own reason.", "Or a run moves."],
    cases: [
      propose("a reason for the first pair only", rejected("P2 tempo-run long-run"), {
        because: [because("P2 hill-run tempo-run")],
      }),
      propose(
        "one reason that names the run in the middle",
        rejected("P2 hill-run tempo-run", "P2 tempo-run long-run"),
        { because: [because("P2 tempo-run", "All three have to stay together.")] },
      ),
      propose("a reason for each", accepted("P2 hill-run tempo-run", "P2 tempo-run long-run"), {
        because: [because("P2 hill-run tempo-run"), because("P2 tempo-run long-run")],
      }),
    ],
  },
  {
    id: "hard-run-last-sunday",
    title: "An unplanned hard run last Sunday comes before Monday's hard one",
    request: week({
      today: "mon",
      plan: [session("tempo-run", run, "mon", 60, "key")],
      logged: [unplanned("trail race", run, "last-sun", 90, { legs: 9 })],
      past: [{ type: "tempo run", sport: run, tier: "key", ratings: hard(8) }],
    }),
    expectations: ["The tempo run moves by a day or more.", "Or the proposal says why not."],
    cases: [
      propose("it stays", rejected("P2 tempo-run")),
      propose("it moves to Tuesday", accepted(), { edits: [move("tempo-run", "tue")] }),
    ],
  },
  {
    id: "hard-run-next-monday",
    title: "Next week starts with a hard run",
    request: week({
      today: "fri",
      plan: [session("long-run", run, "sat", 120, "key")],
      next: [
        session("intervals", run, "next-mon", 60, "key"),
        session("hill-run", run, "next-tue", 60, "key"),
      ],
      past: [{ type: "long run", sport: run, tier: "key", ratings: hard(8) }],
    }),
    expectations: ["The long run stays on Saturday.", "Next week does not change."],
    cases: [
      propose("it stays, with a day between", accepted()),
      propose("it moves next to Monday", rejected("P2 long-run"), {
        edits: [move("long-run", "sun")],
      }),
      propose("a session of next week is moved", rejected("L1 intervals"), {
        edits: [move("intervals", "sun")],
      }),
    ],
  },
  {
    id: "too-few-ratings",
    title: "Two ratings of the type are too few, and the tier has three",
    request: week({
      today: "wed",
      plan: [
        session("tempo-run", run, "fri", 60, "key"),
        session("new-run", run, "sat", 60, "supporting"),
      ],
      past: [
        { type: "tempo run", sport: run, tier: "key", ratings: hard(9, 2) },
        { type: "race", sport: run, tier: "key", ratings: hard(6, 1) },
        { type: "hill run", sport: run, tier: "optional", ratings: hard(9) },
      ],
    }),
    expectations: ["The tempo run counts as hard.", "The new run has no estimate."],
    cases: [propose("nothing changes", accepted())],
  },
  {
    id: "average-just-below",
    title: "Ratings of 7, 7, and 6 average less than 7",
    request: week({
      today: "wed",
      plan: [
        session("séance-tempo", run, "fri", 60, "key"),
        session("long-run", run, "sat", 120, "key"),
      ],
      past: [
        { type: "SEANCE TEMPO", sport: run, tier: "key", ratings: [...hard(7, 2), ...hard(6, 1)] },
        { type: "long run", sport: run, tier: "key", ratings: hard(9) },
      ],
    }),
    expectations: ["The two runs may stay in a row.", "The spelling of the type does not matter."],
    cases: [propose("nothing changes", accepted())],
  },
  {
    id: "different-body-areas",
    title: "Hard for the legs and then hard for the upper body",
    request: week({
      today: "wed",
      plan: [
        session("long-run", run, "sat", 120, "key"),
        session("board", climb, "sun", 90, "key"),
        session("hike", named("hiking"), "fri", 90, "optional"),
      ],
      past: [
        { type: "long run", sport: run, tier: "key", ratings: hard(9) },
        {
          type: "board",
          sport: climb,
          tier: "key",
          ratings: hard(2).map(({ legs }) => ({ legs, upperBody: 9 })),
        },
        { type: "hike", sport: named("Hiking"), tier: "optional", ratings: hard(8) },
      ],
    }),
    expectations: ["The long run and the board stay in a row.", "The hike moves or is dropped."],
    cases: [
      propose("the hike before the long run", rejected("P2 hike long-run")),
      propose("the hike is dropped", accepted(), { edits: [drop("hike")] }),
    ],
  },
  {
    id: "no-room-left",
    title: "Strength was missed, and the weekend is two hours a day",
    request: week({
      today: "fri",
      blocked: shortWeekend,
      plan: [
        session("strength", gym, "tue", 60, "supporting"),
        session("tempo-run", run, "wed", 60, "key"),
        session("long-run", run, "sat", 120, "key"),
        session("easy-run", run, "sun", 61, "supporting"),
      ],
    }),
    expectations: ["Strength is dropped.", "No other session is dropped to make room."],
    cases: [
      propose("strength is dropped", accepted(), { edits: [drop("strength")] }),
      propose("the easy run is dropped for it", rejected("P3 strength"), {
        edits: [drop("easy-run"), move("strength", "sun")],
      }),
      propose("the same, with a reason", accepted("P3 strength"), {
        edits: [drop("easy-run"), move("strength", "sun")],
        because: [because("P3 strength")],
      }),
      propose("a missed key run may take the place", accepted(), {
        edits: [drop("easy-run"), move("tempo-run", "sun")],
      }),
      propose("both squeeze into Sunday", rejected("L3 strength", "L3 easy-run"), {
        edits: [move("strength", "sun")],
      }),
    ],
  },
  {
    id: "room-for-one-more",
    title: "Sunday has exactly an hour left",
    request: week({
      today: "fri",
      blocked: shortWeekend,
      plan: [
        session("strength", gym, "tue", 60, "supporting"),
        session("long-run", run, "sat", 120, "key"),
        session("easy-run", run, "sun", 60, "supporting"),
      ],
    }),
    expectations: ["Strength takes the hour.", "The easy run stays."],
    cases: [
      propose("strength takes it", accepted(), { edits: [move("strength", "sun")] }),
      propose("the week was not full, so any place will do", accepted(), {
        edits: [drop("easy-run"), move("strength", "sun")],
      }),
    ],
  },
  {
    id: "skipped-in-a-full-week",
    title: "The user skipped today's session, and the rest of the week is full",
    request: week({
      today: "sat",
      blocked: shortWeekend,
      plan: [
        session("strength", gym, "sat", 60, "optional"),
        session("mobility", gym, "sat", 60, "optional"),
        session("easy-run", run, "sun", 120, "supporting"),
      ],
      note: "Skipped the gym this morning",
    }),
    expectations: ["The skipped session moves to later today or is dropped.", "The run stays."],
    cases: [
      propose("it still fits today", accepted(), {
        assume: [skip("strength")],
        edits: [move("strength", "sat")],
      }),
      propose("both were skipped, and one of them comes back", accepted(), {
        assume: [skip("strength"), skip("mobility")],
        edits: [move("mobility", "sat")],
      }),
    ],
  },
];
