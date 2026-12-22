"use client";

import { isCalendarDate, isTier } from "@rally/engine";
import { useEffect, useState } from "react";
import { saveLog } from "../lib/log-entry";
import { invalidEntry, type TierChange } from "../lib/planned-session";
import { weekOf } from "../lib/week";
import {
  compareWeek,
  type ListedPlan,
  type ListedTotal,
  readTotals,
  type WeekRecord,
  weekResponse,
} from "../lib/week-record";
import { DayNutrition } from "./day-nutrition";
import { SessionForm } from "./session-form";
import { DayEntries } from "./week-entries";
import "./plan.css";

const range = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });

type Feedback = {
  target: "form" | ListedPlan["id"];
  kind: "saving" | "result";
  text: string;
};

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

export default function HomePage() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <main>
      <header>
        <span className="brand">rally</span>
        <h1>Weekly plan</h1>
      </header>
      {mounted && <Plan />}
    </main>
  );
}

function Plan() {
  const [week, setWeek] = useState(() => weekOf());
  const [record, setRecord] = useState<WeekRecord | "loading" | "failed">("loading");
  // Read apart from the sessions, so slow or failed totals never hold the week back.
  const [totals, setTotals] = useState<ListedTotal[] | "loading" | "failed">("loading");
  const [totalsReads, setTotalsReads] = useState(0);
  const [feedback, setFeedback] = useState<Feedback>();
  const saving = feedback?.kind === "saving";

  useEffect(() => {
    const controller = new AbortController();
    async function readWeek() {
      try {
        const result = weekResponse.parse(await readList("sessions", week, controller.signal));
        if (!controller.signal.aborted) setRecord(result);
      } catch {
        if (!controller.signal.aborted) setRecord("failed");
      }
    }
    void readWeek();
    return () => controller.abort();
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

  function openWeek(date?: string) {
    setRecord("loading");
    setWeek(weekOf(date));
    setFeedback(undefined);
  }

  async function save(change: FormData | TierChange) {
    const entry = change instanceof FormData;
    const target = entry ? "form" : change.id;
    setFeedback({ target, kind: "saving", text: "Saving…" });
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
      if (response.ok) return true;
      setFeedback({ target, kind: "result", text: await failure(response) });
    } catch {
      setFeedback({
        target,
        kind: "result",
        text: "The connection failed. The change could not be confirmed.",
      });
    }
    return false;
  }

  async function addSession(data: FormData) {
    const date = data.get("date");
    if (!isCalendarDate(date) || !(await save(data))) return false;
    openWeek(date);
    setFeedback({ target: "form", kind: "result", text: "Session saved." });
    return true;
  }

  async function changeTier(plan: ListedPlan, tier: string) {
    if (!isTier(tier) || typeof record !== "object") return;
    if (await save({ id: plan.id, tier })) {
      const planned = record.planned.map((item) =>
        item.id === plan.id ? { ...item, tier } : item,
      );
      setRecord({ ...record, planned });
      setFeedback({ target: plan.id, kind: "result", text: "Tier saved." });
    }
  }

  async function logSession(plan: ListedPlan, form: FormData) {
    setFeedback({ target: plan.id, kind: "saving", text: "Saving…" });
    const result = await saveLog(plan, form);
    if (result.kind === "not-saved") {
      setFeedback(undefined);
      return result.text;
    }
    const { date, log } = result;
    // A week lists the logs dated in it, so a log dated elsewhere is shown in its own week.
    const elsewhere = date < week.from || date > week.to;
    if (elsewhere) openWeek(date);
    else if (log === undefined || typeof record !== "object") openWeek(week.date);
    else setRecord({ ...record, logged: [...record.logged, log] });
    // That week does not show the plan, so the form beside every week holds the notice.
    setFeedback({
      target: elsewhere ? "form" : plan.id,
      kind: "result",
      text: "Session logged.",
    });
  }

  const days = typeof record === "object" ? compareWeek(record) : undefined;

  return (
    <>
      <div className="toolbar">
        <h2>{range.formatRange(new Date(week.from), new Date(week.to))}</h2>
        <nav aria-label="Week">
          <button
            type="button"
            disabled={saving || !isCalendarDate(week.previous)}
            onClick={() => openWeek(week.previous)}
            aria-label="Previous week"
          >
            ‹
          </button>
          <button type="button" disabled={saving} onClick={() => openWeek()}>
            This week
          </button>
          <button
            type="button"
            disabled={saving || !isCalendarDate(week.next)}
            onClick={() => openWeek(week.next)}
            aria-label="Next week"
          >
            ›
          </button>
        </nav>
      </div>
      <div className="plan">
        <SessionForm
          date={week.date}
          saving={saving}
          notice={feedback?.target === "form" ? feedback.text : undefined}
          onAdd={addSession}
        />
        <section aria-label="Sessions">
          {record === "loading" ? (
            <p>Loading the week…</p>
          ) : days === undefined ? (
            <p>
              The week could not be loaded.{" "}
              <button type="button" disabled={saving} onClick={() => openWeek(week.date)}>
                Retry
              </button>
            </p>
          ) : (
            <>
              {totals === "failed" && (
                <p className="nutrition">
                  The nutrition totals could not be loaded.{" "}
                  <button type="button" onClick={() => setTotalsReads((reads) => reads + 1)}>
                    Retry
                  </button>
                </p>
              )}
              {week.days.map((day) => (
                <div key={day} className="day">
                  <time dateTime={day} aria-current={day === week.today ? "date" : undefined}>
                    {weekday.format(new Date(day))}
                    <strong>{Number(day.slice(-2))}</strong>
                  </time>
                  <div>
                    <DayEntries
                      day={day}
                      entries={days.get(day) ?? []}
                      saving={saving}
                      notice={
                        feedback !== undefined && feedback.target !== "form"
                          ? { id: feedback.target, text: feedback.text }
                          : undefined
                      }
                      onTierChange={changeTier}
                      onLog={logSession}
                    />
                    {typeof totals === "object" && (
                      <DayNutrition day={day} totals={totals} upcoming={day > week.today} />
                    )}
                  </div>
                </div>
              ))}
            </>
          )}
        </section>
      </div>
    </>
  );
}
