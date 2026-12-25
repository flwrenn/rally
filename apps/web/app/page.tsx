"use client";

import { isCalendarDate, isTier } from "@rally/engine";
import { useEffect, useRef, useState } from "react";
import {
  choose,
  type Draft,
  emptySession,
  enter,
  type NewSession,
  type Open,
  settleDrafts,
  typesIn,
  unsavedIn,
  viewOf,
} from "../lib/ground";
import {
  ANSWER_MS,
  type Attempt,
  afterLog,
  findLog,
  holds,
  holdsSession,
  moveLink,
  saveAttempt,
  saveLog,
  saveUnplanned,
  UNCONFIRMED,
} from "../lib/log-entry";
import { invalidEntry, type TierChange } from "../lib/planned-session";
import { localDay, weekOf } from "../lib/week";
import {
  compareWeek,
  type ListedLog,
  type ListedPlan,
  type ListedTotal,
  listedPlan,
  logOn,
  onOtherPlan,
  readTotals,
  type WeekRecord,
  weekResponse,
} from "../lib/week-record";
import { totalsOf } from "../lib/week-stack";
import { DayNutrition, WeekNutrition } from "./day-nutrition";
import { ADD, Ground, TITLE } from "./ground";
import { Icon } from "./icons";
import { dateName, dayName } from "./labels";
import { Masthead } from "./masthead";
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
  const result = invalidEntry.safeParse(await response.json().catch(() => null));
  switch (result.data?.issues[0]?.field) {
    case "sportName":
      return "The sport name was blank, invalid, or already listed.";
    case "sessionType":
      return "The session type was blank or invalid.";
    case "minutes":
      return "The duration was outside the range for whole minutes.";
    default:
      return "The session details were invalid.";
  }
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

/** What to say when the week shows another log on the plan than the one that was put there. */
const ANOTHER_LOG = "Another log is on the plan now.";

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
  // Kept by plan, so that looking at another day does not lose what was entered.
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  // The days that the open form sent a log for, when no try was confirmed.
  const tried = useRef<ReadonlySet<string>>(undefined);
  // A closed form whose log can have been saved.
  const kept = useRef<{ form: NewSession; days: ReadonlySet<string> }>(undefined);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string>();
  const focusNext = useRef<string>(undefined);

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
    const { open: left, saved } = settleDrafts(drafts, result.logged);
    setRecord(result);
    setDrafts(left);
    return new Map(saved.map(({ log, changed }) => [log.id, savedWords(log, changed)]));
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: a week is read once, and no draft changes while it loads
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ANSWER_MS);
    let left = false;
    async function readWeek() {
      try {
        const result = weekResponse.parse(await readList("sessions", week, controller.signal));
        if (left) return;
        const found = [...takeWeek(result).values()];
        if (found.length > 0) {
          setNotice((said) => [said, ...found].filter(Boolean).join(" "));
        }
      } catch {
        if (left) return;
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
    if (adding !== undefined) {
      setAdding(undefined);
      if (tried.current !== undefined) {
        openWeek(week.date, open);
        void settleForm(adding, tried.current);
        tried.current = undefined;
      }
      focusNext.current = ADD;
    } else if (open !== undefined) {
      show(undefined);
      // While the week is read there is no date to go back to.
      if (days) focusNext.current = dateId(open.day);
    }
  }

  function openDay(day: string) {
    if (saving) return;
    if (adding !== undefined) setAdding(enter(adding, "date", day, localDay(new Date())));
    else if (open?.day === day) close();
    else show({ day });
  }

  function openSession(next: Required<Open>) {
    if (saving) return;
    if (adding !== undefined) setAdding(enter(adding, "date", next.day, localDay(new Date())));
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
      try {
        return await save(...args);
      } finally {
        setSaving(false);
      }
    };
  }

  /** Answers the saved change, or what to show when it was not saved. */
  async function send(change: FormData | TierChange): Promise<Response | string> {
    const entry = change instanceof FormData;
    try {
      const response = await fetch("/api/sessions", {
        method: entry ? "POST" : "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          entry
            ? { ...Object.fromEntries(change), minutes: Number(change.get("minutes")) }
            : change,
        ),
      });
      return response.ok ? response : await failure(response);
    } catch {
      return "The connection failed. The change could not be confirmed.";
    }
  }

  async function planSession(form: FormData) {
    const date = form.get("date");
    if (!isCalendarDate(date)) return "The session details were invalid.";
    const result = await send(form);
    if (typeof result === "string") return result;
    const saved = listedPlan.safeParse(await result.json().catch(() => null)).data;
    const next = { day: date, ...(saved && { session: saved.id }) };
    setAdding(undefined);
    const complete = typeof record === "object" && tried.current === undefined;
    if (saved && complete && week.from <= date && date <= week.to) {
      setRecord({ ...record, planned: [...record.planned, saved] });
      show(next);
    } else {
      openWeek(date, next);
    }
    setNotice("Session saved.");
    // The form was for a log before, and that log can have been saved too.
    if (adding && tried.current) void settleForm(choose(adding, "log"), tried.current);
    tried.current = undefined;
    focusNext.current = TITLE;
  }

  async function logUnplanned({ id }: NewSession, form: FormData) {
    const result = await saveUnplanned(id, form);
    let log: ListedLog;
    if (result.kind === "saved") {
      log = result.log;
    } else {
      const day = form.get("date");
      const days = new Set(tried.current);
      if (isCalendarDate(day)) days.add(day);
      tried.current = days;
      // An answer can be lost after the server saved the log.
      const found = await findLog(id, days);
      if (found === undefined || found === "unknown") return result.text;
      log = found;
    }
    const first = tried.current === undefined;
    tried.current = undefined;
    setAdding(undefined);
    const { date } = log;
    if (first && typeof record === "object" && week.from <= date && date <= week.to) {
      setRecord({ ...record, logged: [...record.logged, log] });
      show({ day: date, session: log.id });
    } else {
      // Much can have changed since an earlier try, so the week is read and not completed here.
      openWeek(date, { day: date, session: log.id });
    }
    setNotice(holdsSession(log, form) ? "Session logged." : savedWords(log, true));
    focusNext.current = TITLE;
  }

  /**
   * Finds out what became of a log that was not confirmed, once its form is gone. The form is kept
   * until that is known, so that the same session is never entered under another id.
   */
  async function settleForm(form: NewSession, days: ReadonlySet<string>) {
    kept.current = { form, days };
    const log = await findLog(form.id, days);
    // The form can be open again by now.
    if (kept.current?.form !== form || log === "unknown") return;
    kept.current = undefined;
    if (log === undefined) return;
    const words = savedWords(log, !holdsSession(log, new Map(Object.entries(form))));
    setNotice((said) => [said, words].filter(Boolean).join(" "));
  }

  async function changeTier(plan: ListedPlan, tier: string) {
    if (!isTier(tier)) return;
    setNotice("Saving…");
    const result = await send({ id: plan.id, tier });
    if (typeof result === "string") return setNotice(result);
    setRecord((current) =>
      typeof current === "string"
        ? current
        : {
            ...current,
            planned: current.planned.map((item) =>
              item.id === plan.id ? { ...item, tier } : item,
            ),
          },
    );
    setNotice("Tier saved.");
  }

  async function logSession(plan: ListedPlan, form: FormData) {
    const result = await saveLog(plan, form);
    if (result.kind === "not-saved") return result.text;
    keepDraft(plan, undefined);
    const after = afterLog(result, week);
    if (after.kind === "add" && typeof record === "object") {
      setRecord({ ...record, logged: [...record.logged, after.log] });
      show({ day: plan.date, session: plan.id });
    } else if (after.kind === "read" && after.date !== week.date) {
      openWeek(after.date, { day: after.date, ...(result.log && { session: result.log.id }) });
    } else {
      openWeek(week.date, { day: plan.date, session: plan.id });
    }
    setNotice("Session logged.");
    focusNext.current = TITLE;
  }

  function keepDraft(plan: ListedPlan, draft: Draft | undefined) {
    setDrafts(({ [plan.id]: _, ...others }) =>
      draft === undefined ? others : { ...others, [plan.id]: draft },
    );
  }

  /** Reads the week again and leaves it on the screen meanwhile. No `after` when that failed. */
  async function readBack(): Promise<{ after?: WeekRecord; found: Map<string, string> }> {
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

  /**
   * What the ground says once `to` was put on the plan in the place of `from`. The week that was
   * read back has the last word.
   */
  function movedWords(plan: ListedPlan, to: ListedLog, from: ListedLog, after?: WeekRecord) {
    const held = after && logOn(plan.id, after.logged);
    if (held !== undefined && held.id !== to.id) return ANOTHER_LOG;
    const latest = (log: ListedLog) => after?.logged.find(({ id }) => id === log.id) ?? log;
    if (latest(to).plannedSessionId !== plan.id) return ANOTHER_LOG;
    const moved = `${to.minutes} min on ${dayName(to.date)} is on the plan.`;
    // Another client can have put it on another plan meanwhile.
    return after && onOtherPlan(from, plan, after.logged)
      ? moved
      : `${moved} ${from.minutes} min on ${dayName(from.date)} is unplanned.`;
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
      // An answer can be lost after the server saved the log. Then the week lists it.
      const found = after?.logged.find(({ id }) => id === attempt.id);
      if (found === undefined) {
        // Another client can have changed the log on the plan. The next try takes its place.
        const first = (after && logOn(plan.id, after.logged)) ?? onPlan ?? attempt.first;
        setDrafts(({ [plan.id]: draft, ...others }) =>
          draft === undefined
            ? others
            : { ...others, [plan.id]: { ...draft, attempt: { ...attempt, first } } },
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
    const words = [holds(log, form) ? "Session logged." : savedWords(log, true)];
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
    const refused = await moveLink(plan, to);
    const { after, found } = await readBack();
    if (after === undefined) loseWeek();
    const held = after && logOn(plan.id, after.logged);
    const moved = refused === undefined || held?.id === to.id;
    const linked = { ...to, plannedSessionId: plan.id };
    const words = moved ? movedWords(plan, linked, from, after) : refused;
    setNotice([words, ...found.values()].join(" "));
  }

  const days = typeof record === "object" ? compareWeek(record) : undefined;
  const isThisWeek = week.from <= week.today && week.today <= week.to;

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
            unsavedOf={(plan) => {
              const card = drafts[plan.id];
              return unsavedIn(card?.fields, plan, card?.attempt !== undefined);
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
            // A log that is still not confirmed comes back with its id.
            setNotice(kept.current && UNCONFIRMED);
            setAdding(
              kept.current?.form ?? emptySession(open?.day ?? week.date, localDay(new Date())),
            );
            tried.current = kept.current?.days;
            kept.current = undefined;
            focusNext.current = TITLE;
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
          form={
            adding && (
              <SessionForm
                draft={adding}
                types={typeof record === "object" ? typesIn(record, adding) : []}
                saving={saving}
                onChoose={(kind) => setAdding(choose(adding, kind))}
                onEnter={(field, value) =>
                  setAdding(enter(adding, field, value, localDay(new Date())))
                }
                onAdd={whileSaving((form: FormData) =>
                  adding.kind === "log" ? logUnplanned(adding, form) : planSession(form),
                )}
              />
            )
          }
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
