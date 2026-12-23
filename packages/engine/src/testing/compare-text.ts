import {
  type Assumption,
  type Edit,
  isSessionType,
  isSlotId,
  isSportName,
  type PlannedSessionId,
  type SessionSport,
  type SessionType,
  type SlotId,
} from "../index.ts";
import {
  accepted,
  because,
  done,
  drop,
  giveUp,
  gym,
  move,
  named,
  propose,
  run,
  session,
  skip,
  slot,
  week,
  without,
  withSession,
} from "../scenarios/build.ts";
import { compare } from "./compare.ts";

export const legs = (rating: number) => [{ legs: rating }, { legs: rating }, { legs: rating }];

/** One sport in the plan and another one everywhere else that a sport can stand. */
function compareSports(mine: SessionSport, theirs: SessionSport, title: string): void {
  const slots = [
    slot("tue-pm", "18:00", "19:00", mine),
    slot("fri-pm", "18:00", "19:00", theirs),
    slot("sat-am", "09:00", "11:00", mine, run),
    slot("sun-am", "09:00", "11:00", theirs, run),
  ];
  const request = week({
    today: "wed",
    slots,
    plan: [
      session("match", mine, "tue-pm", 60, "supporting"),
      session("main", mine, "sat-am", 60, "key"),
      session("other", theirs, "sun-am", 60, "optional"),
    ],
    past: [
      { type: "main", sport: theirs, tier: "supporting", ratings: legs(9) },
      { type: "x", sport: theirs, tier: "optional", ratings: legs(9) },
    ],
    note: "About this week",
  });
  const proposals: { edits?: Edit[]; assume?: Assumption[] }[] = [
    {},
    { edits: [move("match", "fri-pm")] },
    { edits: [drop("main")] },
    { assume: [without("sat-am", theirs)] },
    { assume: [withSession("new", mine, "fri-pm", 60, "minutes", "sessionType")] },
    // A second session of a sport on one day, if the two are one sport.
    { assume: [withSession("new", theirs, "sat-am", 60)] },
    { assume: [withSession("new", theirs, "fri-pm", 60), withSession("too", mine, "fri-pm", 60)] },
  ];
  for (const parts of proposals) {
    compare(
      request,
      propose("", accepted(), parts).proposal,
      () => `${title} ${JSON.stringify(parts)}`,
    );
  }
}

/** One session type in the plan and another one in the logged sessions. */
function compareTypes(mine: SessionType, theirs: SessionType, title: string): void {
  const request = week({
    today: "wed",
    plan: [
      session("long-run", run, "sat-am", 60, "key"),
      { ...session("next", run, "sun-am", 60, "optional"), sessionType: mine },
    ],
    past: [
      { type: "long run", sport: run, tier: "key", ratings: legs(9) },
      { type: theirs, sport: run, tier: "supporting", ratings: legs(9) },
    ],
    note: "About this week",
  });
  compare(request, propose("", accepted()).proposal, () => title);
  const added = withSession("new", run, "thu-pm", 60, "sessionType");
  const joining = added.kind === "add-session" ? added.session : undefined;
  if (joining === undefined) return;
  const assume: Assumption[] = [
    { kind: "add-session", session: { ...joining, sessionType: mine } },
  ];
  compare(request, propose("", accepted(), { assume }).proposal, () => `${title}, named`);
}

/** Two sessions and two slots with one ID each, in every place where an ID can stand. */
function compareIds(mine: string, theirs: string, title: string): void {
  const slots = [
    { ...slot("sat-am", "09:00", "11:00", run, gym), id: mine as SlotId },
    { ...slot("sun-am", "09:00", "11:00", run, gym), id: theirs as SlotId },
    slot("thu-pm", "18:00", "20:00", run, gym),
  ];
  const [one, other] = [mine, theirs].map((id) => id as PlannedSessionId);
  if (one === undefined || other === undefined) return;
  const named = (id: string, at: string) => {
    const added = withSession("new", run, at, 60);
    if (added.kind !== "add-session") return added;
    return { ...added, session: { ...added.session, id: id as PlannedSessionId } };
  };
  const first = session("one", run, "sat-am", 60, "key");
  const second = session("one", run, "sun-am", 60, "optional");
  const base = {
    today: "wed",
    slots,
    past: [{ type: "one", sport: run, tier: "key", ratings: legs(9) }],
    note: "About this week",
  } as const;
  const both = week({
    ...base,
    plan: [
      { ...first, id: one, slotId: mine as SlotId },
      { ...second, id: other, slotId: theirs as SlotId },
    ],
  });
  const alone = week({
    ...base,
    plan: [{ ...first, id: one, slotId: mine as SlotId }],
    logged: [done(mine, { on: "tue", legs: 3 })],
  });
  const proposals: Parameters<typeof propose>[2][] = [
    {},
    { because: [because("P2", mine)] },
    { because: [because("P2", theirs)] },
    { edits: [drop(mine)] },
    { edits: [drop(theirs)] },
    { edits: [drop(mine), move(theirs, "thu-pm")] },
    { edits: [move(mine, theirs)] },
    { edits: [move(theirs, mine), move(mine, "thu-pm")] },
    { assume: [giveUp(mine)] },
    { assume: [giveUp(theirs)] },
    { assume: [skip(mine)], edits: [drop(mine)] },
    { assume: [skip(theirs)], edits: [drop(mine)] },
    { assume: [without(mine)] },
    { assume: [without(theirs)] },
    { assume: [named(theirs, "thu-pm")] },
    { assume: [named(mine, theirs)] },
  ];
  for (const parts of proposals) {
    const said = () => `${title} ${JSON.stringify(parts)}`;
    const onDay = { ...both, requestedOn: slots[0]?.date ?? both.requestedOn };
    compare(onDay, propose("", accepted(), parts).proposal, () => `${said()}, today`);
    compare(both, propose("", accepted(), parts).proposal, said);
    compare(alone, propose("", accepted(), parts).proposal, () => `${said()}, alone`);
  }
}

/** Compares two texts in every place where the engine compares labels or IDs. */
export function comparePair(mine: string, theirs: string): void {
  const title = `${JSON.stringify(mine)} and ${JSON.stringify(theirs)}`;
  if (isSportName(mine) && isSportName(theirs)) compareSports(named(mine), named(theirs), title);
  if (isSessionType(mine) && isSessionType(theirs)) compareTypes(mine, theirs, title);
  if (mine !== theirs && isSlotId(mine) && isSlotId(theirs)) compareIds(mine, theirs, title);
}
