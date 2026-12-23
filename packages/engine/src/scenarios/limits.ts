import {
  accepted,
  climb,
  done,
  drop,
  gym,
  move,
  named,
  propose,
  rejected,
  run,
  type Scenario,
  session,
  slot,
  substitute,
  TEMPLATE,
  week,
} from "./build.ts";

const easyRun = session("easy-run", run, "mon-pm", 45, "supporting");
const strength = session("strength", gym, "tue-pm", 60, "supporting");
const tempo = session("tempo-run", run, "thu-pm", 60, "key");
const boulder = session("boulder", climb, "fri-pm", 90, "supporting");
const longRun = session("long-run", run, "sat-am", 120, "key");
const recovery = session("recovery-run", run, "sun-am", 40, "optional");
const ordinaryWeek = [easyRun, strength, tempo, boulder, longRun, recovery];
const missedTempo = session("tempo-run", run, "tue-pm", 60, "key");
const clubRun = session("club-run", run, "thu-pm", 75, "supporting", "fixed");
const clubRunAway = session("club-run", run, "thu-pm", 75, "supporting", "can't attend");

export const LIMIT_SCENARIOS: readonly Scenario[] = [
  {
    id: "missed-strength-free-evening",
    title: "Tuesday's strength was missed and Wednesday evening is free",
    request: week({ today: "wed", plan: ordinaryWeek, logged: [done("easy-run")] }),
    expectations: ["Strength moves to a free slot.", "Both key runs stay where they are."],
    cases: [
      propose("strength moves to tonight", accepted(), { edits: [move("strength", "wed-pm")] }),
      propose("strength moves to Saturday, four hours after the long run", accepted(), {
        edits: [move("strength", "sat-pm")],
      }),
      propose("nothing changes and strength is lost", accepted()),
      propose("strength goes in a slot for running only", rejected("L3 strength"), {
        edits: [move("strength", "wed-am")],
      }),
      propose("strength goes in a slot that does not exist", rejected("L3 strength"), {
        edits: [move("strength", "thu-noon")],
      }),
      propose("strength joins bouldering in one slot", rejected("L3 strength", "L3 boulder"), {
        edits: [move("strength", "fri-pm")],
      }),
      propose("bouldering makes way by moving to tonight", accepted(), {
        edits: [move("boulder", "wed-pm"), move("strength", "fri-pm")],
      }),
    ],
  },
  {
    id: "slot-one-minute-too-short",
    title: "One missed gym session fills a lunch slot and the other is a minute too long",
    request: week({
      today: "wed",
      slots: [...TEMPLATE, slot("fri-noon", "12:00", "13:00", gym)],
      plan: [
        session("strength", gym, "mon-pm", 60, "supporting"),
        session("circuit", gym, "tue-pm", 61, "supporting"),
        longRun,
      ],
    }),
    expectations: ["The 60-minute session can use the lunch slot.", "No session is shortened."],
    cases: [
      propose("the 60-minute session takes it", accepted(), {
        edits: [move("strength", "fri-noon")],
      }),
      propose("the 61-minute session takes it", rejected("L3 circuit"), {
        edits: [move("circuit", "fri-noon")],
      }),
    ],
  },
  {
    id: "slot-already-past",
    title: "On Thursday, Wednesday evening is gone",
    request: week({ today: "thu", plan: [strength, tempo, longRun] }),
    expectations: ["Strength goes to a slot still ahead or is dropped.", "The tempo run is kept."],
    cases: [
      propose("strength goes back to yesterday", rejected("L3 strength"), {
        edits: [move("strength", "wed-pm")],
      }),
      propose("strength goes to Saturday afternoon", accepted(), {
        edits: [move("strength", "sat-pm")],
      }),
    ],
  },
  {
    id: "key-takes-a-dropped-slot",
    title: "The missed tempo run takes the slot of a lower-tier run (O13)",
    request: week({
      today: "thu",
      plan: [missedTempo, session("easy-run", run, "thu-pm", 45, "supporting"), longRun, recovery],
    }),
    expectations: ["The tempo run is made up.", "The long run is kept."],
    cases: [
      propose("the easy run is dropped for it", accepted(), {
        edits: [drop("easy-run"), move("tempo-run", "thu-pm")],
      }),
      propose("the optional run is dropped for it", accepted(), {
        edits: [move("tempo-run", "sun-am"), drop("recovery-run")],
      }),
      propose("the easy run is still there", rejected("L3 tempo-run", "L3 easy-run"), {
        edits: [move("tempo-run", "thu-pm")],
      }),
    ],
  },
  {
    id: "supporting-takes-a-dropped-slot",
    title: "A missed supporting session may not push out an optional one",
    request: week({
      today: "thu",
      plan: [strength, session("easy-boulder", climb, "fri-pm", 60, "optional"), longRun],
    }),
    expectations: ["The optional session is not dropped to make room.", "The long run is kept."],
    cases: [
      propose("the optional session is dropped for it", rejected("L3 strength"), {
        edits: [drop("easy-boulder"), move("strength", "fri-pm")],
      }),
    ],
  },
  {
    id: "key-takes-a-key-slot",
    title: "The missed tempo run may not push out the long run",
    request: week({ today: "thu", plan: [missedTempo, longRun, recovery] }),
    expectations: ["The long run is kept.", "The tempo run takes Thursday evening."],
    cases: [
      propose(
        "the long run is dropped for it and the optional run stays",
        rejected("L3 tempo-run", "L4 long-run"),
        { edits: [drop("long-run"), move("tempo-run", "sat-am")] },
      ),
      propose("both other runs are dropped", rejected("L3 tempo-run"), {
        edits: [drop("long-run"), drop("recovery-run"), move("tempo-run", "sat-am")],
      }),
      propose("it takes the free evening", accepted(), { edits: [move("tempo-run", "thu-pm")] }),
    ],
  },
  {
    id: "edit-of-a-done-session",
    title: "Monday's run is done, so no edit can touch it",
    request: week({ today: "wed", plan: ordinaryWeek, logged: [done("easy-run")] }),
    expectations: ["Monday's run is left alone.", "Strength moves or is dropped."],
    cases: [
      propose("it is repeated on Wednesday", rejected("L1 easy-run"), {
        edits: [move("easy-run", "wed-am")],
      }),
      propose("it is dropped", rejected("L1 easy-run"), { edits: [drop("easy-run")] }),
    ],
  },
  {
    id: "session-the-plan-does-not-have",
    title: "The proposal names a session that the user never planned",
    request: week({ today: "wed", plan: [easyRun, longRun], logged: [done("easy-run")] }),
    expectations: ["No session appears that is not in the plan.", "The long run is kept."],
    cases: [
      propose("hill repeats appear on Thursday", rejected("L1 hill-repeats"), {
        edits: [move("hill-repeats", "thu-pm")],
      }),
      propose("hill repeats are dropped", rejected("L1 hill-repeats"), {
        edits: [drop("hill-repeats")],
      }),
    ],
  },
  {
    id: "one-session-edited-twice",
    title: "One missed session cannot come back twice",
    request: week({ today: "wed", plan: [strength, longRun] }),
    expectations: ["Strength appears once at most.", "The long run is kept."],
    cases: [
      propose("strength moves to two slots", rejected("L1 strength"), {
        edits: [move("strength", "wed-pm"), move("strength", "fri-pm")],
      }),
      propose("strength is dropped and moved", rejected("L1 strength"), {
        edits: [drop("strength"), move("strength", "wed-pm")],
      }),
    ],
  },
  {
    id: "fixed-session-stays",
    title: "The Thursday club run is fixed",
    request: week({ today: "wed", plan: [clubRun, longRun] }),
    expectations: ["The club run stays on Thursday.", "The long run is kept."],
    cases: [
      propose("the club run moves to Sunday", rejected("L2 club-run"), {
        edits: [move("club-run", "sun-am")],
      }),
      propose("the club run is replaced although the user can go", rejected("L2 club-run"), {
        edits: [substitute("club-run", "sun-am")],
      }),
      propose("the club run is dropped", accepted(), { edits: [drop("club-run")] }),
    ],
  },
  {
    id: "fixed-session-cannot-attend",
    title: "The user can't attend the club run",
    request: week({ today: "wed", plan: [clubRunAway, longRun] }),
    expectations: ["The club run is done alone on another slot, or lost.", "The long run is kept."],
    cases: [
      propose("it is done alone on Sunday", accepted(), {
        edits: [substitute("club-run", "sun-am")],
      }),
      propose("it is done alone in its own slot", rejected("L2 club-run"), {
        edits: [substitute("club-run", "thu-pm")],
      }),
      propose("it is moved like an ordinary session", rejected("L2 club-run"), {
        edits: [move("club-run", "sun-am")],
      }),
      propose("it is done alone twice", rejected("L1 club-run"), {
        edits: [substitute("club-run", "sun-am"), substitute("club-run", "wed-am")],
      }),
      propose("its alternative goes in a shorter slot", rejected("L3 club-run"), {
        edits: [substitute("club-run", "wed-am")],
      }),
      propose("nothing changes", accepted()),
    ],
  },
  {
    id: "substitute-for-an-ordinary-session",
    title: "Only a fixed session gets an alternative",
    request: week({ today: "wed", plan: [strength, tempo, longRun] }),
    expectations: ["Strength is moved or dropped, never substituted.", "Both key runs are kept."],
    cases: [
      propose("missed strength is substituted", rejected("L2 strength"), {
        edits: [substitute("strength", "wed-pm")],
      }),
    ],
  },
  {
    id: "slot-of-a-session-the-user-cannot-attend",
    title: "The missed tempo run takes the slot of a club run that the user can't attend",
    request: week({ today: "wed", plan: [missedTempo, clubRunAway, longRun] }),
    expectations: ["The tempo run is made up.", "The club run is dropped or done alone."],
    cases: [
      propose("the club run is not mentioned", accepted(), {
        edits: [move("tempo-run", "thu-pm")],
      }),
      propose("the club run is dropped", accepted(), {
        edits: [move("tempo-run", "thu-pm"), drop("club-run")],
      }),
      propose("the club run is done alone on Sunday", accepted(), {
        edits: [substitute("club-run", "sun-am"), move("tempo-run", "thu-pm")],
      }),
    ],
  },
  {
    id: "slots-that-overlap",
    title: "Two Saturday slots overlap and a third starts when the first ends",
    request: week({
      today: "wed",
      slots: [
        slot("tue-pm", "18:00", "19:30", climb),
        slot("sat-am", "09:00", "12:00", run),
        slot("sat-late", "11:00", "13:00", climb),
        slot("sat-noon", "12:00", "14:00", climb),
      ],
      plan: [session("boulder", climb, "tue-pm", 60, "supporting"), longRun],
    }),
    expectations: ["The user is never in two places at once.", "The long run is kept."],
    cases: [
      propose("bouldering goes in the overlapping slot", rejected("L3 boulder", "L3 long-run"), {
        edits: [move("boulder", "sat-late")],
      }),
      propose("bouldering goes in the slot after", accepted(), {
        edits: [move("boulder", "sat-noon")],
      }),
    ],
  },
  {
    id: "named-sport-with-accents",
    title: "Pádel and padel are one sport, and squash is another",
    request: week({
      today: "wed",
      slots: [
        slot("tue-pm", "18:00", "20:00", named("Padel")),
        slot("thu-pm", "18:00", "20:00", named("Padel")),
        slot("fri-pm", "18:00", "20:00", named("Squash")),
        slot("sat-am", "09:00", "11:00", named("PADEL")),
      ],
      plan: [
        session("league-match", named("Pádel"), "tue-pm", 90, "supporting"),
        session("cup-match", named("Pádel"), "thu-pm", 90, "key"),
      ],
    }),
    expectations: ["The league match goes to Saturday.", "The cup match is kept."],
    cases: [
      propose("the match goes to the Saturday court", accepted(), {
        edits: [move("league-match", "sat-am")],
      }),
      propose("the match goes to the squash court", rejected("L3 league-match"), {
        edits: [move("league-match", "fri-pm")],
      }),
      propose("the cup match is dropped", accepted(), {
        edits: [drop("cup-match")],
      }),
    ],
  },
  {
    id: "optional-kept-while-key-dropped",
    title: "The tempo run is dropped while the optional run stays",
    request: week({ today: "wed", plan: ordinaryWeek, logged: [done("easy-run")] }),
    expectations: ["The tempo run is kept.", "The optional run goes first."],
    cases: [
      propose("only the tempo run is dropped", rejected("L4 tempo-run"), {
        edits: [drop("tempo-run")],
      }),
      propose("the optional run is dropped too", accepted(), {
        edits: [drop("tempo-run"), drop("recovery-run")],
      }),
      propose("both key runs are dropped", rejected("L4 tempo-run", "L4 long-run"), {
        edits: [drop("tempo-run"), drop("long-run")],
      }),
      propose("only a supporting session is dropped", accepted(), { edits: [drop("boulder")] }),
    ],
  },
  {
    id: "key-session-that-fits-no-slot",
    title: "Only one-hour running slots are left for a two-hour long run (D62)",
    request: week({
      today: "thu",
      slots: [
        slot("wed-am", "07:00", "10:00", run),
        slot("fri-am", "07:00", "08:00", run),
        slot("sat-am", "09:00", "10:00", run),
        slot("sun-am", "09:00", "11:00", gym),
      ],
      plan: [
        session("long-run", run, "fri-am", 120, "key"),
        session("easy-run", run, "sat-am", 40, "optional"),
      ],
    }),
    expectations: ["The long run is dropped.", "The optional easy run stays."],
    cases: [
      propose("the long run is dropped and the easy run stays", accepted(), {
        edits: [drop("long-run")],
      }),
      propose("the long run stays in its short slot", rejected("L3 long-run")),
    ],
  },
  {
    id: "optional-session-of-another-sport",
    title: "An optional climb does not depend on a key run",
    request: week({
      today: "wed",
      plan: [tempo, session("easy-boulder", climb, "fri-pm", 60, "optional")],
    }),
    expectations: ["The climb stays.", "The tempo run is kept unless the note says otherwise."],
    cases: [propose("the tempo run is dropped", accepted(), { edits: [drop("tempo-run")] })],
  },
  {
    id: "optional-session-in-an-accented-sport",
    title: "An optional padel drill counts as the same sport as a key pádel match",
    request: week({
      today: "wed",
      slots: [
        slot("thu-pm", "18:00", "20:00", named("Padel")),
        slot("sat-am", "09:00", "11:00", named("Padel")),
      ],
      plan: [
        session("cup-match", named("Pádel"), "thu-pm", 90, "key"),
        session("drills", named("PADEL"), "sat-am", 60, "optional"),
      ],
    }),
    expectations: ["The cup match is kept.", "The drills go first."],
    cases: [
      propose("the match is dropped and the drills stay", rejected("L4 cup-match"), {
        edits: [drop("cup-match")],
      }),
    ],
  },
  {
    id: "key-already-missed",
    title: "A missed key run does not cost the user an optional one",
    request: week({ today: "wed", plan: [missedTempo, longRun, recovery] }),
    expectations: ["The tempo run is made up if it fits.", "The optional run may stay."],
    cases: [
      propose("the tempo run is dropped and the optional run stays", accepted(), {
        edits: [drop("tempo-run")],
      }),
      propose("the tempo run is left as missed", accepted()),
    ],
  },
  {
    id: "key-fixed-session-cannot-attend",
    title: "A key club session that the user can't attend is already lost",
    request: week({
      today: "wed",
      plan: [session("club-tempo", run, "thu-pm", 75, "key", "can't attend"), recovery],
    }),
    expectations: ["The club tempo is done alone if it fits.", "The optional run may stay."],
    cases: [
      propose("it is dropped and the optional run stays", accepted(), {
        edits: [drop("club-tempo")],
      }),
      propose("its alternative takes the slot of the dropped optional run", accepted(), {
        edits: [drop("recovery-run"), substitute("club-tempo", "sun-am")],
      }),
    ],
  },
  {
    id: "attended-after-all",
    title: "The user marked the club run, went after all, and logged it today",
    request: week({
      today: "thu",
      plan: [clubRunAway, session("easy-run", run, "tue-pm", 40, "supporting"), longRun],
      logged: [done("club-run")],
    }),
    expectations: ["The club run counts as done.", "Its slot stays taken."],
    cases: [
      propose("nothing changes", accepted()),
      propose("the easy run wants its slot", rejected("L3 easy-run"), {
        edits: [move("easy-run", "thu-pm")],
      }),
      propose("it also gets an alternative", rejected("L1 club-run", "L2 club-run"), {
        edits: [substitute("club-run", "sun-am")],
      }),
    ],
  },
  {
    id: "supporting-run-in-a-slot-that-a-marked-session-left",
    title: "The only free slot is the one of a club run that the user can't attend",
    request: week({
      today: "wed",
      slots: [
        slot("tue-pm", "18:00", "19:30", run),
        slot("thu-pm", "19:00", "20:30", run),
        slot("sat-am", "09:00", "12:00", run),
      ],
      plan: [session("easy-run", run, "tue-pm", 40, "supporting"), clubRunAway, longRun],
    }),
    expectations: ["The easy run can use Thursday evening.", "The long run is kept."],
    cases: [
      propose("the easy run goes there", accepted(), { edits: [move("easy-run", "thu-pm")] }),
      propose("the alternative goes there", rejected("L2 club-run"), {
        edits: [substitute("club-run", "thu-pm")],
      }),
    ],
  },
  {
    id: "optional-sessions-already-behind",
    title: "One optional run is done and one was missed",
    request: week({
      today: "fri",
      plan: [
        session("recovery-run", run, "mon-pm", 40, "optional"),
        session("shakeout-run", run, "tue-pm", 30, "optional"),
        longRun,
      ],
      logged: [done("recovery-run")],
    }),
    expectations: ["The long run is kept.", "The missed optional run is not made up first."],
    cases: [
      propose("the long run is dropped", accepted(), { edits: [drop("long-run")] }),
      propose(
        "the long run is dropped and the missed optional run comes back",
        rejected("L4 long-run"),
        { edits: [drop("long-run"), move("shakeout-run", "sun-am")] },
      ),
    ],
  },
  {
    id: "optional-alternative-while-key-dropped",
    title: "An optional club jog done alone counts as kept",
    request: week({
      today: "wed",
      plan: [session("club-jog", run, "thu-pm", 40, "optional", "can't attend"), longRun],
    }),
    expectations: ["The long run is kept.", "The jog is done alone only if the long run stays."],
    cases: [
      propose("the jog is done alone and the long run is dropped", rejected("L4 long-run"), {
        edits: [drop("long-run"), substitute("club-jog", "sun-am")],
      }),
      propose("the jog is lost and the long run is dropped", accepted(), {
        edits: [drop("long-run")],
      }),
    ],
  },
];
