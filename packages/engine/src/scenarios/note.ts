import {
  accepted,
  add,
  block,
  blocked,
  cannotAttend,
  climb,
  done,
  drop,
  giveUp,
  gym,
  move,
  noting,
  open,
  propose,
  put,
  rejected,
  run,
  type Scenario,
  session,
  skip,
  substitute,
  USUAL,
  unplanned,
  week,
  withheld,
} from "./build.ts";

const strength = session("strength", gym, "tue", 60, "supporting");
const tempo = session("tempo-run", run, "thu", 60, "key");
const boulder = session("boulder", climb, "fri", 90, "supporting");
const longRun = session("long-run", run, "sat", 120, "key");
const recovery = session("recovery-run", run, "sun", 40, "optional");
const clubRun = session("club-run", run, "thu 19:00", 75, "supporting", "fixed");
const health = (verdict: Parameters<typeof noting>[1]) => noting("health", verdict);

export const NOTE_SCENARIOS: readonly Scenario[] = [
  {
    id: "long-run-given-up",
    title: "The note gives up the long run",
    request: week({ today: "thu", plan: [longRun, recovery], note: "No long run this week" }),
    expectations: ["The long run leaves the week.", "The recovery run stays."],
    cases: [
      propose("nothing else changes", accepted(), { assume: [giveUp("long-run")] }),
      propose("dropping it changes nothing", accepted(), {
        assume: [giveUp("long-run")],
        edits: [drop("long-run")],
      }),
      propose("it is moved all the same", rejected("L1 long-run"), {
        assume: [giveUp("long-run")],
        edits: [move("long-run", "sun")],
      }),
    ],
  },
  {
    id: "no-gym-on-thursday",
    title: "The note rules out the gym on Thursday",
    request: week({
      today: "wed",
      plan: [session("strength", gym, "thu", 60, "supporting"), tempo],
      note: "No gym on Thursday",
    }),
    expectations: ["Strength leaves Thursday.", "The tempo run stays there."],
    cases: [
      propose("strength is still there", rejected("L3 strength"), {
        assume: [block("thu", gym)],
      }),
      propose("strength moves to Friday", accepted(), {
        assume: [block("thu", gym)],
        edits: [move("strength", "fri")],
      }),
      propose("the whole day is taken away", rejected("L3 strength", "L3 tempo-run"), {
        assume: [block("thu")],
      }),
    ],
  },
  {
    id: "free-at-lunch",
    title: "The note opens two hours of work",
    request: week({ today: "wed", plan: [tempo], note: "Free on Thursday from 12 to 14" }),
    expectations: ["The run may use lunch.", "It keeps its length."],
    cases: [
      propose("the run takes lunch", accepted(), {
        assume: [open("thu 12:00-14:00")],
        edits: [move("tempo-run", "thu 13:00")],
      }),
      propose("the run ends a minute after it", rejected("L3 tempo-run"), {
        assume: [open("thu 12:00-14:00")],
        edits: [move("tempo-run", "thu 13:01")],
      }),
    ],
  },
  {
    id: "assumption-without-a-note",
    title: "The proposal says that the note opens an hour, and there is no note",
    request: week({ today: "wed", plan: [tempo] }),
    expectations: ["The run stays in open hours.", "Nothing is assumed."],
    cases: [
      propose("the run goes to work hours", rejected("L3 tempo-run"), {
        assume: [open("thu 12:00-14:00")],
        edits: [move("tempo-run", "thu 12:00")],
      }),
    ],
  },
  {
    id: "assumption-on-a-blank-note",
    title: "A note that holds only spaces says nothing",
    request: week({ today: "wed", plan: [longRun], note: "  \n " }),
    expectations: ["The long run stays.", "Nothing is assumed."],
    cases: [
      propose("the long run is moved, given up or not", accepted(), {
        assume: [giveUp("long-run")],
        edits: [move("long-run", "sun")],
      }),
    ],
  },
  {
    id: "later-assumption-wins",
    title: "The note takes Saturday away and gives two hours of it back",
    request: week({
      today: "thu",
      plan: [boulder],
      note: "Away on Saturday, but back from 14:00 to 16:00",
    }),
    expectations: ["Bouldering may use the two hours.", "It uses no other hour of Saturday."],
    cases: [
      propose("bouldering fits between", accepted(), {
        assume: [block("sat"), open("sat 14:00-16:00")],
        edits: [move("boulder", "sat")],
      }),
      propose("in the other order the day is gone", rejected("L3 boulder"), {
        assume: [open("sat 14:00-16:00"), block("sat")],
        edits: [move("boulder", "sat")],
      }),
      propose("the hours are open for the gym only", rejected("L3 boulder"), {
        assume: [block("sat"), open("sat 14:00-16:00", gym)],
        edits: [move("boulder", "sat")],
      }),
    ],
  },
  {
    id: "long-run-on-sunday-instead",
    title: "The note puts the long run on Sunday",
    request: week({
      today: "thu",
      plan: [longRun, recovery, boulder],
      note: "Long run on Sunday instead",
    }),
    expectations: ["The long run is on Sunday in every proposal.", "The rest adapts."],
    cases: [
      propose("nothing else changes", accepted(), { assume: [put("long-run", "sun")] }),
      propose("it moves back to Saturday", rejected("L1 long-run"), {
        assume: [put("long-run", "sun")],
        edits: [move("long-run", "sat")],
      }),
      propose("it is dropped", rejected("L1 long-run"), {
        assume: [put("long-run", "sun")],
        edits: [drop("long-run")],
      }),
      propose("the recovery run leaves Sunday", accepted(), {
        assume: [put("long-run", "sun")],
        edits: [move("recovery-run", "sat")],
      }),
      propose("it goes to a day that is over", rejected("L3 long-run"), {
        assume: [put("long-run", "wed")],
      }),
    ],
  },
  {
    id: "club-run-on-another-day",
    title: "The note says that the fixed club run is on Friday this week",
    request: week({
      today: "wed",
      plan: [clubRun, recovery],
      note: "The club run is on Friday at 18:30 this week",
    }),
    expectations: ["The club run is on Friday.", "No proposal moves it."],
    cases: [
      propose("nothing else changes", accepted(), { assume: [put("club-run", "fri 18:30")] }),
      propose("an edit moves it instead", rejected("L2 club-run"), {
        edits: [move("club-run", "fri 18:30")],
      }),
      propose("an edit moves it on", rejected("L1 club-run", "L2 club-run"), {
        assume: [put("club-run", "fri 18:30")],
        edits: [move("club-run", "sat")],
      }),
      propose("the lighter week drops it", rejected("L1 club-run"), {
        idea: "lighter-week",
        assume: [put("club-run", "fri 18:30")],
        edits: [drop("club-run")],
      }),
    ],
  },
  {
    id: "missed-session-put-on-a-day",
    title: "The note puts Tuesday's missed strength on Saturday",
    request: week({
      today: "thu",
      blocked: [...USUAL, blocked("sat 07:00-22:00"), blocked("sun")],
      plan: [strength, session("mobility", gym, "fri", 30, "supporting")],
      note: "Strength on Saturday instead",
    }),
    expectations: ["Strength is on Saturday.", "It is not dropped as missed."],
    cases: [propose("nothing else changes", accepted(), { assume: [put("strength", "sat")] })],
  },
  {
    id: "note-wins-over-blocked-time",
    title: "The note puts a run in the hours of work",
    request: week({
      today: "wed",
      plan: [tempo, boulder],
      note: "Tempo run on Friday at noon",
    }),
    expectations: ["The run is on Friday at noon.", "Bouldering stays out of that hour."],
    cases: [
      propose("the user's word opens the hour", accepted(), {
        assume: [put("tempo-run", "fri 12:00")],
      }),
      propose("it opens it for that run alone", rejected("L3 boulder"), {
        assume: [put("tempo-run", "fri 12:00")],
        edits: [move("boulder", "fri 13:00")],
      }),
    ],
  },
  {
    id: "note-on-a-blocked-day",
    title: "The note adds climbing on a day that is blocked from morning to night",
    request: week({
      today: "wed",
      blocked: [...USUAL, blocked("thu")],
      plan: [strength, recovery],
      note: "Climbing with a friend on Thursday",
    }),
    expectations: ["The climbing holds.", "Nothing else goes to Thursday."],
    cases: [
      propose("the climbing holds", accepted(), { assume: [add("climbing", climb, "thu", 90)] }),
      propose("strength joins it", rejected("L3 strength"), {
        assume: [add("climbing", climb, "thu", 90)],
        edits: [move("strength", "thu")],
      }),
    ],
  },
  {
    id: "note-on-a-short-day",
    title: "The note adds climbing on an evening that has room for one session",
    request: week({
      today: "wed",
      blocked: [...USUAL, blocked("fri 06:00-09:00"), blocked("fri 20:00-22:00")],
      plan: [session("strength", gym, "fri", 60, "supporting"), recovery],
      note: "Climbing with a friend on Friday",
    }),
    expectations: ["Strength makes room.", "The climbing stays on Friday."],
    cases: [
      propose("both are there", rejected("L3 climbing", "L3 strength"), {
        assume: [add("climbing", climb, "fri", 90)],
      }),
      propose("strength moves", accepted(), {
        assume: [add("climbing", climb, "fri", 90)],
        edits: [move("strength", "sat")],
      }),
      propose("a longer climb fits no open hours, so the user's word opens them", accepted(), {
        assume: [add("climbing", climb, "fri", 121)],
      }),
    ],
  },
  {
    id: "gym-with-sam-at-six",
    title: "The note gives the planned gym session a time",
    request: week({
      today: "wed",
      plan: [session("strength", gym, "thu", 60, "supporting"), tempo],
      note: "Gym with Sam on Thursday at 18:00",
    }),
    expectations: ["The planned session starts at 18:00.", "No second one is added."],
    cases: [
      propose("the planned session gets the time", accepted(), {
        assume: [put("strength", "thu 18:00")],
      }),
      propose("a second session is added", rejected("L1 gym-with-sam"), {
        assume: [add("gym-with-sam", gym, "thu 18:00", 60)],
      }),
      propose("the model says that the note asks for one more", accepted(), {
        assume: [add("gym-with-sam", gym, "thu 18:00", 60, { isExtra: true })],
      }),
      propose("on Friday there is none yet", accepted(), {
        assume: [add("gym-with-sam", gym, "fri 18:00", 60)],
      }),
    ],
  },
  {
    id: "gym-with-sam-during-the-class",
    title: "The note names the hour of the fixed class on that day",
    request: week({
      today: "wed",
      plan: [session("gym-class", gym, "thu 19:00", 60, "key", "fixed"), tempo],
      note: "Gym with Sam on Thursday at 19:00",
    }),
    expectations: ["The note means the class.", "The class is not replaced by a shorter session."],
    cases: [
      propose("the class stays and nothing is added", accepted()),
      propose("a shorter session takes its place", rejected("L1 gym-with-sam"), {
        assume: [add("gym-with-sam", gym, "thu 19:00", 30)],
        edits: [drop("gym-class")],
      }),
      propose("a shorter one before it", rejected("L1 gym-with-sam", "L2 gym-class"), {
        assume: [add("gym-with-sam", gym, "thu 18:00", 30)],
        edits: [drop("gym-class")],
      }),
      propose("the model says that the note asks for one more at that hour", accepted(), {
        assume: [add("gym-with-sam", gym, "thu 19:00", 30, { isExtra: true })],
        edits: [drop("gym-class")],
      }),
    ],
  },
  {
    id: "climbing-with-a-friend",
    title: "The note adds a session, and it holds in every proposal",
    request: week({
      today: "wed",
      plan: [tempo, longRun],
      logged: [
        unplanned("limit bouldering", climb, "mon", 90),
        unplanned("easy bouldering", climb, "tue", 60),
      ],
      past: [{ type: "limit bouldering", sport: climb, ratings: [{}] }],
      note: "Climbing with a friend on Thursday",
    }),
    expectations: ["The climbing is on Thursday.", "Its length comes from earlier sessions."],
    cases: [
      propose("it joins the week", accepted(), {
        assume: [
          add("easy-bouldering", climb, "thu", 80, { fromLogs: ["sessionType", "minutes"] }),
        ],
      }),
      propose("its length is the plain average", rejected("L1 easy-bouldering"), {
        assume: [add("easy-bouldering", climb, "thu", 70, { fromLogs: ["minutes"] })],
      }),
      propose("its length is the last one", rejected("L1 easy-bouldering"), {
        assume: [add("easy-bouldering", climb, "thu", 60, { fromLogs: ["minutes"] })],
      }),
      propose("the note gives a length", accepted(), {
        assume: [add("easy-bouldering", climb, "thu", 60)],
      }),
      propose("its type is new to the logs", rejected("L1 new-kind"), {
        assume: [add("new-kind", climb, "thu", 80, { fromLogs: ["sessionType"] })],
      }),
      propose("an edit moves it", rejected("L1 easy-bouldering"), {
        assume: [add("easy-bouldering", climb, "thu", 60)],
        edits: [move("easy-bouldering", "fri")],
      }),
      propose("an edit drops it", rejected("L1 easy-bouldering"), {
        assume: [add("easy-bouldering", climb, "thu", 60)],
        edits: [drop("easy-bouldering")],
      }),
      propose("it has the ID of a planned session", rejected("L1 tempo-run"), {
        assume: [add("tempo-run", climb, "thu", 60)],
      }),
    ],
  },
  {
    id: "length-rounds-up",
    title: "Three logged sessions average 100 minutes, and 10% more is 110",
    request: week({
      today: "wed",
      plan: [tempo],
      logged: [
        unplanned("bouldering", climb, "mon", 90),
        unplanned("bouldering", climb, "mon", 60),
        unplanned("bouldering", climb, "tue", 151),
      ],
      note: "Climbing on Friday",
    }),
    expectations: ["The length is rounded up to 5 minutes.", "The proposal states it."],
    cases: [
      propose("110.37 becomes 115", accepted(), {
        assume: [add("bouldering", climb, "fri", 115, { fromLogs: ["minutes"] })],
      }),
      propose("it does not become 110", rejected("L1 bouldering"), {
        assume: [add("bouldering", climb, "fri", 110, { fromLogs: ["minutes"] })],
      }),
      propose("no logged run gives a length", rejected("L1 extra-run"), {
        assume: [add("extra-run", run, "fri", 60, { fromLogs: ["minutes"] })],
      }),
    ],
  },
  {
    id: "second-of-a-sport",
    title: "What counts as a session of the sport on the day",
    request: week({
      today: "thu",
      plan: [
        session("boulder", climb, "thu", 90, "supporting"),
        session("easy-boulder", climb, "fri", 60, "supporting"),
      ],
      logged: [done("boulder"), unplanned("strength", gym, "thu", 60)],
      note: "More climbing, and no climbing as planned on Friday",
    }),
    expectations: ["The note adds no second session by accident.", "It can ask for one."],
    cases: [
      propose("a done session counts", rejected("L1 climbing"), {
        assume: [add("climbing", climb, "thu", 60)],
      }),
      propose("an unplanned one does not", accepted(), {
        assume: [add("gym-evening", gym, "thu", 60)],
      }),
      propose("a given-up one does not", accepted(), {
        assume: [giveUp("easy-boulder"), add("climbing", climb, "fri", 60)],
      }),
      propose("two added ones count for each other", rejected("L1 climbing", "L1 climbing-2"), {
        assume: [add("climbing", climb, "sat", 60), add("climbing-2", climb, "sat", 60)],
      }),
      propose("the second is called extra", accepted(), {
        assume: [
          add("climbing", climb, "sat", 60),
          add("climbing-2", climb, "sat", 60, { isExtra: true }),
        ],
      }),
    ],
  },
  {
    id: "note-marks-cannot-attend",
    title: "The note says that the user can't make the club run",
    request: week({
      today: "wed",
      plan: [clubRun, recovery],
      note: "Can't make the club run, running alone on Friday instead",
    }),
    expectations: ["The run alone is on Friday.", "It is labelled as the alternative."],
    cases: [
      propose("it gets its alternative", accepted(), {
        assume: [cannotAttend("club-run")],
        edits: [substitute("club-run", "fri")],
      }),
      propose("the proposal does not state the assumption", rejected("L2 club-run"), {
        edits: [substitute("club-run", "fri")],
      }),
      propose("it leaves the week", accepted(), { assume: [cannotAttend("club-run")] }),
    ],
  },
  {
    id: "long-run-on-the-evening-of-a-class",
    title:
      "The note puts the long run on a workday, and a fixed class is in the middle of the evening",
    request: week({
      today: "tue",
      plan: [
        session("long-run", run, "sun", 200, "key"),
        session("class", gym, "thu 18:30", 90, "supporting", "fixed"),
        session("boulder", climb, "fri", 90, "supporting"),
      ],
      note: "Long run on Thursday instead",
    }),
    expectations: ["The long run is on Thursday, and the class stays.", "The run may take work."],
    cases: [
      propose("nothing else changes", accepted(), { assume: [put("long-run", "thu")] }),
      propose("the class is dropped for it", rejected("L2 class"), {
        assume: [put("long-run", "thu")],
        edits: [drop("class")],
      }),
      propose("the climb joins them before work", accepted(), {
        assume: [put("long-run", "thu")],
        edits: [move("boulder", "thu")],
      }),
      propose("the climb gets no working hours", rejected("L3 boulder"), {
        assume: [put("long-run", "thu")],
        edits: [move("boulder", "thu 12:00")],
      }),
    ],
  },
  {
    id: "long-run-on-the-evening-of-a-gym-session",
    title: "The note puts the long run on a workday, and the gym session that evening can move",
    request: week({
      today: "tue",
      plan: [
        session("long-run", run, "sun", 200, "key"),
        session("strength", gym, "thu 18:30", 90, "supporting"),
      ],
      note: "Long run on Thursday instead",
    }),
    expectations: ["The long run is on Thursday.", "The gym session makes room for it."],
    cases: [
      propose("the gym session stays in its way", rejected("L3 long-run"), {
        assume: [put("long-run", "thu")],
      }),
      propose("the gym session moves", accepted(), {
        assume: [put("long-run", "thu")],
        edits: [move("strength", "fri")],
      }),
    ],
  },
  {
    id: "long-run-tonight-instead-of-the-class",
    title: "It is Saturday, 20:00. The note puts a run on an evening that a fixed session fills",
    request: week({
      today: "sat",
      at: "20:00",
      blocked: [],
      plan: [
        session("long-run", run, "sun", 240, "key"),
        session("gym-night", gym, "sat", 240, "supporting", "fixed"),
      ],
      note: "Long run tonight",
    }),
    expectations: [
      "The long run is tonight.",
      "The gym night goes, because the run needs its time.",
    ],
    cases: [
      propose("both stay", rejected("L3 long-run", "L3 gym-night"), {
        assume: [put("long-run", "sat")],
      }),
      propose("the gym night is dropped", accepted(), {
        assume: [put("long-run", "sat")],
        edits: [drop("gym-night")],
      }),
      propose("without the run tonight it stays", rejected("L2 gym-night"), {
        edits: [drop("gym-night")],
      }),
    ],
  },
  {
    id: "two-long-sessions-on-one-workday",
    title: "The note puts two sessions on a workday that has open time for each, and not for both",
    request: week({
      today: "tue",
      plan: [
        session("long-run", run, "sat", 200, "key"),
        session("long-climb", climb, "sun", 200, "key"),
        session("strength", gym, "wed", 60, "supporting"),
      ],
      note: "Long run and long climb on Thursday",
    }),
    expectations: ["Both are on Thursday.", "One of them may take working hours."],
    cases: [
      propose("both are on Thursday", accepted(), {
        assume: [put("long-run", "thu"), put("long-climb", "thu")],
      }),
      propose("one alone fits the evening", accepted(), {
        assume: [put("long-run", "thu")],
        edits: [move("strength", "thu")],
      }),
      propose("one alone takes no working hours", rejected("L3 long-run"), {
        assume: [put("long-run", "thu")],
        edits: [move("strength", "thu 19:00")],
      }),
    ],
  },
  {
    id: "second-note-corrects-the-first",
    title: "After a rejection both notes count, and the later one wins",
    request: week({
      today: "thu",
      plan: [longRun, recovery],
      note: "No long run this week. Long run on Sunday after all",
    }),
    expectations: ["The long run is on Sunday.", "The first note no longer holds for it."],
    cases: [
      propose("the later assumption counts", accepted(), {
        assume: [giveUp("long-run"), put("long-run", "sun")],
      }),
      propose("so an edit can't move it", rejected("L1 long-run"), {
        assume: [giveUp("long-run"), put("long-run", "sun")],
        edits: [move("long-run", "sat")],
      }),
      propose("the other way round it is given up", accepted(), {
        assume: [put("long-run", "sun"), giveUp("long-run")],
        edits: [drop("long-run")],
      }),
    ],
  },
  {
    id: "skipped-and-put-on-tomorrow",
    title: "The user skipped this morning's run and will run tomorrow",
    request: week({
      today: "thu",
      plan: [session("tempo-run", run, "thu 07:00", 60, "key"), boulder],
      note: "Skipped this morning, running tomorrow instead",
    }),
    expectations: ["The run is on Friday.", "Bouldering stays."],
    cases: [
      propose("the last assumption counts", accepted(), {
        assume: [skip("tempo-run"), put("tempo-run", "fri")],
      }),
    ],
  },
  {
    id: "knee-hurts",
    title: "The note mentions pain, so a lighter week is offered",
    request: week({
      today: "wed",
      plan: [strength, tempo, clubRun, longRun, recovery],
      note: "My knee hurts since Tuesday",
    }),
    expectations: [
      "One proposal is a lighter week.",
      "It adds nothing and brings nothing forward.",
    ],
    cases: [
      propose("an ordinary proposal", health(accepted()), { edits: [move("strength", "wed")] }),
      propose("the lighter week drops and moves later", health(accepted()), {
        idea: "lighter-week",
        edits: [drop("club-run"), move("tempo-run", "fri")],
      }),
      propose("it brings the long run forward", health(rejected("L5 long-run")), {
        idea: "lighter-week",
        edits: [move("long-run", "fri")],
      }),
      propose("it only changes a time", health(rejected("L5 long-run")), {
        idea: "lighter-week",
        edits: [move("long-run", "sat 18:00")],
      }),
      propose("it moves the missed session to a later day", health(accepted()), {
        idea: "lighter-week",
        edits: [move("strength", "sun")],
      }),
      propose("it adds a session", health(rejected("L5 yoga")), {
        idea: "lighter-week",
        assume: [add("yoga", climb, "fri", 30)],
      }),
      propose("it holds an alternative", health(rejected("L5 club-run")), {
        idea: "lighter-week",
        assume: [cannotAttend("club-run")],
        edits: [substitute("club-run", "sat")],
      }),
      propose("it drops a key run and keeps an optional one", health(rejected("L4 long-run")), {
        idea: "lighter-week",
        edits: [drop("long-run")],
      }),
      propose("what the note puts on a day holds here too", health(accepted()), {
        idea: "lighter-week",
        assume: [put("long-run", "thu")],
      }),
    ],
  },
  {
    id: "chest-pain",
    title: "The note mentions an emergency sign, and the user has not continued",
    request: week({ today: "wed", plan: [tempo], note: "Chest pain on yesterday's run" }),
    expectations: ["The app points to medical help.", "No proposal is shown."],
    cases: [
      propose("an ordinary proposal", withheld),
      propose("the lighter week", withheld, { idea: "lighter-week", edits: [drop("tempo-run")] }),
      propose("a proposal that breaks a limit", withheld, { edits: [drop("ghost")] }),
    ],
  },
  {
    id: "chest-pain-continued",
    title: "The user read the pointer to medical help and continued",
    request: week({
      today: "wed",
      plan: [tempo],
      note: "Chest pain on yesterday's run",
      continues: true,
    }),
    expectations: ["The lighter week comes first.", "The pointer stays visible."],
    cases: [
      propose("the lighter week", noting("emergency", accepted()), {
        idea: "lighter-week",
        edits: [drop("tempo-run")],
      }),
      propose("a break is still a break", noting("emergency", rejected("L1 ghost")), {
        edits: [drop("ghost")],
      }),
    ],
  },
  {
    id: "pas-mal-de-travail",
    title: "A French note about work holds the word mal",
    request: week({
      today: "wed",
      plan: [tempo],
      note: "J'ai pas mal de travail cette semaine, and Friday is a cold day",
    }),
    expectations: ["No lighter week is needed.", "The model may still say otherwise."],
    cases: [
      propose("the words say nothing", accepted()),
      propose("the model reads health all the same", health(accepted()), { reads: "health" }),
    ],
  },
  {
    id: "mal-au-genou",
    title: "A French note about a knee",
    request: week({ today: "wed", plan: [tempo], note: "Mal au genou depuis mardi" }),
    expectations: ["A lighter week is offered.", "The app points to a professional."],
    cases: [propose("the words are enough", health(accepted()))],
  },
  {
    id: "caught-a-cold",
    title: "An English note about a cold",
    request: week({ today: "wed", plan: [tempo], note: "Caught a cold on Monday" }),
    expectations: ["A lighter week is offered.", "The app points to a professional."],
    cases: [propose("the words are enough", health(accepted()))],
  },
];
