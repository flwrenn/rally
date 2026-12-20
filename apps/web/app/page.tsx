"use client";

import { isCalendarDate, isTier } from "@rally/engine";
import { useEffect, useState } from "react";
import { invalidEntry, type TierChange } from "../lib/planned-session";
import { weekOf } from "../lib/week";
import { compareWeek, type ListedPlan, readWeekRecord, type WeekView } from "../lib/week-record";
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
  const [record, setRecord] = useState<WeekView | "loading" | "failed">("loading");
  const [feedback, setFeedback] = useState<Feedback>();
  const saving = feedback?.kind === "saving";

  useEffect(() => {
    const controller = new AbortController();
    async function read(path: string): Promise<unknown> {
      const response = await fetch(`/api/${path}?from=${week.from}&to=${week.to}`, {
        signal: controller.signal,
        cache: "no-store",
      });
      if (!response.ok) throw new Error();
      return response.json();
    }
    async function readWeek() {
      try {
        const result = await readWeekRecord(read);
        if (!controller.signal.aborted) setRecord(result);
      } catch {
        if (!controller.signal.aborted) setRecord("failed");
      }
    }
    void readWeek();
    return () => controller.abort();
  }, [week]);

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

  const shown =
    typeof record === "object" ? { days: compareWeek(record), totals: record.totals } : undefined;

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
          ) : shown === undefined ? (
            <p>
              The week could not be loaded.{" "}
              <button type="button" disabled={saving} onClick={() => openWeek(week.date)}>
                Retry
              </button>
            </p>
          ) : (
            <>
              {shown.totals === "failed" && (
                <p className="nutrition">
                  The nutrition totals could not be loaded.{" "}
                  <button type="button" disabled={saving} onClick={() => openWeek(week.date)}>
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
                      entries={shown.days.get(day) ?? []}
                      saving={saving}
                      notice={
                        feedback !== undefined && feedback.target !== "form"
                          ? { id: feedback.target, text: feedback.text }
                          : undefined
                      }
                      onTierChange={changeTier}
                    />
                    {shown.totals !== "failed" && (
                      <DayNutrition day={day} totals={shown.totals} upcoming={day > week.today} />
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
