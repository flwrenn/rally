"use client";

import { isCalendarDate, isTier, TIERS } from "@rally/engine";
import { useEffect, useState } from "react";
import {
  invalidEntry,
  type ListedSession,
  type TierChange,
  weekResponse,
} from "../lib/planned-session";
import { localDay, weekOf } from "../lib/week";
import { SessionForm, sports, tiers } from "./session-form";
import "./plan.css";

const range = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });

type Feedback = {
  target: "form" | ListedSession["id"];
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
  const [today, setToday] = useState("");
  useEffect(() => setToday(localDay(new Date())), []);
  return (
    <main>
      <header>
        <span className="brand">rally</span>
        <h1>Weekly plan</h1>
      </header>
      {today && <Plan today={today} />}
    </main>
  );
}

function Plan({ today }: { today: string }) {
  const [week, setWeek] = useState(() => weekOf(today));
  const [sessions, setSessions] = useState<ListedSession[] | "loading" | "failed">("loading");
  const [feedback, setFeedback] = useState<Feedback>();
  const saving = feedback?.kind === "saving";

  useEffect(() => {
    const controller = new AbortController();
    async function readWeek() {
      try {
        const response = await fetch(`/api/sessions?from=${week.from}&to=${week.to}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) throw new Error();
        const result = weekResponse.parse(await response.json());
        if (!controller.signal.aborted) setSessions(result.planned);
      } catch {
        if (!controller.signal.aborted) setSessions("failed");
      }
    }
    void readWeek();
    return () => controller.abort();
  }, [week]);

  function openWeek(date: string) {
    setSessions("loading");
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

  async function changeTier(session: ListedSession, tier: string) {
    if (!isTier(tier) || !Array.isArray(sessions)) return;
    if (await save({ id: session.id, tier })) {
      setSessions(sessions.map((item) => (item.id === session.id ? { ...item, tier } : item)));
      setFeedback({ target: session.id, kind: "result", text: "Tier saved." });
    }
  }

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
          <button type="button" disabled={saving} onClick={() => openWeek(today)}>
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
        <section aria-label="Planned sessions">
          {sessions === "loading" ? (
            <p>Loading sessions…</p>
          ) : sessions === "failed" ? (
            <p>
              The plan could not be loaded.{" "}
              <button type="button" disabled={saving} onClick={() => openWeek(week.date)}>
                Retry
              </button>
            </p>
          ) : (
            week.days.map((day) => {
              const planned = sessions.filter((session) => session.date === day);
              return (
                <div key={day} className="day">
                  <time dateTime={day} aria-current={day === today ? "date" : undefined}>
                    {weekday.format(new Date(day))}
                    <strong>{Number(day.slice(-2))}</strong>
                  </time>
                  <div>
                    {planned.length === 0 && <span className="empty">No sessions</span>}
                    {planned.map((session) => (
                      <div key={session.id} className="session">
                        <div>
                          <strong>{session.sessionType}</strong>
                          <span>
                            {session.sportName ?? sports[session.sport]}, {session.minutes} min
                          </span>
                          <p role="status">{feedback?.target === session.id && feedback.text}</p>
                        </div>
                        <select
                          aria-label={`Tier for ${session.sessionType} on ${day}`}
                          value={session.tier}
                          disabled={saving}
                          onChange={(event) => changeTier(session, event.target.value)}
                        >
                          {TIERS.map((tier) => (
                            <option value={tier} key={tier}>
                              {tiers[tier]}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </section>
      </div>
    </>
  );
}
