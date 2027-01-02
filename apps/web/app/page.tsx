"use client";

import { isCalendarDate } from "@rally/engine";
import { useEffect, useRef, useState } from "react";
import {
  confirmed,
  type Editing,
  editingOf,
  enterField,
  filledPlan,
  followed,
  type Half,
  isChanged,
  landingOf,
  rebased,
  refreshed,
  storedHalf,
  switchTo,
} from "../lib/editing";
import {
  choose,
  type Draft,
  emptySession,
  enter,
  type NewSession,
  type Open,
  placeOf,
  type SessionKind,
  settleDrafts,
  typesIn,
  unsavedIn,
  viewOf,
} from "../lib/ground";
import {
  ANSWER_MS,
  type Attempt,
  afterLog,
  type FoundLog,
  findLog,
  holds,
  holdsSession,
  LOG_DELETED,
  moveLink,
  newSessionId,
  saveAttempt,
  saveLog,
  saveUnplanned,
  UNCONFIRMED,
} from "../lib/log-entry";
import {
  changeLog,
  changePlan,
  deleteLog,
  deletePlan,
  holdsPlan,
  planRefusal,
  UNREAD,
} from "../lib/session-change";
import { localDay, weekOf } from "../lib/week";
import {
  compareWeek,
  type ListedLog,
  type ListedPlan,
  type ListedTotal,
  listedPlan,
  logOn,
  readTotals,
  type WeekEntry,
  type WeekRecord,
  weekResponse,
} from "../lib/week-record";
import { totalsOf } from "../lib/week-stack";
import { DayNutrition, WeekNutrition } from "./day-nutrition";
import { DELETE, EditForm, QUESTION } from "./edit-form";
import { ADD, Ground, type GroundForm, NoEarlyTaps, TITLE } from "./ground";
import { Icon } from "./icons";
import { dateName } from "./labels";
import { Masthead } from "./masthead";
import { movedWords } from "./moved-words";
import { SessionForm } from "./session-form";
import { dateId, WeekStack } from "./week-stack";
import "./plan.css";

/** The dates of a week. The year shows when the week is not wholly in this one. */
function datesOf({ from, to, today }: ReturnType<typeof weekOf>, month: "long" | "short") {
  const thisYear = [from, to].every((day) => day.slice(0, 4) === today.slice(0, 4));
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    timeZone: "UTC",
    ...(thisYear ? { month } : { month: "short", year: "numeric" }),
  })
    .formatRange(new Date(from), new Date(to))
    .replace(/\s*–\s*/, "–");
}
async function failure(response: Response) {
  if (response.status === 404) return "This session is no longer available.";
  if (response.status !== 400) return "The change was not saved.";
  return planRefusal(await response.json().catch(() => null));
}

async function readList(
  path: string,
  { from, to }: { from: string; to: string },
  signal: AbortSignal,
): Promise<unknown> {
  const response = await fetch(`/api/${path}?from=${from}&to=${to}`, { signal, cache: "no-store" });
  if (!response.ok) throw new Error();
  return response.json();
}

/** The button that reads a week again. */
const RETRY = "retry-week";

/** What to say about a log that a week shows as saved, though no answer said so. */
function savedWords({ sessionType, date }: ListedLog, changed: boolean) {
  const logged = `${sessionType} on ${dateName(date)} was logged.`;
  return changed ? `${logged} The card held other values, and they were not saved.` : logged;
}

/** What to say about a planned session that an earlier try saved with other values. */
function plannedWords({ sessionType, date }: ListedPlan) {
  return `${sessionType} on ${dateName(date)} was planned. The form held other values, and they were not saved.`;
}

const LOOKING = "Looking for the log…";

/** What to say about a log that was looked for, by what its form held. */
function settledWords(found: FoundLog, draft: NewSession) {
  if (found === "not-saved") return "The session was not logged.";
  if (found === "deleted") return LOG_DELETED;
  if (found === "unknown") return UNCONFIRMED;
  return savedWords(found, !holdsSession(found, new Map(Object.entries(draft))));
}

const PLAN_GONE = "The planned session is not in the record any more.";

export default function HomePage() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? <Plan /> : <Masthead />;
}

function Plan() {
  const [week, setWeek] = useState(() => weekOf());
  const [record, setRecord] = useState<WeekRecord | "loading" | "failed">("loading");
  // Read apart from the sessions, so slow or failed totals never hold the week back.
  const [totals, setTotals] = useState<ListedTotal[] | "loading" | "failed">("loading");
  const [totalsReads, setTotalsReads] = useState(0);
  const [open, setOpen] = useState<Open | undefined>(() => ({ day: week.today }));
  const [adding, setAdding] = useState<NewSession>();
  const [editing, setEditing] = useState<Editing>();
  // Kept by plan, so that looking at another day does not lose what was entered.
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  // The id that the open form saves a planned session under, until one is confirmed. Its draft has
  // another one for a log, because one form can have saved both.
  const planId = useRef("");
  // The kind that the open form tried last, which its words are about.
  const triedKind = useRef<SessionKind>(undefined);
  // What the open form sent, and what a closed one had sent, when it can have been saved unseen.
  const tried = useRef<NewSession>(undefined);
  const kept = useRef<NewSession>(undefined);
  // What a read of the week said during a save, whose own words would replace it.
  const meanwhile = useRef(new Map<string, string>());
  // What was said about a lost log that was found. The next form repeats it, or it could be entered
  // again by someone who did not see it.
  const foundWords = useRef<{ id: string; words: string }>(undefined);
  // The logs that a week listed, by id. They answer a look that failed.
  const listed = useRef(new Map<string, ListedLog>());
  // The form as it is now, for a read of the week that began before.
  const formNow = useRef(adding);
  // Whether a week showed the log of the open form after its last try, whose words are old then.
  const [formSettled, setFormSettled] = useState(false);

  useEffect(() => {
    formNow.current = adding;
  }, [adding]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string>();
  const focusNext = useRef<string>(undefined);
  // Counts the reads that follow a save. One that began before is older, whenever it is answered.
  const readsBack = useRef(0);

  useEffect(() => {
    if (focusNext.current === undefined) return;
    const target = document.getElementById(focusNext.current);
    if (target === null || target.matches(":disabled")) {
      // It waits for a read or a save. Whoever moves the focus meanwhile keeps it.
      const drop = () => {
        focusNext.current = undefined;
      };
      document.addEventListener("focusin", drop);
      return () => document.removeEventListener("focusin", drop);
    }
    focusNext.current = undefined;
    target.focus();
  });

  /**
   * Puts a week that was read on the screen, and settles the drafts by it. Answers what to say
   * about each log that it shows as saved unseen, by its id.
   */
  function takeWeek(result: WeekRecord): Map<string, string> {
    const { open: left, saved } = settleDrafts(drafts, result.logged, result.planned);
    setRecord(result);
    setDrafts(left);
    setOpen((current) => placeOf(current, result));
    setEditing((form) => form && confirmed(form, result));
    const words = new Map(saved.map(({ log, changed }) => [log.id, savedWords(log, changed)]));
    for (const log of result.logged) listed.current.set(log.id, log);
    const form = formNow.current?.kind === "log" ? formNow.current : undefined;
    const sent = tried.current;
    const unsure = kept.current ?? (sent && (form ?? sent));
    const log = unsure && result.logged.find(({ id }) => id === unsure.id);
    if (unsure !== undefined && log !== undefined) {
      const same = holdsSession(log, new Map(Object.entries(unsure)));
      if (unsure === kept.current) kept.current = undefined;
      else {
        tried.current = undefined;
        // The log says nothing about a planned session that the form tried since.
        const isLast = triedKind.current === "log";
        // Entries that are not in the log stay. The next try says what became of them.
        if (form !== undefined && same && isLast) {
          setAdding(undefined);
          focusNext.current = TITLE;
        }
        setFormSettled(isLast);
      }
      setNotice((said) => said?.replace(UNCONFIRMED, "").trim());
      foundWords.current = { id: log.id, words: savedWords(log, !same) };
      words.set(log.id, foundWords.current.words);
    }
    return words;
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: a week is read once, and no draft changes while it loads
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ANSWER_MS);
    let left = false;
    const before = readsBack.current;
    const isOld = () => left || readsBack.current !== before;
    async function readWeek() {
      try {
        const result = weekResponse.parse(await readList("sessions", week, controller.signal));
        if (isOld()) return;
        const found = takeWeek(result);
        for (const [id, words] of found) meanwhile.current.set(id, words);
        if (found.size > 0) {
          setNotice((said) => [said, ...found.values()].filter(Boolean).join(" "));
        }
      } catch {
        if (isOld()) return;
        setRecord("failed");
        if (focusNext.current !== undefined) focusNext.current = RETRY;
      }
    }
    void readWeek();
    return () => {
      left = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [week]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: totalsReads changes only so a nutrition Retry reads again
  useEffect(() => {
    const controller = new AbortController();
    setTotals("loading");
    void readTotals(() => readList("daily-totals", week, controller.signal)).then((result) => {
      if (!controller.signal.aborted) setTotals(result);
    });
    return () => controller.abort();
  }, [week, totalsReads]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      // While text is being composed, Escape belongs to the input method.
      if (event.key === "Escape" && !event.defaultPrevented && !event.isComposing) close();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  });

  function openWeek(date: string | undefined, next: Open | undefined) {
    // What still waits for the focus belongs to the week before.
    focusNext.current = undefined;
    setRecord("loading");
    setWeek(weekOf(date));
    show(next);
  }

  function show(next: Open | undefined) {
    setOpen(next);
    setNotice(undefined);
  }

  function close() {
    if (saving) return;
    if (editing !== undefined) {
      if (editing.asking) keepSession();
      else closeEdit(editing);
    } else if (adding !== undefined) {
      if (tried.current !== undefined) {
        void whileSaving(closeUnconfirmed)(adding);
        return;
      }
      setAdding(undefined);
      focusNext.current = ADD;
    } else if (open !== undefined) {
      show(undefined);
      // While the week is read there is no date to go back to.
      if (days) focusNext.current = dateId(open.day);
    }
  }

  function openDay(day: string) {
    if (saving) return;
    if (editing !== undefined) moveEdited(editing, { day });
    else if (adding !== undefined) setAdding(enter(adding, "date", day, localDay(new Date())));
    else if (open?.day === day) close();
    else show({ day });
  }

  function openSession(next: Required<Open>) {
    if (saving) return;
    if (editing !== undefined) moveEdited(editing, next);
    else if (adding !== undefined) setAdding(enter(adding, "date", next.day, localDay(new Date())));
    else show(next);
  }

  function openFromGround(next: Required<Open>) {
    if (saving) return;
    openSession(next);
    // A list goes away with the session that was chosen from it. The pager and the tabs stay.
    if (days && viewOf(days, open).kind !== "session") focusNext.current = TITLE;
  }

  /** Holds the week and the ground still until a save and all that follows from it are done. */
  function whileSaving<Args extends unknown[], Result>(save: (...args: Args) => Promise<Result>) {
    return async (...args: Args) => {
      setSaving(true);
      setFormSettled(false);
      meanwhile.current.clear();
      try {
        return await save(...args);
      } finally {
        setSaving(false);
        const words = [...meanwhile.current.values()];
        setNotice((said) =>
          [said, ...words.filter((one) => !said?.includes(one))].filter(Boolean).join(" "),
        );
      }
    };
  }

  /** Adds a planned session. Answers what to show when it was not saved. */
  async function send(form: FormData): Promise<Response | string> {
    try {
      const response = await fetch("/api/sessions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...Object.fromEntries(form),
          minutes: Number(form.get("minutes")),
          id: planId.current,
        }),
      });
      return response.ok ? response : await failure(response);
    } catch {
      return "The connection failed. The change could not be confirmed.";
    }
  }

  async function planSession(draft: NewSession, form: FormData) {
    if (!isCalendarDate(form.get("date"))) return "The session details were invalid.";
    const result = await send(form);
    if (typeof result === "string") return result;
    const saved = listedPlan.safeParse(await result.json().catch(() => null)).data;
    // An earlier try can have saved other values, so the form stays for the next one.
    if (saved === undefined) return UNREAD.text;
    // The form can come back for its log, and then adds another session.
    planId.current = newSessionId();
    const day = saved.date;
    const next = { day, session: saved.id };
    // The form was for a log before, and that log can have been saved too.
    const { effort, breathing, legs, upperBody } = draft;
    const left = tried.current && { ...tried.current, effort, breathing, legs, upperBody };
    const found = left && (await settle(left));
    tried.current = undefined;
    setAdding(undefined);
    if (
      // Otherwise an earlier try saved it, and much can have changed since.
      result.status === 201 &&
      left === undefined &&
      typeof record === "object" &&
      week.from <= day &&
      day <= week.to
    ) {
      setRecord({ ...record, planned: [...record.planned, saved] });
      show(next);
    } else {
      openWeek(day, next);
    }
    const said = holdsPlan(saved, form) ? "Session saved." : plannedWords(saved);
    const words = left && found && settledWords(found, left);
    setNotice([said, words].filter(Boolean).join(" "));
    focusNext.current = TITLE;
  }

  async function logUnplanned(draft: NewSession, form: FormData) {
    // What an earlier read said about this log can be over by now.
    setNotice(undefined);
    const result = await saveUnplanned(draft.id, form);
    let log: ListedLog;
    if (result.kind === "saved") {
      log = result.log;
    } else {
      if (result.deleted) renewForm(draft);
      if (result.refused) return result.text;
      tried.current = draft;
      // An answer can be lost after the server saved the log.
      const found = await look(draft.id);
      if (found === "deleted") {
        renewForm(draft);
        return LOG_DELETED;
      }
      if (typeof found === "string") return result.text;
      log = found;
    }
    // A week can also have listed it since an earlier try.
    const fresh = tried.current === undefined && !listed.current.has(log.id);
    tried.current = undefined;
    setAdding(undefined);
    const { date } = log;
    if (fresh && typeof record === "object" && week.from <= date && date <= week.to) {
      setRecord({ ...record, logged: [...record.logged, log] });
      show({ day: date, session: log.id });
    } else {
      // Much can have changed since an earlier try, so the week is read and not completed here.
      openWeek(date, { day: date, session: log.id });
    }
    setNotice(holdsSession(log, form) ? "Session logged." : savedWords(log, true));
    focusNext.current = TITLE;
  }

  /** Gives the form another id, once the log that had it was deleted. The entries stay. */
  function renewForm(draft: NewSession) {
    tried.current = undefined;
    forgetFound(draft.id);
    setNotice(undefined);
    // A week that was read meanwhile can have settled the form by the log that is gone now.
    setFormSettled(false);
    setAdding({ ...draft, id: newSessionId() });
  }

  /** Looks for a log that no try confirmed. A week that is read meanwhile can list it too. */
  async function look(id: string): Promise<FoundLog> {
    const before = listed.current.get(id);
    const found = await findLog(id);
    // Whoever looks says what came of it, and not the week that was read meanwhile.
    meanwhile.current.delete(id);
    if (found === "deleted") {
      forgetFound(id);
      listed.current.delete(id);
      setRecord((week) =>
        typeof week === "string"
          ? week
          : { ...week, logged: week.logged.filter((log) => log.id !== id) },
      );
    }
    if (typeof found === "object" || found === "deleted") return found;
    const seen = listed.current.get(id);
    // An earlier listing proves nothing now, because another client can have deleted the log since.
    return seen !== undefined && seen !== before ? seen : found;
  }

  /**
   * Finds out what became of a log that no try confirmed. The screen is held meanwhile, like for a
   * save, so that nothing else can be entered or said. What cannot be found out is kept with its id.
   */
  async function settle(left: NewSession) {
    const found = await look(left.id);
    kept.current = found === "unknown" ? left : undefined;
    return found;
  }

  async function closeUnconfirmed(left: NewSession) {
    setNotice(LOOKING);
    const found = await settle(left);
    tried.current = undefined;
    setAdding(undefined);
    // Read after the look, so that the week has what the look found.
    openWeek(week.date, open);
    const words = settledWords(found, left);
    if (typeof found === "object") foundWords.current = { id: found.id, words };
    setNotice(words);
    focusNext.current = ADD;
  }

  /** Opens the New session form, empty or with what a closed one held. */
  function openForm(held?: NewSession) {
    // A form that comes back can have saved its planned session, so it keeps the id of that one.
    if (held === undefined) planId.current = newSessionId();
    setAdding(held ?? emptySession(open?.day ?? week.date, localDay(new Date())));
    focusNext.current = TITLE;
  }

  /** Opens the form that `closeUnconfirmed` kept, or an empty one when its log was saved. */
  async function openUnconfirmed(left: NewSession) {
    setNotice(LOOKING);
    const found = await settle(left);
    kept.current = undefined;
    if (typeof found === "object") {
      openWeek(week.date, open);
      openForm();
    } else if (found === "deleted") {
      openForm({ ...left, id: newSessionId() });
    } else {
      tried.current = left;
      openForm(left);
    }
    setNotice(settledWords(found, left));
  }

  async function changeTier(plan: ListedPlan, tier: string) {
    setNotice("Saving…");
    const result = await changePlan(plan, { ...filledPlan(plan), tier });
    if (result.kind === "changed") {
      const { session } = result;
      setRecord((current) =>
        typeof current === "string"
          ? current
          : {
              ...current,
              planned: current.planned.map((one) => (one.id === plan.id ? session : one)),
            },
      );
      return setNotice("Tier saved.");
    }
    if (result.kind === "refused") return setNotice(result.text);
    // The week on the screen can be wrong now, in more than the tier.
    const { after, found } = await readBack();
    if (after === undefined) loseWeek();
    const isSaved = after?.planned.some((one) => one.id === plan.id && one.tier === tier);
    const words = {
      gone: "This session is no longer available.",
      overtaken: "The session was changed meanwhile, and the tier was not saved.",
    };
    const said = result.kind === "unconfirmed" ? result.text : words[result.kind];
    setNotice([isSaved ? "Tier saved." : said, ...found.values()].join(" "));
  }

  async function logSession(plan: ListedPlan, id: string, form: FormData) {
    const result = await saveLog(plan, id, form);
    if (result.kind === "not-saved") {
      if (result.deleted) renewDraft(plan);
      return result.text;
    }
    keepDraft(plan, undefined);
    const { log } = result;
    // An earlier try can have saved it before the card was changed, and much can have changed since.
    const isOther = log !== undefined && !holds(log, form);
    const isMoved = log !== undefined && log.plannedSessionId !== plan.id;
    const after = afterLog(result, week);
    if (after.kind === "add" && !isOther && !isMoved && typeof record === "object") {
      setRecord({ ...record, logged: [...record.logged, after.log] });
      show({ day: plan.date, session: plan.id });
    } else if (after.kind === "read" && after.date !== week.date) {
      openWeek(after.date, { day: after.date, ...(result.log && { session: result.log.id }) });
    } else {
      const { date: day, id: session } = log ?? plan;
      openWeek(week.date, { day, session });
    }
    setNotice(isOther ? savedWords(log, true) : "Session logged.");
    focusNext.current = TITLE;
  }

  /** Gives the card of a plan another id, once the log that had it was deleted. */
  function renewDraft(plan: ListedPlan) {
    changeDraft(plan, (draft) => ({ ...draft, id: newSessionId() }));
  }

  function changeDraft(plan: ListedPlan, change: (draft: Draft) => Draft) {
    setDrafts(({ [plan.id]: draft, ...others }) =>
      draft === undefined ? others : { ...others, [plan.id]: change(draft) },
    );
  }

  function keepDraft(plan: ListedPlan, draft: Draft | undefined) {
    setDrafts(({ [plan.id]: _, ...others }) =>
      draft === undefined ? others : { ...others, [plan.id]: draft },
    );
  }

  /** Reads the week again and leaves it on the screen meanwhile. No `after` when that failed. */
  async function readBack(): Promise<{ after?: WeekRecord; found: Map<string, string> }> {
    readsBack.current += 1;
    try {
      const signal = AbortSignal.timeout(ANSWER_MS);
      const after = weekResponse.parse(await readList("sessions", week, signal));
      return { after, found: takeWeek(after) };
    } catch {
      return { found: new Map() };
    }
  }

  /** Takes the week off the screen when it could be wrong. Its Retry reads it again. */
  function loseWeek() {
    setRecord("failed");
    focusNext.current = RETRY;
  }

  async function logAttempt(plan: ListedPlan, attempt: Attempt, form: FormData) {
    const result = await saveAttempt(plan, attempt, form);
    const { after, found: others } = await readBack();
    others.delete(attempt.id);
    let log: ListedLog;
    if (result.kind === "saved") {
      log = result.log;
    } else {
      const { onPlan, text } = result;
      if (result.deleted) renewDraft(plan);
      // An answer can be lost after the server saved the log. Then the week lists it.
      const found = after?.logged.find(({ id }) => id === attempt.id);
      if (found === undefined) {
        // Another client can have changed the log on the plan. The next try takes its place.
        const held = (after && logOn(plan.id, after.logged)) ?? onPlan ?? attempt.first;
        changeDraft(plan, ({ first: _, ...draft }) =>
          held === "no log" ? draft : { ...draft, first: held },
        );
        if (after === undefined) {
          loseWeek();
          setNotice(text);
        } else if (others.size > 0) {
          setNotice([...others.values()].join(" "));
        }
        return text;
      }
      log = found;
    }
    keepDraft(plan, undefined);
    const now = after?.logged.find(({ id }) => id === log.id) ?? log;
    const words = [holds(now, form) ? "Session logged." : savedWords(now, true)];
    if (log.date < week.from || log.date > week.to) {
      // That week says by itself whether the log is on a plan.
      openWeek(log.date, { day: log.date, session: log.id });
      focusNext.current = TITLE;
    } else {
      words.push(movedWords(plan, log, attempt.first, after));
      if (after === undefined) {
        loseWeek();
      } else {
        show({ day: plan.date, session: plan.id });
        focusNext.current = TITLE;
      }
    }
    setNotice([...words, ...others.values()].join(" "));
  }

  async function movePlan(plan: ListedPlan, from: ListedLog, to: ListedLog) {
    setNotice("Saving…");
    const refused = await moveLink(plan, from, to);
    const { after, found } = await readBack();
    if (after === undefined) loseWeek();
    const held = after && logOn(plan.id, after.logged);
    // Another client can have put another log on the plan, and then that one stays.
    const settled = refused === undefined || (held !== undefined && held.id !== from.id);
    const linked = { ...to, plannedSessionId: plan.id };
    const words = settled ? movedWords(plan, linked, from, after) : refused;
    setNotice([words, ...found.values()].join(" "));
  }

  function openEdit(entry: WeekEntry) {
    setNotice(undefined);
    setEditing(editingOf(entry));
    focusNext.current = TITLE;
  }

  function closeEdit({ stale }: Editing) {
    setEditing(undefined);
    if (stale) openWeek(week.date, open);
    focusNext.current = TITLE;
  }

  /** A click on a day sets the date, like on the New session form. */
  function moveEdited(form: Editing, next: Open) {
    if (form.asking) {
      closeEdit(form);
      show(next);
    } else {
      setEditing(enterField(form, "date", next.day));
    }
  }

  function askDelete(form: Editing) {
    setNotice(undefined);
    setEditing({ ...form, asking: true });
    focusNext.current = QUESTION;
  }

  function keepSession() {
    setEditing((form) => form && { ...form, asking: false });
    focusNext.current = DELETE;
  }

  /** Saves the half that shows. Answers what to show when it was not saved. */
  async function saveEdited(form: Editing) {
    const { half, other } = form;
    const result =
      half.kind === "plan"
        ? await changePlan(half.was, half.draft)
        : await changeLog(half.was, half.draft);
    if (result.kind !== "changed") return notDone(form, result, "these entries were not saved");
    const { session } = result;
    forgetFound(session.id);
    const renamed = "log" in result ? result.log : undefined;
    const saved = half.kind === "plan" ? "Session saved." : "Log saved.";
    const words = renamed ? `${saved} Its log has the new name too.` : saved;
    await leaveEdited(
      other && renamed ? followed(other, [renamed]) : other,
      words,
      { day: session.date, session: session.id },
      storedHalf(session),
    );
  }

  /** The next form repeats the words about a log that was found, but not once it was changed. */
  function forgetFound(id: string) {
    if (foundWords.current?.id === id) foundWords.current = undefined;
  }

  /** Deletes the half that shows. Answers what to show when it was not deleted. */
  async function deleteEdited(form: Editing) {
    const { half, other } = form;
    const result = half.kind === "plan" ? await deletePlan(half.was) : await deleteLog(half.was);
    if (result.kind !== "deleted" && result.kind !== "gone") {
      return notDone(form, result, "it was not deleted");
    }
    const isGone = result.kind === "gone";
    if (half.kind === "log") {
      const plan = other?.kind === "plan" ? other.was : undefined;
      listed.current.delete(half.was.id);
      forgetFound(half.was.id);
      await leaveEdited(
        other,
        isGone ? "The log is not in the record any more." : "Log deleted.",
        plan ? { day: plan.date, session: plan.id } : { day: half.was.date },
      );
      // The card of another attempt has no log to take the place of, unless the plan took another
      // one. After the week was read, because a read settles the drafts as they were before.
      if (plan) {
        changeDraft(plan, ({ first, ...draft }) =>
          first === undefined || first.id === half.was.id ? draft : { ...draft, first },
        );
      }
      return;
    }
    const log = isGone ? undefined : result.log;
    const words = [
      isGone ? PLAN_GONE : "Planned session deleted.",
      ...(log ? [`${log.minutes} min on ${dateName(log.date)} stays, as unplanned.`] : []),
    ];
    const next =
      log && isShown(log.date) ? { day: log.date, session: log.id } : { day: half.was.date };
    await leaveEdited(other && log ? followed(other, [log]) : other, words.join(" "), next);
    keepDraft(half.was, undefined);
  }

  /** What came of a change or a delete that was not made. The form stays, with what was entered. */
  async function notDone(
    form: Editing,
    result:
      | { kind: "refused" | "unconfirmed"; text: string }
      | { kind: "gone" }
      | { kind: "overtaken"; session: ListedPlan | ListedLog },
    left: string,
  ): Promise<string> {
    const what = form.half.kind === "plan" ? "planned session" : "log";
    switch (result.kind) {
      case "refused":
        return result.text;
      case "unconfirmed":
        setEditing({ ...form, half: { ...form.half, unsure: true }, stale: true });
        return result.text;
      case "gone":
        setEditing({ ...form, stale: true });
        return `The ${what} is not in the record any more, and ${left}.`;
      case "overtaken": {
        const now = { ...form, half: rebased(form.half, result.session), stale: true };
        const { after, found } = await readBack();
        if (after === undefined) loseWeek();
        setEditing(after ? refreshed(now, after) : now);
        if (found.size > 0) setNotice([...found.values()].join(" "));
        return `The ${what} was changed meanwhile, and ${left}.`;
      }
    }
  }

  const isShown = (day: string) => week.from <= day && day <= week.to;

  /**
   * Leaves the form after a change was made, and shows `next` as the record has it now. When the
   * other half holds changes that are not saved, the form stays on it, beside the `saved` one.
   */
  async function leaveEdited(other: Half | undefined, words: string, next: Open, saved?: Half) {
    if (isShown(next.day) || (other !== undefined && isChanged(other))) {
      const { after, found } = await readBack();
      // The change can have reached the other half, and another client can have changed either.
      const follow = (half: Half | undefined) =>
        half && after ? followed(half, [...after.planned, ...after.logged]) : half;
      const rest = follow(other);
      const stays = rest !== undefined && isChanged(rest);
      if (stays || isShown(next.day)) {
        const left = stays && { half: rest, other: follow(saved), asking: false, stale: true };
        setEditing(left || undefined);
        if (after === undefined) loseWeek();
        else if (!stays) show(placeOf(next, after));
        if (after !== undefined) focusNext.current = TITLE;
        setNotice([words, ...found.values()].join(" "));
        return;
      }
    }
    setEditing(undefined);
    openWeek(next.day, next);
    setNotice(words);
    focusNext.current = TITLE;
  }

  const days = typeof record === "object" ? compareWeek(record) : undefined;
  const shown = typeof record === "object" ? record : { planned: [], logged: [] };
  const isThisWeek = week.from <= week.today && week.today <= week.to;

  const form: GroundForm | undefined = editing
    ? {
        title: "Edit session",
        fields: (
          // The question takes the place of the form, and the form that of the question.
          <NoEarlyTaps key={editing.asking ? "question" : "fields"} saving={saving}>
            <EditForm
              editing={editing}
              saving={saving}
              onSwitch={(kind) => setEditing(switchTo(editing, kind))}
              onEnter={(field, value) => setEditing(enterField(editing, field, value))}
              onSave={whileSaving(() => saveEdited(editing))}
              onAsk={() => askDelete(editing)}
              onKeep={keepSession}
              onDelete={whileSaving(() => deleteEdited(editing))}
            />
          </NoEarlyTaps>
        ),
      }
    : adding && {
        title: "New session",
        fields: (
          <NoEarlyTaps saving={saving}>
            <SessionForm
              draft={adding}
              settled={formSettled}
              types={typeof record === "object" ? typesIn(record, adding) : []}
              saving={saving}
              onChoose={(kind) => setAdding(choose(adding, kind))}
              onEnter={(field, value) =>
                setAdding(enter(adding, field, value, localDay(new Date())))
              }
              onAdd={whileSaving((entries: FormData) => {
                triedKind.current = adding.kind;
                return adding.kind === "log"
                  ? logUnplanned(adding, entries)
                  : planSession(adding, entries);
              })}
            />
          </NoEarlyTaps>
        ),
      };

  return (
    <>
      <Masthead totals={days && totalsOf([...days.values()].flat())}>
        <h1>
          <span className="wide">{datesOf(week, "long")}</span>
          <span className="narrow">{datesOf(week, "short")}</span>
        </h1>
        <nav aria-label="Week">
          <button
            type="button"
            disabled={saving || !isCalendarDate(week.previous)}
            onClick={() => openWeek(week.previous, undefined)}
            aria-label="Previous week"
          >
            <Icon name="previous" />
          </button>
          <button
            type="button"
            className={isThisWeek ? "wide" : undefined}
            disabled={saving}
            onClick={() => openWeek(undefined, { day: weekOf().today })}
          >
            This week
          </button>
          <button
            type="button"
            disabled={saving || !isCalendarDate(week.next)}
            onClick={() => openWeek(week.next, undefined)}
            aria-label="Next week"
          >
            <Icon name="next" />
          </button>
        </nav>
      </Masthead>
      <main>
        {record === "loading" ? (
          <p className="week message">Loading the week…</p>
        ) : days === undefined ? (
          <p className="week message">
            The week could not be loaded.{" "}
            <button
              type="button"
              id={RETRY}
              disabled={saving}
              onClick={() => {
                openWeek(week.date, open);
                focusNext.current = TITLE;
              }}
            >
              Retry
            </button>
          </p>
        ) : (
          <WeekStack
            days={week.days}
            today={week.today}
            entries={days}
            open={open}
            adding={adding}
            editing={editing && landingOf(editing, { days: week.days, ...shown })}
            unsavedOf={(plan) => {
              const card = drafts[plan.id];
              return unsavedIn(card?.fields, plan, card?.first !== undefined);
            }}
            onDay={openDay}
            onSession={openSession}
          />
        )}
        <Ground
          days={days}
          logged={typeof record === "object" ? record.logged : []}
          open={open}
          today={week.today}
          saving={saving}
          notice={notice}
          drafts={drafts}
          onOpen={openFromGround}
          onClose={close}
          onAdd={() => {
            if (saving) return;
            if (kept.current !== undefined) {
              void whileSaving(openUnconfirmed)(kept.current);
              return;
            }
            setNotice(foundWords.current?.words);
            foundWords.current = undefined;
            openForm();
          }}
          onTierChange={whileSaving(changeTier)}
          onDraft={(plan, draft) => {
            // What was said is about the save before, and this card has its own words.
            setNotice(undefined);
            keepDraft(plan, draft);
          }}
          onLog={whileSaving(logSession)}
          onAttempt={whileSaving(logAttempt)}
          onMove={whileSaving(movePlan)}
          onEdit={openEdit}
          form={form}
        >
          {totals === "failed" ? (
            <p>
              The nutrition totals could not be loaded.{" "}
              <button type="button" onClick={() => setTotalsReads((reads) => reads + 1)}>
                Retry
              </button>
            </p>
          ) : totals === "loading" || days === undefined ? null : open === undefined ? (
            <WeekNutrition days={week.days} today={week.today} totals={totals} />
          ) : (
            <DayNutrition day={open.day} totals={totals} upcoming={open.day > week.today} />
          )}
        </Ground>
      </main>
    </>
  );
}
