import {
  accepted,
  add,
  block,
  blocked,
  cannotAttend,
  climb,
  done,
  drop,
  gym,
  inBlockedTime,
  move,
  NIGHTS,
  named,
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
  week,
} from "./build.ts";

const easyRun = session("easy-run", run, "mon", 45, "supporting");
const strength = session("strength", gym, "tue", 60, "supporting");
const tempo = session("tempo-run", run, "thu", 60, "key");
const boulder = session("boulder", climb, "fri", 90, "supporting");
const longRun = session("long-run", run, "sat", 120, "key");
const recovery = session("recovery-run", run, "sun", 40, "optional");
const ordinaryWeek = [easyRun, strength, tempo, boulder, longRun, recovery];
const clubRun = session("club-run", run, "thu 19:00", 75, "supporting", "fixed");
const clubRunAway = session("club-run", run, "thu 19:00", 75, "supporting", "can't attend");
/** Friday is open for two hours in the evening, and the other days as usual. */
const shortFriday = [...USUAL, blocked("fri 06:00-09:00"), blocked("fri 20:00-22:00")];
/** Saturday is open for three hours. */
const shortSaturday = [...NIGHTS, blocked("sat 06:00-09:00"), blocked("sat 12:00-22:00")];

export const LIMIT_SCENARIOS: readonly Scenario[] = [
  {
    id: "missed-strength",
    title: "Tuesday's strength was missed, and every other day has open time",
    request: week({ today: "wed", plan: ordinaryWeek, logged: [done("easy-run")] }),
    expectations: ["Strength moves to a day with room.", "Both key runs stay where they are."],
    cases: [
      propose("strength moves to today", accepted(), { edits: [move("strength", "wed")] }),
      propose("strength joins the long run on Saturday", accepted(), {
        edits: [move("strength", "sat")],
      }),
      propose("strength is dropped", accepted(), { edits: [drop("strength")] }),
      propose("nothing changes and strength is lost", accepted()),
      propose("strength goes back to Monday", rejected("L3 strength"), {
        edits: [move("strength", "mon")],
      }),
      propose("strength goes to Friday at noon, during work", rejected("L3 strength"), {
        edits: [move("strength", "fri 12:00")],
      }),
      propose("strength takes the first evening hour of Friday", accepted(), {
        edits: [move("strength", "fri 18:00")],
      }),
      propose("strength goes to next Monday", rejected("L3 strength"), {
        edits: [move("strength", "next-mon")],
      }),
    ],
  },
  {
    id: "two-planned-on-one-day",
    title: "The user planned a gym session and a run on Saturday",
    request: week({
      today: "thu",
      plan: [
        session("strength", gym, "sat", 60, "supporting"),
        session("easy-run", run, "sat", 60, "supporting"),
        boulder,
      ],
    }),
    expectations: ["Both sessions stay on Saturday.", "Bouldering stays on Friday."],
    cases: [
      propose("nothing changes", accepted()),
      propose("bouldering becomes the third session", accepted(), {
        edits: [move("boulder", "sat")],
      }),
    ],
  },
  {
    id: "one-of-two-done",
    title: "One of Saturday's two sessions is done and the other is still to do",
    request: week({
      today: "sat",
      plan: [
        session("strength", gym, "sat", 60, "supporting"),
        session("easy-run", run, "sat", 60, "supporting"),
      ],
      logged: [done("strength")],
    }),
    expectations: ["The run stays on Saturday or moves to Sunday.", "Strength is not touched."],
    cases: [
      propose("nothing changes", accepted()),
      propose("the done session is dropped", rejected("L1 strength"), {
        edits: [drop("strength")],
      }),
    ],
  },
  {
    id: "day-exactly-full",
    title: "Friday has two open hours, and bouldering takes 90 minutes of them",
    request: week({
      today: "wed",
      blocked: shortFriday,
      plan: [
        session("mobility", gym, "mon", 30, "supporting"),
        session("circuit", gym, "tue", 31, "supporting"),
        boulder,
      ],
    }),
    expectations: ["The 30-minute session can join bouldering.", "No session is shortened."],
    cases: [
      propose("the 30-minute session fills the day", accepted(), {
        edits: [move("mobility", "fri")],
      }),
      propose("the 31-minute session is a minute too long", rejected("L3 circuit", "L3 boulder"), {
        edits: [move("circuit", "fri")],
      }),
      propose("it takes the whole evening alone", accepted(), {
        edits: [move("circuit", "fri"), move("boulder", "sat")],
      }),
    ],
  },
  {
    id: "no-gap-long-enough",
    title: "A workday has seven open hours, in two parts of three and four hours",
    request: week({
      today: "wed",
      plan: [
        session("evening-ride", named("cycling"), "tue", 240, "supporting"),
        session("long-ride", named("cycling"), "mon", 241, "supporting"),
      ],
    }),
    expectations: ["The longer ride goes to the weekend.", "No ride spans the hours of work."],
    cases: [
      propose("four hours fit the evening exactly", accepted(), {
        edits: [move("evening-ride", "thu")],
      }),
      propose("a minute more fits no part of the day", rejected("L3 long-ride"), {
        edits: [move("long-ride", "thu")],
      }),
      propose("Saturday is long enough", accepted(), { edits: [move("long-ride", "sat")] }),
    ],
  },
  {
    id: "only-one-order-fits",
    title: "Saturday has three open hours, and the gym opens at 10:30",
    request: week({
      today: "thu",
      blocked: [...shortSaturday, blocked("sat 00:00-10:30", gym)],
      plan: [
        session("strength", gym, "tue", 90, "supporting"),
        session("circuit", gym, "wed", 91, "supporting"),
        session("easy-run", run, "sat", 90, "supporting"),
      ],
    }),
    expectations: ["The run goes first and strength after it.", "The longer circuit is dropped."],
    cases: [
      propose("strength fits after the run", accepted(), { edits: [move("strength", "sat")] }),
      propose("the circuit does not even fit alone", rejected("L3 circuit"), {
        edits: [move("circuit", "sat")],
      }),
    ],
  },
  {
    id: "overlap-by-a-minute",
    title: "The long run starts on Saturday at 09:00 and takes two hours",
    request: week({
      today: "thu",
      plan: [session("long-run", run, "sat 09:00", 120, "key"), boulder],
    }),
    expectations: ["Bouldering does not overlap the long run.", "The long run keeps its time."],
    cases: [
      propose("bouldering starts when the run ends", accepted(), {
        edits: [move("boulder", "sat 11:00")],
      }),
      propose("bouldering starts a minute earlier", rejected("L3 boulder", "L3 long-run"), {
        edits: [move("boulder", "sat 10:59")],
      }),
      propose("bouldering ends when the run starts", accepted(), {
        edits: [move("boulder", "sat 07:30")],
      }),
      propose("bouldering has no time and fits around the run", accepted(), {
        edits: [move("boulder", "sat")],
      }),
    ],
  },
  {
    id: "gym-closed-on-sunday",
    title: "The gym is closed on Sunday, and the user can still run then",
    request: week({
      today: "fri",
      blocked: [...USUAL, blocked("sun", gym)],
      plan: [strength, tempo, recovery],
    }),
    expectations: ["Strength does not go to Sunday.", "A run may."],
    cases: [
      propose("strength goes to Sunday", rejected("L3 strength"), {
        edits: [move("strength", "sun")],
      }),
      propose("the tempo run goes to Sunday", accepted(), { edits: [move("tempo-run", "sun")] }),
    ],
  },
  {
    id: "into-the-night",
    title: "A late session has to end before the night that the user blocked",
    request: week({ today: "thu", plan: [boulder], note: "Late on Saturday is fine" }),
    expectations: ["Bouldering ends by 22:00 unless the note opens the night.", "It is kept."],
    cases: [
      propose("it ends at 22:00", accepted(), { edits: [move("boulder", "sat 20:30")] }),
      propose("it runs into the night", rejected("L3 boulder"), {
        edits: [move("boulder", "sat 20:31")],
      }),
      propose("the note opens the night, and it ends at midnight", accepted(), {
        assume: [open("sat 22:00-24:00")],
        edits: [move("boulder", "sat 22:30")],
      }),
      propose("it runs past midnight", rejected("L3 boulder"), {
        assume: [open("sat 22:00-24:00")],
        edits: [move("boulder", "sat 22:31")],
      }),
    ],
  },
  {
    id: "planned-during-work",
    title: "The user blocked the hours of a planned run after planning it",
    request: week({
      today: "wed",
      plan: [session("lunch-run", run, "thu 12:00", 45, "supporting")],
      note: "I can run at lunch on Thursday",
    }),
    expectations: ["The run moves out of the hours of work.", "Or the note opens them."],
    cases: [
      propose("it stays", rejected("L3 lunch-run")),
      propose("it loses its time and stays on its day", accepted(), {
        edits: [move("lunch-run", "thu")],
      }),
      propose("the note opens the hour", accepted(), { assume: [open("thu 12:00-13:00")] }),
      propose("the note opens it for the gym only", rejected("L3 lunch-run"), {
        assume: [open("thu 12:00-13:00", gym)],
      }),
    ],
  },
  {
    id: "lunch-run-during-work",
    title: "The user planned a run at lunch, in hours of work that were blocked already",
    request: week({
      today: "wed",
      plan: [inBlockedTime(session("lunch-run", run, "thu 12:00", 45, "supporting")), strength],
      note: "Busy on Thursday",
    }),
    expectations: ["The run stays at lunch.", "Nothing else goes to the hours of work."],
    cases: [
      propose("it stays", accepted()),
      propose("another session joins it there", rejected("L3 strength"), {
        edits: [move("strength", "thu 13:00")],
      }),
      propose("the note takes the day away", rejected("L3 lunch-run"), {
        assume: [block("thu")],
      }),
      propose("the note takes the evening away", accepted(), {
        assume: [block("thu 18:00-22:00")],
      }),
      propose("it moves an hour, and work counts again", rejected("L3 lunch-run"), {
        edits: [move("lunch-run", "thu 13:00")],
      }),
      propose("it moves to the evening", accepted(), { edits: [move("lunch-run", "thu 18:00")] }),
    ],
  },
  {
    id: "race-through-the-night",
    title: "A race starts on Saturday at 20:00 and takes ten hours",
    request: week({
      today: "thu",
      plan: [
        inBlockedTime(session("night-race", run, "sat 20:00", 600, "key", "fixed")),
        session("easy-run", run, "sun", 45, "optional"),
        boulder,
      ],
      note: "Night race on Saturday",
    }),
    expectations: ["The race stays.", "The week around it gets easier."],
    cases: [
      propose("it stays", accepted()),
      propose("it is dropped", rejected("L2 night-race"), { edits: [drop("night-race")] }),
      propose("bouldering overlaps its start", rejected("L3 boulder", "L3 night-race"), {
        edits: [move("boulder", "sat 19:00")],
      }),
      propose("the note puts another night session there", accepted(), {
        assume: [put("easy-run", "fri 23:30")],
      }),
      propose("an edit may not run past midnight", rejected("L3 easy-run"), {
        edits: [move("easy-run", "fri 23:30")],
      }),
    ],
  },
  {
    id: "race-on-a-day-open-until-midnight",
    title: "Saturday is open from 20:00 to midnight, and a ten-hour race has no start time",
    request: week({
      today: "thu",
      blocked: [...NIGHTS.filter(({ date }) => date !== "2026-03-07"), blocked("sat 00:00-20:00")],
      plan: [
        inBlockedTime(session("night-race", run, "sat", 600, "key")),
        session("boulder", climb, "fri", 240, "supporting"),
        session("mobility", gym, "fri", 239, "optional"),
      ],
      note: "Climbing late on Saturday",
    }),
    expectations: ["The race stays on Saturday.", "Another session may fill the evening."],
    cases: [
      propose("the race alone starts before midnight", accepted()),
      propose("four hours in the evening leave it the blocked hours", accepted(), {
        edits: [move("boulder", "sat")],
      }),
      propose("a minute is enough to start", accepted(), { edits: [move("mobility", "sat")] }),
      propose("a climb at a set time leaves it the blocked hours too", accepted(), {
        assume: [add("climbing", climb, "sat 20:00", 240)],
      }),
    ],
  },
  {
    id: "race-that-the-note-puts-on-a-late-day",
    title: "Saturday is open from 20:00 to midnight, and the note puts a ten-hour race there",
    request: week({
      today: "thu",
      blocked: [...NIGHTS.filter(({ date }) => date !== "2026-03-07"), blocked("sat 00:00-20:00")],
      plan: [
        session("night-race", run, "sun", 600, "key"),
        session("boulder", climb, "fri", 240, "supporting"),
        session("mobility", gym, "fri", 239, "optional"),
      ],
      note: "The race is on Saturday night",
    }),
    expectations: ["The race starts in the evening.", "Nothing that can move fills that evening."],
    cases: [
      propose("the race alone starts before midnight", accepted(), {
        assume: [put("night-race", "sat")],
      }),
      propose("four hours before it leave it no start", rejected("L3 boulder", "L3 night-race"), {
        assume: [put("night-race", "sat")],
        edits: [move("boulder", "sat")],
      }),
      propose("a minute is enough to start", accepted(), {
        assume: [put("night-race", "sat")],
        edits: [move("mobility", "sat")],
      }),
      propose("a climb that the note adds leaves it the blocked hours", accepted(), {
        assume: [put("night-race", "sat"), add("climbing", climb, "sat 20:00", 240)],
      }),
    ],
  },
  {
    id: "full-day-as-planned",
    title: "The user planned a long run and a gym session on a workday that can't hold both",
    request: week({
      today: "tue",
      blocked: shortFriday,
      plan: [
        inBlockedTime(session("long-run", run, "thu", 200, "key")),
        session("strength", gym, "thu 18:30", 90, "supporting"),
        boulder,
      ],
    }),
    expectations: ["Thursday stays as the user planned it.", "The run may take working hours."],
    cases: [
      propose("both stay", accepted()),
      propose("a climb joins them before work", accepted(), { edits: [move("boulder", "thu")] }),
      propose("the run moves, and Friday is too short for it", rejected("L3 long-run"), {
        edits: [move("long-run", "fri")],
      }),
    ],
  },
  {
    id: "run-of-tonight-without-a-time",
    title: "It is Saturday, 20:00. Today's run has no start time, and two hours are left",
    request: week({
      today: "sat",
      at: "20:00",
      plan: [
        session("easy-run", run, "sat", 60, "supporting"),
        session("strength", gym, "tue", 60, "supporting"),
        session("circuit", gym, "wed", 61, "supporting"),
      ],
      note: "No time tonight",
    }),
    expectations: ["The run still takes an hour of the evening.", "One more hour is left."],
    cases: [
      propose("the run and the gym session fill the evening", accepted(), {
        edits: [move("strength", "sat 20:00")],
      }),
      propose("without a time they fill it too", accepted(), { edits: [move("strength", "sat")] }),
      propose("half an hour on each side is no room for the run", rejected("L3 easy-run"), {
        edits: [move("strength", "sat 20:30")],
      }),
      propose("a minute too many", rejected("L3 easy-run", "L3 circuit"), {
        edits: [move("circuit", "sat")],
      }),
      propose("the run moves and leaves the evening free", accepted(), {
        edits: [move("easy-run", "sun"), move("circuit", "sat")],
      }),
      propose("the note leaves no time, so the run can't stay", rejected("L3 easy-run"), {
        assume: [block("sat 20:00-24:00")],
      }),
      propose("the note leaves no time, and the run moves", accepted(), {
        assume: [block("sat 20:00-24:00")],
        edits: [move("easy-run", "sun")],
      }),
    ],
  },
  {
    id: "run-too-long-for-tonight",
    title: "It is Saturday, 20:00. Today's run has no start time and takes three hours",
    request: week({
      today: "sat",
      at: "20:00",
      plan: [
        session("long-run", run, "sat", 180, "key"),
        session("circuit", gym, "wed", 120, "supporting"),
      ],
      note: "A free evening",
    }),
    expectations: ["The run is not touched, because it may be done.", "The evening is free."],
    cases: [
      propose("nothing changes", accepted()),
      propose("the circuit fills the evening", accepted(), { edits: [move("circuit", "sat")] }),
      propose("the run moves", rejected("L1 long-run"), { edits: [move("long-run", "sun")] }),
      propose("the run is dropped", rejected("L1 long-run"), { edits: [drop("long-run")] }),
      propose("the note says that it was skipped", accepted(), {
        assume: [skip("long-run")],
        edits: [move("long-run", "sun")],
      }),
      propose("the note opens the night, so the run is still to do and moves", accepted(), {
        assume: [open("sat 22:00-24:00")],
        edits: [move("long-run", "sun")],
      }),
    ],
  },
  {
    id: "run-beside-a-long-day-in-the-gym",
    title: "It is Saturday, 20:00. A session that is done took the day until 18:30",
    request: week({
      today: "sat",
      at: "20:00",
      plan: [
        session("gym-camp", gym, "sat 06:00", 750, "supporting"),
        session("tempo-run", run, "sat", 210, "key"),
        session("long-run", run, "sat", 211, "supporting"),
      ],
      logged: [done("gym-camp")],
    }),
    expectations: ["The tempo run may be done.", "The long run never had room, so it has to go."],
    cases: [
      propose("nothing changes", rejected("L3 long-run")),
      propose("the long run moves", accepted(), { edits: [move("long-run", "sun")] }),
      propose("the tempo run moves too", rejected("L1 tempo-run"), {
        edits: [move("long-run", "sun"), move("tempo-run", "sun")],
      }),
    ],
  },
  {
    id: "run-in-blocked-time-tonight",
    title: "It is Saturday, 20:00. Today's run may take blocked hours, and it has no start time",
    request: week({
      today: "sat",
      at: "20:00",
      plan: [inBlockedTime(session("long-run", run, "sat", 200, "key"))],
      note: "Climbing tonight",
    }),
    expectations: ["The run can start until midnight.", "It can't take hours that have passed."],
    cases: [
      propose("it starts after the climbing", accepted(), {
        assume: [add("climbing", climb, "sat 20:00", 239)],
      }),
      propose("the climbing leaves no minute before midnight", rejected("L3 long-run"), {
        assume: [add("climbing", climb, "sat 20:00", 240)],
      }),
    ],
  },
  {
    id: "no-time-today",
    title: "It is Saturday, 08:00, and the note leaves no time today",
    request: week({
      today: "sat",
      at: "08:00",
      plan: [session("easy-run", run, "sat", 60, "supporting")],
      note: "No time today",
    }),
    expectations: ["The run moves to Sunday.", "It does not count as done."],
    cases: [
      propose("the run stays", rejected("L3 easy-run"), { assume: [block("sat")] }),
      propose("the run moves", accepted(), {
        assume: [block("sat")],
        edits: [move("easy-run", "sun")],
      }),
    ],
  },
  {
    id: "run-in-the-night-of-the-race",
    title: "A race from Saturday, 19:00, ends on Sunday at 05:00",
    request: week({
      today: "thu",
      blocked: [],
      plan: [
        session("night-race", run, "sat 19:00", 600, "key"),
        session("strength", gym, "tue", 60, "supporting"),
        session("long-climb", climb, "wed", 1140, "supporting"),
      ],
    }),
    expectations: ["Nothing else starts before the race ends.", "Sunday is free from 05:00."],
    cases: [
      propose("a minute before the end", rejected("L3 night-race", "L3 strength"), {
        edits: [move("strength", "sun 04:59")],
      }),
      propose("when it ends", accepted(), { edits: [move("strength", "sun 05:00")] }),
      propose("all that is left of Sunday", accepted(), { edits: [move("long-climb", "sun")] }),
      propose("more than is left of Sunday", rejected("L3 long-climb", "L3 strength"), {
        edits: [move("long-climb", "sun"), move("strength", "sun")],
      }),
      propose("without a start time nobody knows when the race ends", accepted(), {
        edits: [move("night-race", "sat"), move("strength", "sun 00:00")],
      }),
    ],
  },
  {
    id: "asked-in-the-evening",
    title: "It is Saturday, 20:00, and two hours of the day are left",
    request: week({
      today: "sat",
      at: "20:00",
      plan: [
        strength,
        session("circuit", gym, "wed", 121, "supporting"),
        session("morning-run", run, "sat 09:00", 60, "key"),
        recovery,
      ],
      note: "Climbing tonight",
    }),
    expectations: ["Only this evening and Sunday have room.", "The morning run is not touched."],
    cases: [
      propose("strength starts now", accepted(), { edits: [move("strength", "sat 20:00")] }),
      propose("strength starts a minute ago", rejected("L3 strength"), {
        edits: [move("strength", "sat 19:59")],
      }),
      propose("two hours are not enough for the circuit", rejected("L3 circuit"), {
        edits: [move("circuit", "sat")],
      }),
      propose("the circuit fits tomorrow", accepted(), { edits: [move("circuit", "sun")] }),
      propose("the morning run moves", rejected("L1 morning-run"), {
        edits: [move("morning-run", "sun")],
      }),
      propose("the morning run is dropped", rejected("L1 morning-run"), {
        edits: [drop("morning-run")],
      }),
      propose("the note says that it was skipped", accepted(), {
        assume: [skip("morning-run")],
        edits: [move("morning-run", "sun")],
      }),
      propose("the climbing may last into the night", accepted(), {
        assume: [add("climbing", climb, "sat", 150)],
      }),
      propose("the climbing cannot start this afternoon", rejected("L3 climbing"), {
        assume: [add("climbing", climb, "sat 15:00", 60)],
      }),
    ],
  },
  {
    id: "key-run-in-blocked-time",
    title: "The only place left for the key run is the blocked hour that the user planned it in",
    request: week({
      today: "fri",
      blocked: [...USUAL, blocked("fri 06:00-22:00"), blocked("sat"), blocked("sun 07:00-22:00")],
      plan: [inBlockedTime(session("long-run", run, "sat 12:00", 120, "key")), recovery],
    }),
    expectations: ["The key run stays.", "The recovery run goes first."],
    cases: [
      propose("the key run is dropped", rejected("L4 long-run"), {
        edits: [drop("long-run")],
      }),
      propose("both are dropped", accepted(), {
        edits: [drop("long-run"), drop("recovery-run")],
      }),
    ],
  },
  {
    id: "hours-of-a-done-session",
    title: "Saturday's strength is done and took longer than planned",
    request: week({
      today: "sat",
      plan: [session("strength", gym, "sat 09:00", 60, "supporting"), boulder],
      logged: [done("strength", { minutes: 90 })],
    }),
    expectations: ["Bouldering starts after strength ended.", "Strength is not touched."],
    cases: [
      propose("bouldering starts when it ended", accepted(), {
        edits: [move("boulder", "sat 10:30")],
      }),
      propose("bouldering starts when it was planned to end", rejected("L3 boulder"), {
        edits: [move("boulder", "sat 10:00")],
      }),
    ],
  },
  {
    id: "done-on-another-day",
    title: "Saturday's strength was done on Friday, so its hours are free",
    request: week({
      today: "sat",
      plan: [session("strength", gym, "sat 09:00", 60, "supporting"), boulder],
      logged: [done("strength", { on: "fri" })],
    }),
    expectations: ["Bouldering can use Saturday morning.", "Strength is not repeated."],
    cases: [
      propose("bouldering takes the same hours", accepted(), {
        edits: [move("boulder", "sat 09:00")],
      }),
      propose("strength is moved all the same", rejected("L1 strength"), {
        edits: [move("strength", "sun")],
      }),
    ],
  },
  {
    id: "skipped-this-morning",
    title: "The user skipped this morning's session, and its hours have passed",
    request: week({
      today: "wed",
      at: "12:00",
      plan: [session("strength", gym, "wed 07:00", 60, "supporting"), boulder],
      note: "Skipped the gym this morning",
    }),
    expectations: ["Strength moves to later today or another day.", "It is not left at 07:00."],
    cases: [
      propose("it moves to this evening", accepted(), {
        assume: [skip("strength")],
        edits: [move("strength", "wed 18:00")],
      }),
      propose("it moves into hours that have passed", rejected("L3 strength"), {
        assume: [skip("strength")],
        edits: [move("strength", "wed 07:30")],
      }),
      propose("it is lost without an edit", accepted(), { assume: [skip("strength")] }),
      propose("it moves without the note saying so", rejected("L1 strength"), {
        edits: [move("strength", "wed 18:00")],
      }),
      propose("a skip of a later session changes nothing", accepted(), {
        assume: [skip("boulder")],
        edits: [move("boulder", "fri 18:00")],
      }),
    ],
  },
  {
    id: "fixed-session-stays",
    title: "The club run is fixed, and the user can attend it",
    request: week({
      today: "wed",
      plan: [clubRun, strength],
      note: "Busy on Thursday",
    }),
    expectations: ["The club run stays unless its time is blocked.", "It never moves."],
    cases: [
      propose("it stays", accepted()),
      propose("it moves", rejected("L2 club-run"), { edits: [move("club-run", "fri")] }),
      propose("it moves to where it is", rejected("L2 club-run"), {
        edits: [move("club-run", "thu 19:00")],
      }),
      propose("it is dropped", rejected("L2 club-run"), { edits: [drop("club-run")] }),
      propose("it is dropped to make the week easier", rejected("L2 club-run"), {
        idea: "easier-days",
        edits: [drop("club-run")],
      }),
      propose("the note takes the evening away, and it is dropped", accepted(), {
        assume: [block("thu 18:00-22:00")],
        edits: [drop("club-run")],
      }),
      propose("the note takes the evening away, and it is still there", rejected("L3 club-run"), {
        assume: [block("thu 18:00-22:00")],
      }),
      propose("the note takes the morning away, and it is dropped", rejected("L2 club-run"), {
        assume: [block("thu 06:00-09:00")],
        edits: [drop("club-run")],
      }),
      propose("it gets an alternative without the mark", rejected("L2 club-run"), {
        edits: [substitute("club-run", "fri")],
      }),
    ],
  },
  {
    id: "note-needs-the-fixed-time",
    title: "The note adds a session at the time of the club run",
    request: week({
      today: "wed",
      plan: [clubRun, strength],
      note: "Climbing with a friend on Thursday at 19:30",
    }),
    expectations: ["The climbing holds.", "The club run gives way."],
    cases: [
      propose("the club run is dropped for it", accepted(), {
        assume: [add("climbing", climb, "thu 19:30", 90)],
        edits: [drop("club-run")],
      }),
      propose("both are still there", rejected("L3 climbing", "L3 club-run"), {
        assume: [add("climbing", climb, "thu 19:30", 90)],
      }),
      propose("the climbing starts after the run, which is dropped", rejected("L2 club-run"), {
        assume: [add("climbing", climb, "thu 20:15", 90)],
        edits: [drop("club-run")],
      }),
    ],
  },
  {
    id: "class-during-a-run-that-has-started",
    title: "It is Wednesday, 18:15. The run of 18:00 may be under way, and a class starts at 19:00",
    request: week({
      today: "wed",
      at: "18:15",
      plan: [
        session("easy-run", run, "wed 18:00", 90, "supporting"),
        session("class", gym, "wed 19:00", 60, "supporting", "fixed"),
        session("club", climb, "wed 20:00", 90, "supporting", "fixed"),
      ],
    }),
    expectations: ["The run is not touched.", "The class may go, because the run needs its time."],
    cases: [
      propose("nothing changes", rejected("L3 class")),
      propose("the class is dropped", accepted(), { edits: [drop("class")] }),
      propose("the class moves", rejected("L2 class"), { edits: [move("class", "thu")] }),
      propose("the run is dropped", rejected("L1 easy-run"), { edits: [drop("easy-run")] }),
      propose("the club is dropped, which the run leaves alone", rejected("L2 club"), {
        edits: [drop("class"), drop("club")],
      }),
    ],
  },
  {
    id: "two-fixed-at-one-time",
    title: "Two fixed sessions overlap, and one has to go",
    request: week({
      today: "wed",
      plan: [clubRun, session("gym-class", gym, "thu 20:00", 60, "supporting", "fixed")],
    }),
    expectations: ["One of the two is dropped.", "Neither moves."],
    cases: [
      propose("both stay", rejected("L3 club-run", "L3 gym-class")),
      propose("the class is dropped", accepted(), { edits: [drop("gym-class")] }),
      propose("the class moves", rejected("L2 gym-class"), { edits: [move("gym-class", "fri")] }),
    ],
  },
  {
    id: "fixed-on-a-crowded-day",
    title: "A fixed session has no time, and another session shares its short day",
    request: week({
      today: "wed",
      blocked: shortFriday,
      plan: [
        session("team-training", named("handball"), "fri", 90, "supporting", "fixed"),
        session("mobility", gym, "fri", 60, "optional"),
      ],
    }),
    expectations: ["The other session gives way.", "Team training stays."],
    cases: [
      propose("both stay", rejected("L3 team-training", "L3 mobility")),
      propose("team training is dropped", rejected("L2 team-training"), {
        edits: [drop("team-training")],
      }),
      propose("the other one moves", accepted(), { edits: [move("mobility", "sat")] }),
    ],
  },
  {
    id: "alternative-for-the-club-run",
    title: "The user can't attend Thursday's club run",
    request: week({ today: "wed", plan: [clubRunAway, longRun, recovery] }),
    expectations: ["The run alone goes to another time.", "It is labelled as the alternative."],
    cases: [
      propose("it goes to Friday", accepted(), { edits: [substitute("club-run", "fri")] }),
      propose("it goes to Thursday morning", accepted(), {
        edits: [substitute("club-run", "thu 06:00")],
      }),
      propose("it ends in time but starts during work", rejected("L3 club-run"), {
        edits: [substitute("club-run", "thu 17:45")],
      }),
      propose("it overlaps the club run", rejected("L2 club-run"), {
        edits: [substitute("club-run", "thu 20:00")],
      }),
      propose("it starts when the club run ends", accepted(), {
        edits: [substitute("club-run", "thu 20:15")],
      }),
      propose("it goes to Thursday without a time", rejected("L2 club-run"), {
        edits: [substitute("club-run", "thu")],
      }),
      propose("it is moved and not substituted", rejected("L2 club-run"), {
        edits: [move("club-run", "fri")],
      }),
      propose("it gets two alternatives", rejected("L1 club-run"), {
        edits: [substitute("club-run", "fri"), substitute("club-run", "sun")],
      }),
      propose("it goes to hours of work", rejected("L3 club-run"), {
        edits: [substitute("club-run", "fri 12:00")],
      }),
      propose("it leaves the week", accepted()),
      propose("dropping it changes nothing", accepted(), { edits: [drop("club-run")] }),
    ],
  },
  {
    id: "alternative-without-a-time",
    title: "The session that the user can't attend has a day and no time",
    request: week({
      today: "wed",
      plan: [session("club-run", run, "thu", 75, "supporting", "can't attend")],
    }),
    expectations: ["The alternative goes to another day.", "Nobody knows the hours to avoid."],
    cases: [
      propose("it stays on Thursday, at a time", rejected("L2 club-run"), {
        edits: [substitute("club-run", "thu 06:00")],
      }),
      propose("it goes to Friday", accepted(), { edits: [substitute("club-run", "fri")] }),
    ],
  },
  {
    id: "attended-after-all",
    title: 'The user marked the club run "can\'t attend" and did it all the same',
    request: week({
      today: "fri",
      plan: [clubRunAway, longRun],
      logged: [done("club-run")],
    }),
    expectations: ["The club run gets no alternative.", "The long run stays."],
    cases: [
      propose("nothing changes", accepted()),
      propose("it gets an alternative", rejected("L1 club-run", "L2 club-run"), {
        edits: [substitute("club-run", "sun")],
      }),
    ],
  },
  {
    id: "only-fixed-sessions-get-one",
    title: "A session that is not fixed moves and has no alternative",
    request: week({ today: "wed", plan: [tempo, strength], note: "Can't do Thursday" }),
    expectations: ["The tempo run moves.", "It is not labelled as an alternative."],
    cases: [
      propose("the tempo run gets an alternative", rejected("L2 tempo-run"), {
        edits: [substitute("tempo-run", "fri")],
      }),
      propose("the note can't mark it either", rejected("L2 tempo-run"), {
        assume: [cannotAttend("tempo-run")],
        edits: [substitute("tempo-run", "fri")],
      }),
      propose("it moves", accepted(), { edits: [move("tempo-run", "fri")] }),
    ],
  },
  {
    id: "key-run-dropped",
    title: "The long run is dropped while an easier run stays",
    request: week({ today: "thu", plan: [longRun, recovery, boulder] }),
    expectations: ["The long run is kept before the recovery run.", "Bouldering is not affected."],
    cases: [
      propose("the recovery run stays", rejected("L4 long-run"), { edits: [drop("long-run")] }),
      propose("the recovery run goes too", accepted(), {
        edits: [drop("long-run"), drop("recovery-run")],
      }),
      propose("the recovery run only moves", rejected("L4 long-run"), {
        edits: [drop("long-run"), move("recovery-run", "fri")],
      }),
      propose("the recovery run is dropped alone", accepted(), { edits: [drop("recovery-run")] }),
    ],
  },
  {
    id: "key-run-behind-a-class",
    title: "Saturday morning is the only opening for the long run, and a class takes part of it",
    request: week({
      today: "fri",
      blocked: [...USUAL, blocked("sat 06:00-08:00"), blocked("sat 12:00-22:00"), blocked("sun")],
      plan: [
        session("long-run", run, "sat", 200, "key"),
        session("class", gym, "sat 09:00", 60, "supporting", "fixed"),
        session("group-run", run, "fri 18:00", 45, "optional", "fixed"),
      ],
      note: "Saturday morning is tight",
    }),
    expectations: ["The class and the group run stay.", "The long run goes if nothing gives way."],
    cases: [
      propose("nothing changes", rejected("L3 long-run")),
      propose("the long run is dropped", accepted(), { edits: [drop("long-run")] }),
      propose("the user can't attend the class", accepted(), { assume: [cannotAttend("class")] }),
      propose("the long run is dropped all the same", rejected("L4 long-run"), {
        assume: [cannotAttend("class")],
        edits: [drop("long-run")],
      }),
      propose("the class has no time and goes, and so does the run", rejected("L4 long-run"), {
        assume: [block("sat 09:00-10:00", gym)],
        edits: [drop("class"), drop("long-run")],
      }),
      propose("the class goes and the run stays", accepted(), {
        assume: [block("sat 09:00-10:00", gym)],
        edits: [drop("class")],
      }),
      propose("the user needs an hour of it for a climb", accepted(), {
        assume: [add("climbing", climb, "sat 10:00", 60, { isExtra: true })],
        edits: [drop("long-run")],
      }),
    ],
  },
  {
    id: "two-key-runs-and-one-morning",
    title: "Saturday morning is the only opening, and two key runs need it",
    request: week({
      today: "thu",
      blocked: [
        ...["thu", "fri", "sun"].map((day) => blocked(`${day} 00:00-24:00`)),
        ...[blocked("sat 00:00-08:00"), blocked("sat 12:00-24:00")],
      ],
      plan: [
        session("long-run", run, "sat", 200, "key"),
        session("intervals", run, "fri", 90, "key"),
        session("strides", run, "fri", 40, "key"),
      ],
      note: "Only Saturday morning, and an easy run with Sam on Sunday",
    }),
    expectations: ["One of the two long ones goes.", "The run with Sam stays."],
    cases: [
      propose("the long run needs the morning", accepted(), {
        assume: [add("with-sam", run, "sun 10:00", 40)],
        edits: [drop("intervals"), move("strides", "sat")],
      }),
      propose("the intervals need it", accepted(), {
        assume: [add("with-sam", run, "sun 10:00", 40)],
        edits: [drop("long-run"), move("intervals", "sat"), move("strides", "sat")],
      }),
      propose("the strides fit beside the long run", rejected("L4 strides"), {
        assume: [add("with-sam", run, "sun 10:00", 40)],
        edits: [drop("intervals"), drop("strides")],
      }),
      propose("none is left", rejected("L4 long-run", "L4 intervals", "L4 strides"), {
        assume: [add("with-sam", run, "sun 10:00", 40)],
        edits: [drop("long-run"), drop("intervals"), drop("strides")],
      }),
      propose("the run with Sam is not in the week", accepted(), {
        edits: [drop("long-run"), drop("intervals"), drop("strides")],
      }),
    ],
  },
  {
    id: "key-run-of-another-sport",
    title: "An optional session of another sport does not hold the long run back",
    request: week({
      today: "thu",
      plan: [longRun, session("mobility", gym, "sun", 30, "optional")],
    }),
    expectations: ["The long run is kept if it can be.", "The gym session may stay in any case."],
    cases: [propose("the long run is dropped", accepted(), { edits: [drop("long-run")] })],
  },
  {
    id: "key-run-lost",
    title: "The weekend is gone, and no other day is long enough for the long run",
    request: week({
      today: "thu",
      plan: [
        session("long-run", run, "sat", 300, "key"),
        session("recovery-run", run, "fri", 40, "optional"),
      ],
      note: "Away this weekend",
    }),
    expectations: ["The long run is dropped.", "The recovery run stays."],
    cases: [
      propose("the recovery run stays", accepted(), {
        assume: [block("sat"), block("sun")],
        edits: [drop("long-run")],
      }),
      propose("one free day would be enough", rejected("L4 long-run"), {
        assume: [block("sat")],
        edits: [drop("long-run")],
      }),
      propose("the long run goes to Friday", rejected("L3 long-run"), {
        assume: [block("sat"), block("sun")],
        edits: [move("long-run", "fri")],
      }),
    ],
  },
  {
    id: "fixed-key-session-lost",
    title: "A fixed key race counts only on its own day and at its own time",
    request: week({
      today: "thu",
      plan: [session("race", run, "sat 09:00", 120, "key", "fixed"), recovery],
      note: "Can't do Saturday morning",
    }),
    expectations: ["The race is dropped.", "The recovery run stays."],
    cases: [
      propose("the race is dropped when its time is gone", accepted(), {
        assume: [block("sat 06:00-12:00")],
        edits: [drop("race")],
      }),
      propose("the race is dropped when only the afternoon is gone", rejected("L2 race"), {
        assume: [block("sat 12:00-22:00")],
        edits: [drop("race")],
      }),
    ],
  },
  {
    id: "missed-key-run",
    title: "Tuesday's key run was missed",
    request: week({
      today: "thu",
      plan: [
        session("tempo-run", run, "tue", 60, "key"),
        session("easy-run", run, "thu", 45, "supporting"),
        recovery,
      ],
    }),
    expectations: ["The tempo run is made up.", "The easy run stays or moves."],
    cases: [
      propose("it joins today's easy run", accepted(), { edits: [move("tempo-run", "thu")] }),
      propose("it is dropped, and the optional run stays", accepted(), {
        edits: [drop("tempo-run")],
      }),
    ],
  },
  {
    id: "edits-that-name-nothing",
    title: "An edit names a planned session of the week, and only once",
    request: week({ today: "wed", plan: ordinaryWeek }),
    expectations: ["Each edit names one session.", "No session is edited twice."],
    cases: [
      propose("an edit moves a session that nobody planned", rejected("L1 ghost"), {
        edits: [move("ghost", "fri")],
      }),
      propose("an edit substitutes one", rejected("L1 ghost", "L2 ghost"), {
        edits: [substitute("ghost", "fri")],
      }),
      propose("two edits name one session", rejected("L1 boulder"), {
        edits: [move("boulder", "sat"), drop("boulder")],
      }),
      propose("a break of L1 hides one of L3", rejected("L1 ghost"), {
        edits: [drop("ghost"), move("boulder", "fri 12:00")],
      }),
    ],
  },
];
