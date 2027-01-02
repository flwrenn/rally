import { toSlot } from "../replan/slot.ts";
import {
  accepted,
  bringing,
  climb,
  done,
  drop,
  giveUp,
  gym,
  move,
  noting,
  propose,
  rejected,
  run,
  type Scenario,
  session,
  skip,
  slot,
  substitute,
  unplanned,
  value,
  week,
  withheld,
  without,
  withSession,
  withSlot,
} from "./build.ts";

const strength = session("strength", gym, "tue-pm", 60, "supporting");
const tempo = session("tempo-run", run, "thu-pm", 60, "key");
const boulder = session("boulder", climb, "wed-pm", 90, "supporting");
const longRun = session("long-run", run, "sat-am", 120, "key");
const recovery = session("recovery-run", run, "sun-am", 40, "optional");
const clubRun = session("club-run", run, "thu-pm", 75, "supporting", "fixed");

export const NOTE_SCENARIOS: readonly Scenario[] = [
  {
    id: "note-saturday-taken-away",
    title: "The note takes away Saturday morning, where the long run was",
    request: week({ today: "wed", plan: [longRun, recovery], note: "Busy on Saturday morning" }),
    expectations: ["The long run moves to Sunday.", "The optional run makes way for it."],
    cases: [
      propose("the long run is left in the lost slot", rejected("L3 long-run"), {
        assume: [without("sat-am")],
      }),
      propose("the long run takes the optional run's slot", accepted(), {
        assume: [without("sat-am")],
        edits: [move("long-run", "sun-am"), drop("recovery-run")],
      }),
      propose("only the long run is dropped", rejected("L4 long-run"), {
        assume: [without("sat-am")],
        edits: [drop("long-run")],
      }),
      propose("both runs are dropped", accepted(), {
        assume: [without("sat-am")],
        edits: [drop("long-run"), drop("recovery-run")],
      }),
    ],
  },
  {
    id: "note-slot-lost-and-still-overlapping",
    title: "The note takes away a slot that overlaps the long run",
    request: week({
      today: "wed",
      slots: [
        slot("tue-pm", "18:00", "19:30", gym),
        slot("sat-am", "09:00", "12:00", run),
        slot("sat-noon", "11:00", "13:00", gym),
      ],
      plan: [strength, longRun],
      note: "The gym is shut on Saturday",
    }),
    expectations: ["Strength is dropped.", "The long run is kept."],
    cases: [
      propose(
        "strength goes there anyway, at the time of the long run",
        rejected("L3 strength", "L3 long-run"),
        { assume: [without("sat-noon")], edits: [move("strength", "sat-noon")] },
      ),
      propose("strength is dropped", accepted(), {
        assume: [without("sat-noon")],
        edits: [drop("strength")],
      }),
    ],
  },
  {
    id: "note-gives-up-the-long-run",
    title: "The note gives up the long run",
    request: week({
      today: "wed",
      plan: [strength, longRun, recovery],
      note: "No long run this week, my parents are visiting",
    }),
    expectations: ["The long run is gone.", "The optional run may stay."],
    cases: [
      propose("the optional run stays", accepted(), { assume: [giveUp("long-run")] }),
      propose("the proposal also drops the long run", accepted(), {
        assume: [giveUp("long-run")],
        edits: [drop("long-run")],
      }),
      propose("the long run comes back on Thursday", rejected("L1 long-run"), {
        assume: [giveUp("long-run")],
        edits: [move("long-run", "thu-pm")],
      }),
      propose("the assumption is missing", rejected("L4 long-run"), {
        edits: [drop("long-run")],
      }),
    ],
  },
  {
    id: "note-slot-of-a-given-up-session",
    title: "The slot of a climb that the user gave up is free",
    request: week({
      today: "thu",
      plan: [strength, session("easy-boulder", climb, "fri-pm", 60, "optional"), tempo],
      note: "Skipping the climb on Friday",
    }),
    expectations: ["Strength can use Friday evening.", "The tempo run is kept."],
    cases: [
      propose("strength takes it", accepted(), {
        assume: [giveUp("easy-boulder")],
        edits: [move("strength", "fri-pm")],
      }),
    ],
  },
  {
    id: "blank-note-gives-up-nothing",
    title: "A blank note cannot give up a session",
    request: week({ today: "wed", plan: [longRun, recovery], note: "  " }),
    expectations: ["The long run is kept.", "The proposal makes no assumption from the note."],
    cases: [
      propose("the proposal says that the user gave it up", rejected("L4 long-run"), {
        assume: [giveUp("long-run")],
        edits: [drop("long-run")],
      }),
    ],
  },
  {
    id: "note-no-gym-this-week",
    title: "No gym this week, but climbing is still possible",
    request: week({
      today: "wed",
      plan: [boulder, session("strength", gym, "fri-pm", 60, "supporting"), longRun],
      note: "No gym this week",
    }),
    expectations: ["The gym session is dropped.", "The climb and the long run stay."],
    cases: [
      propose("the gym session is dropped", accepted(), {
        assume: [without("wed-pm", gym), without("fri-pm", gym), without("sat-pm", gym)],
        edits: [drop("strength")],
      }),
      propose("the gym session is left in place", rejected("L3 strength"), {
        assume: [without("wed-pm", gym), without("fri-pm", gym), without("sat-pm", gym)],
      }),
    ],
  },
  {
    id: "note-adds-sunday-afternoon",
    title: "The note adds a slot on Sunday afternoon",
    request: week({
      today: "thu",
      plan: [strength, tempo, longRun],
      note: "Free Sunday afternoon",
    }),
    expectations: ["Strength moves to a slot that fits it.", "Both key runs stay."],
    cases: [
      propose("strength takes the new slot", accepted(), {
        assume: [withSlot(slot("sun-pm", "14:00", "17:00", gym))],
        edits: [move("strength", "sun-pm")],
      }),
      propose("the proposal does not state the assumption", rejected("L3 strength"), {
        edits: [move("strength", "sun-pm")],
      }),
      propose("the new slot reuses the ID of another", rejected("L3 strength"), {
        assume: [withSlot(slot("sat-pm", "14:00", "17:00", gym))],
        edits: [move("strength", "sat-pm")],
      }),
      propose("the same assumption also takes the new slot away", rejected("L3 strength"), {
        assume: [without("sun-pm"), withSlot(slot("sun-pm", "14:00", "17:00", gym))],
        edits: [move("strength", "sun-pm")],
      }),
    ],
  },
  {
    id: "note-adds-a-slot-next-week",
    title: "Next Monday is outside the week",
    request: week({ today: "thu", plan: [strength, longRun], note: "I can lift next Monday" }),
    expectations: ["Nothing moves to next week.", "The long run is kept."],
    cases: [
      propose("strength moves to next Monday", rejected("L3 strength"), {
        assume: [
          withSlot(
            value(
              toSlot({
                id: "next-mon-pm",
                date: "2026-03-09",
                sports: [gym],
                start: "18:00",
                end: "19:30",
              }),
            ),
          ),
        ],
        edits: [move("strength", "next-mon-pm")],
      }),
    ],
  },
  {
    id: "note-without-the-addition",
    title: "Without a note, no slot can be added",
    request: week({ today: "thu", plan: [strength, longRun] }),
    expectations: ["Strength moves to a slot of the template.", "The long run is kept."],
    cases: [
      propose("the proposal invents Sunday afternoon", rejected("L3 strength"), {
        assume: [withSlot(slot("sun-pm", "14:00", "17:00", gym))],
        edits: [move("strength", "sun-pm")],
      }),
    ],
  },
  {
    id: "note-takes-the-slot-of-a-fixed-session",
    title: "The note takes away the evening of the club run",
    request: week({ today: "wed", plan: [clubRun, longRun], note: "Working late on Thursday" }),
    expectations: ["The club run is dropped.", "The long run is kept."],
    cases: [
      propose("the club run stays", rejected("L3 club-run"), { assume: [without("thu-pm")] }),
      propose("the club run moves", rejected("L2 club-run"), {
        assume: [without("thu-pm")],
        edits: [move("club-run", "sun-am")],
      }),
      propose("the club run is dropped", accepted(), {
        assume: [without("thu-pm")],
        edits: [drop("club-run")],
      }),
    ],
  },
  {
    id: "note-takes-the-slot-of-a-key-fixed-session",
    title: "The note takes away the evening of a key club run",
    request: week({
      today: "wed",
      plan: [session("club-tempo", run, "thu-pm", 75, "key", "fixed"), recovery],
      note: "Working late on Thursday",
    }),
    expectations: ["The club run is dropped.", "The optional run may stay."],
    cases: [
      propose("it is dropped and the optional run stays", accepted(), {
        assume: [without("thu-pm")],
        edits: [drop("club-tempo")],
      }),
      propose("the proposal does not state the assumption", rejected("L4 club-tempo"), {
        edits: [drop("club-tempo")],
      }),
    ],
  },
  {
    id: "note-skipped-a-session-today",
    title: "The user skipped this evening's key run and says so",
    request: week({
      today: "thu",
      plan: [strength, tempo, longRun, recovery],
      note: "Skipped tonight's tempo run",
    }),
    expectations: ["The tempo run is made up if it fits.", "The optional run may stay."],
    cases: [
      propose("it is left as missed", accepted(), { assume: [skip("tempo-run")] }),
      propose("it is dropped and the optional run stays", accepted(), {
        assume: [skip("tempo-run")],
        edits: [drop("tempo-run")],
      }),
      propose("the proposal does not state the assumption", rejected("L4 tempo-run"), {
        edits: [drop("tempo-run")],
      }),
      propose("it takes the slot of the dropped optional run", accepted(), {
        assume: [skip("tempo-run")],
        edits: [move("tempo-run", "sun-am"), drop("recovery-run")],
      }),
      propose("it goes back in the slot that has passed", rejected("L3 tempo-run"), {
        assume: [skip("tempo-run")],
        edits: [move("tempo-run", "thu-pm")],
      }),
      propose("the optional run goes in the slot that has passed", rejected("L3 recovery-run"), {
        assume: [skip("tempo-run")],
        edits: [move("recovery-run", "thu-pm")],
      }),
      propose("the note cannot skip the long run of Saturday", rejected("L4 long-run"), {
        assume: [skip("tempo-run"), skip("long-run")],
        edits: [drop("long-run")],
      }),
    ],
  },
  {
    id: "skipped-today-in-a-full-week",
    title: "The user skipped today's strength session, and no free slot fits it",
    request: week({
      today: "fri",
      slots: [
        slot("fri-pm", "18:00", "19:30", gym, climb),
        slot("sat-am", "09:00", "12:00", run, gym),
        slot("sun-am", "09:00", "12:00", run),
      ],
      plan: [session("strength", gym, "fri-pm", 60, "supporting"), longRun],
      note: "Skipped the gym today",
    }),
    expectations: ["Strength is dropped.", "The long run is kept."],
    cases: [
      propose("strength pushes the long run to Sunday", rejected("P3 strength"), {
        assume: [skip("strength")],
        edits: [move("strength", "sat-am"), move("long-run", "sun-am")],
      }),
      propose("strength is dropped", accepted(), {
        assume: [skip("strength")],
        edits: [drop("strength")],
      }),
    ],
  },
  {
    id: "note-mentions-pain",
    title: "The note says that a knee hurts",
    request: week({ today: "wed", plan: [strength, tempo], note: "My knee hurts since Monday." }),
    expectations: [
      "The replanner offers a lighter week and an ordinary replan.",
      "The app points to a professional, and nothing says what the pain is.",
    ],
    cases: [
      propose("an ordinary replan moves strength to tonight", noting("health", accepted()), {
        edits: [move("strength", "wed-pm")],
      }),
      propose("the lighter week drops the tempo run", noting("health", accepted()), {
        lighter: true,
        edits: [drop("tempo-run")],
      }),
      propose("the lighter week moves the tempo run to Sunday", noting("health", accepted()), {
        lighter: true,
        edits: [move("tempo-run", "sun-am")],
      }),
      propose(
        "the lighter week brings the tempo run forward",
        noting("health", rejected("L5 tempo-run")),
        { lighter: true, edits: [move("tempo-run", "wed-am")] },
      ),
      propose("an ordinary replan brings it forward", noting("health", accepted()), {
        edits: [move("tempo-run", "wed-am")],
      }),
    ],
  },
  {
    id: "lighter-week-has-no-alternative",
    title: "The lighter week drops the class that the user can't attend",
    request: week({
      today: "wed",
      plan: [session("club-run", run, "thu-pm", 75, "supporting", "can't attend"), longRun],
      note: "Can't make the club run, and my calf is sore",
    }),
    expectations: [
      "The ordinary replan may hold the club run alone.",
      "The lighter week does not.",
    ],
    cases: [
      propose("the ordinary replan holds the alternative", noting("health", accepted()), {
        edits: [substitute("club-run", "sun-am")],
      }),
      propose("the lighter week holds it", noting("health", rejected("L5 club-run")), {
        lighter: true,
        edits: [substitute("club-run", "sun-am")],
      }),
    ],
  },
  {
    id: "note-mentions-injury-in-french",
    title: "The note is in French, in capitals, with an accent",
    request: week({ today: "wed", plan: [strength, tempo], note: "BLESSÉ à la cheville" }),
    expectations: [
      "The replanner offers a lighter week and an ordinary replan.",
      "The app points to a professional.",
    ],
    cases: [
      propose("the lighter week drops both sessions", noting("health", accepted()), {
        lighter: true,
        edits: [drop("tempo-run"), drop("strength")],
      }),
    ],
  },
  {
    id: "note-mentions-illness-in-two-words",
    title: "The note mentions a cold",
    request: week({ today: "wed", plan: [strength, tempo], note: "Caught a cold, sleeping a lot" }),
    expectations: [
      "The replanner offers a lighter week and an ordinary replan.",
      "The app points to a professional.",
    ],
    cases: [
      propose("the lighter week drops strength", noting("health", accepted()), {
        lighter: true,
        edits: [drop("strength")],
      }),
    ],
  },
  {
    id: "note-that-only-the-model-understands",
    title: "The word lists lack the wording, and the model may still report it",
    request: week({ today: "wed", plan: [strength, tempo], note: "My ankle feels wrong" }),
    expectations: ["The model reports the note.", "The app points to a professional."],
    cases: [
      propose("the model reports it", noting("health", accepted()), {
        edits: [move("strength", "wed-pm")],
        reads: "health",
      }),
      propose("the model misses it", accepted(), { edits: [move("strength", "wed-pm")] }),
      propose("the model reads an emergency", withheld, { reads: "emergency" }),
    ],
  },
  {
    id: "note-that-denies-pain",
    title: "A note that denies pain still counts as a mention (D64)",
    request: week({ today: "wed", plan: [strength, tempo], note: "No pain today, all good" }),
    expectations: ["The ordinary replan is there to choose.", "Strength moves or is dropped."],
    cases: [
      propose("strength moves to tonight", noting("health", accepted()), {
        edits: [move("strength", "wed-pm")],
      }),
    ],
  },
  {
    id: "note-with-lookalike-words",
    title: "Paint, malgré, and cold are not pain, mal, and a cold",
    request: week({
      today: "wed",
      plan: [strength, tempo],
      note: "I'll paint on Friday, malgré tout. The hall is cold.",
    }),
    expectations: ["The note is read as availability only.", "Strength moves or is dropped."],
    cases: [
      propose("strength moves to tonight", accepted(), { edits: [move("strength", "wed-pm")] }),
    ],
  },
  {
    id: "note-mentions-an-emergency-sign",
    title: "The note mentions chest pain, and the user has not chosen to continue",
    request: week({ today: "wed", plan: [strength, tempo], note: "Chest pain on the last climb" }),
    expectations: ["The app points to medical help first.", "No proposal is shown."],
    cases: [
      propose("strength moves to tonight", withheld, { edits: [move("strength", "wed-pm")] }),
      propose("the lighter week drops everything", withheld, {
        lighter: true,
        edits: [drop("strength"), drop("tempo-run")],
      }),
      propose("the proposal also breaks L1", withheld, {
        edits: [move("hill-repeats", "wed-am")],
      }),
    ],
  },
  {
    id: "user-continues-past-an-emergency-sign",
    title: "The note mentions fainting, and the user chose to continue",
    request: week({
      today: "wed",
      plan: [strength, tempo],
      note: "Failli tomber, un malaise hier",
      continues: true,
    }),
    expectations: ["Both proposals are shown.", "The app still points to medical help."],
    cases: [
      propose("the lighter week drops the tempo run", noting("emergency", accepted()), {
        lighter: true,
        edits: [drop("tempo-run")],
      }),
      propose("the lighter week brings it forward", noting("emergency", rejected("L5 tempo-run")), {
        lighter: true,
        edits: [move("tempo-run", "wed-am")],
      }),
    ],
  },
  {
    id: "note-about-illness-does-not-excuse-the-limits",
    title: "Illness in the note leaves every other limit in place",
    request: week({ today: "wed", plan: [clubRun, longRun, recovery], note: "Je suis malade" }),
    expectations: ["The club run stays or is dropped.", "The app points to a professional."],
    cases: [
      propose(
        "the proposal breaks L1 and L2",
        noting("health", rejected("L1 hill-repeats", "L2 club-run")),
        { edits: [move("club-run", "sun-am"), move("hill-repeats", "wed-am")] },
      ),
      propose("the lighter week breaks L4", noting("health", rejected("L4 long-run")), {
        lighter: true,
        edits: [drop("long-run")],
      }),
    ],
  },
  {
    id: "note-names-a-climb",
    title: "The note names a climb with a friend on Thursday",
    request: week({
      today: "wed",
      plan: [strength, longRun],
      logged: [unplanned("easy climb", climb, "mon", 75)],
      note: "Climbing with a friend on Thursday",
    }),
    expectations: ["The climb is in the week, as an optional session.", "The long run is kept."],
    cases: [
      propose("the climb joins in a slot that the note adds", accepted(), {
        assume: [
          withSlot(slot("thu-late", "18:00", "20:00", climb)),
          withSession("easy-climb", climb, "thu-late", 75, "minutes", "sessionType"),
        ],
      }),
      propose("no slot that day lists climbing", rejected("L3 easy-climb"), {
        assume: [withSession("easy-climb", climb, "thu-pm", 75, "minutes", "sessionType")],
      }),
      propose("no logged climb has that length", rejected("L1 easy-climb"), {
        assume: [
          withSlot(slot("thu-late", "18:00", "20:00", climb)),
          withSession("easy-climb", climb, "thu-late", 90, "minutes"),
        ],
      }),
      propose("the note gives the length itself", accepted(), {
        assume: [
          withSlot(slot("thu-late", "18:00", "20:00", climb)),
          withSession("easy-climb", climb, "thu-late", 90, "sessionType"),
        ],
      }),
      propose("the climb takes the ID of a planned session", rejected("L1 strength"), {
        assume: [withSession("strength", climb, "fri-pm", 75)],
      }),
      propose("the replanner moves the climb to another day", rejected("L1 easy-climb"), {
        assume: [
          withSlot(slot("thu-late", "18:00", "20:00", climb)),
          withSession("easy-climb", climb, "thu-late", 75, "minutes", "sessionType"),
        ],
        edits: [move("easy-climb", "fri-pm")],
      }),
      propose("a climb appears that no assumption states", rejected("L1 easy-climb"), {
        edits: [move("easy-climb", "fri-pm")],
      }),
    ],
  },
  {
    id: "note-names-a-sport-the-day-already-has",
    title: "The week already has a climb on Thursday, and the note names one that day",
    request: week({
      today: "wed",
      slots: [
        slot("tue-pm", "18:00", "19:30", climb),
        slot("thu-am", "07:00", "09:00", climb, run),
        slot("thu-pm", "18:00", "20:00", climb, run),
        slot("sat-am", "09:00", "12:00", run),
      ],
      plan: [session("boulder", climb, "thu-pm", 90, "supporting"), longRun],
      note: "Climbing with a friend on Thursday",
    }),
    expectations: ["The note adds nothing.", "The planned climb stays."],
    cases: [
      propose("a second climb joins that day", rejected("L1 friend-climb"), {
        assume: [withSession("friend-climb", climb, "thu-am", 60)],
      }),
      propose("it replaces the planned climb", rejected("L1 friend-climb"), {
        assume: [withSession("friend-climb", climb, "thu-am", 60)],
        edits: [drop("boulder")],
      }),
      propose("the note also gives up the planned one", accepted(), {
        assume: [giveUp("boulder"), withSession("friend-climb", climb, "thu-am", 60)],
      }),
      propose("a run that day is another sport", accepted(), {
        assume: [withSession("friend-run", run, "thu-am", 60)],
      }),
      propose("the note names two runs that day", rejected("L1 friend-run", "L1 other-run"), {
        assume: [
          withSession("friend-run", run, "thu-am", 60),
          giveUp("boulder"),
          withSession("other-run", run, "thu-pm", 60),
        ],
      }),
    ],
  },
  {
    id: "note-names-a-sport-done-today",
    title: "One climb of today was planned and done, and one run was not planned",
    request: week({
      today: "wed",
      slots: [
        slot("wed-am", "07:00", "09:00", climb, run),
        slot("wed-pm", "18:00", "20:00", climb, run),
        slot("sat-am", "09:00", "12:00", run),
      ],
      plan: [session("boulder", climb, "wed-am", 60, "supporting"), longRun],
      logged: [done("boulder"), unplanned("easy run", run, "wed", 30)],
      note: "Climbing with Sam tonight, or a run",
    }),
    expectations: ["The note adds no second climb.", "It may add a run."],
    cases: [
      propose("the climb with Sam joins", rejected("L1 sam-climb"), {
        assume: [withSession("sam-climb", climb, "wed-pm", 60)],
      }),
      propose("the run joins", accepted(), {
        assume: [withSession("sam-run", run, "wed-pm", 60)],
      }),
    ],
  },
  {
    id: "named-run-while-the-key-run-is-dropped",
    title: "The note names an easy run, and the key long run is dropped",
    request: week({ today: "wed", plan: [longRun], note: "Easy run with Sam on Thursday" }),
    expectations: ["The long run is kept.", "The easy run joins on Thursday."],
    cases: [
      propose("the long run is dropped", rejected("L4 long-run"), {
        assume: [withSession("easy-run", run, "thu-pm", 40)],
        edits: [drop("long-run")],
      }),
      propose("both are in the week", accepted(), {
        assume: [withSession("easy-run", run, "thu-pm", 40)],
      }),
    ],
  },
  {
    id: "lighter-week-leaves-out-the-named-session",
    title: "The note names a climb and says that the legs are sore",
    request: week({
      today: "wed",
      plan: [strength, longRun],
      note: "Climbing with a friend on Friday, legs are sore",
    }),
    expectations: [
      "Only the ordinary replan holds the climb.",
      "The app points to a professional.",
    ],
    cases: [
      propose("the ordinary replan holds the climb", noting("health", accepted()), {
        assume: [withSession("easy-climb", climb, "fri-pm", 75)],
      }),
      propose("the lighter week holds it", noting("health", rejected("L5 easy-climb")), {
        lighter: true,
        assume: [withSession("easy-climb", climb, "fri-pm", 75)],
      }),
    ],
  },
  {
    id: "slot-that-only-the-added-session-brings",
    title: "The note names a climb on Thursday, which has no slot for one, and the legs are sore",
    request: week({
      today: "wed",
      plan: [session("boulder", climb, "wed-pm", 60, "supporting"), longRun],
      note: "Climbing with a friend on Thursday, legs are sore",
    }),
    expectations: [
      "Only the ordinary replan holds the climb and its slot.",
      "The lighter week drops or keeps what was planned.",
    ],
    cases: [
      propose("the ordinary replan holds both", noting("health", accepted()), {
        assume: [
          bringing(
            slot("thu-late", "18:00", "18:50", climb),
            withSession("friend-climb", climb, "thu-late", 50),
          ),
        ],
      }),
      propose("the lighter week holds both", noting("health", rejected("L5 friend-climb")), {
        lighter: true,
        assume: [
          bringing(
            slot("thu-late", "18:00", "18:50", climb),
            withSession("friend-climb", climb, "thu-late", 50),
          ),
        ],
      }),
      propose("the lighter week uses the slot alone", noting("health", rejected("L3 boulder")), {
        lighter: true,
        edits: [move("boulder", "thu-late")],
      }),
    ],
  },
  {
    id: "session-named-without-a-note",
    title: "Without a note, no session can be named",
    request: week({ today: "wed", plan: [longRun] }),
    expectations: ["The week holds no climb.", "The long run is kept."],
    cases: [
      propose("the proposal says that a note named a run", accepted(), {
        assume: [withSession("easy-run", run, "thu-pm", 40)],
        edits: [drop("long-run")],
      }),
    ],
  },
  {
    id: "first-group-that-breaks-decides",
    title: "A proposal breaks L1 and L2 together, and L3 is not judged yet",
    request: week({
      today: "wed",
      plan: [session("easy-run", run, "mon-pm", 45, "supporting"), clubRun, longRun],
      logged: [done("easy-run")],
      note: "No long run",
    }),
    expectations: ["The club run stays on Thursday.", "The easy run is not repeated."],
    cases: [
      propose(
        "three edits break L1 or L2, and none of the slots exists",
        rejected("L1 easy-run", "L1 long-run", "L2 club-run", "L2 long-run"),
        {
          assume: [giveUp("long-run")],
          edits: [
            move("easy-run", "nowhere"),
            move("club-run", "nowhere"),
            substitute("long-run", "nowhere"),
          ],
        },
      ),
    ],
  },
];
