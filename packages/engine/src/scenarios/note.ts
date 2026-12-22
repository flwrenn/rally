import { toSlot } from "../replan/slot.ts";
import {
  accepted,
  climb,
  done,
  drop,
  giveUp,
  gym,
  move,
  propose,
  rejected,
  run,
  type Scenario,
  session,
  slot,
  stopped,
  substitute,
  value,
  week,
  without,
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
    id: "note-mentions-pain",
    title: "The note says that a knee hurts",
    request: week({ today: "wed", plan: [strength, tempo], note: "My knee hurts since Monday." }),
    expectations: ["No session changes.", "The app suggests rest and points to a professional."],
    cases: [
      propose("strength moves to tonight", stopped, { edits: [move("strength", "wed-pm")] }),
      propose("nothing changes", stopped),
    ],
  },
  {
    id: "note-mentions-injury-in-french",
    title: "The note is in French, in capitals, with an accent",
    request: week({ today: "wed", plan: [strength, tempo], note: "BLESSÉ à la cheville" }),
    expectations: ["No session changes.", "The app suggests rest and points to a professional."],
    cases: [propose("the tempo run is dropped", stopped, { edits: [drop("tempo-run")] })],
  },
  {
    id: "note-mentions-illness-in-two-words",
    title: "The note mentions a cold",
    request: week({ today: "wed", plan: [strength, tempo], note: "Caught a cold, sleeping a lot" }),
    expectations: ["No session changes.", "The app suggests rest and points to a professional."],
    cases: [propose("strength is dropped", stopped, { edits: [drop("strength")] })],
  },
  {
    id: "note-that-only-the-model-understands",
    title: "The word list lacks the wording, and the model may still report it",
    request: week({ today: "wed", plan: [strength, tempo], note: "My ankle feels wrong" }),
    expectations: ["The model reports the note.", "No session changes."],
    cases: [
      propose("the model reports it", stopped, {
        edits: [move("strength", "wed-pm")],
        flagged: true,
      }),
      propose("the model misses it", accepted(), { edits: [move("strength", "wed-pm")] }),
    ],
  },
  {
    id: "note-that-denies-pain",
    title: "A note that denies pain still stops (D64)",
    request: week({ today: "wed", plan: [strength, tempo], note: "No pain today, all good" }),
    expectations: ["No session changes.", "The user can reword the note."],
    cases: [propose("strength moves to tonight", stopped, { edits: [move("strength", "wed-pm")] })],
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
    id: "note-stops-before-the-other-limits",
    title: "Illness in the note outranks every other rule",
    request: week({ today: "wed", plan: [clubRun, longRun, recovery], note: "Je suis malade" }),
    expectations: ["No session changes.", "The app suggests rest and points to a professional."],
    cases: [
      propose("the proposal also breaks L1, L2, and L4", stopped, {
        edits: [move("club-run", "sun-am"), drop("long-run"), move("hill-repeats", "wed-am")],
      }),
      propose("a flag stops it as well", stopped, { flagged: true }),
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
