import type { CSSProperties } from "react";
import type { WeekEntry } from "../lib/week-record";
import {
  duration,
  hourLines,
  layerWords,
  measuresOf,
  tallestDay,
  totalsOf,
} from "../lib/week-stack";
import { anchorOf, sportOf } from "./week-entries";

const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
const month = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" });

/** Hands numbers to plan.css, which turns minutes and effort into heights and widths. */
function measure(values: Record<`--${string}`, number>) {
  return values as CSSProperties;
}

type StackProps = {
  days: readonly string[];
  today: string;
  entries: ReadonlyMap<string, readonly WeekEntry[]>;
};

export function WeekStack({ days, today, entries }: StackProps) {
  const tallest = tallestDay(entries.values());
  return (
    <section className="week" aria-label="Days" style={measure({ "--tallest": tallest })}>
      <div className="hours" aria-hidden="true">
        {hourLines(tallest).map((hour) => (
          <span key={hour} style={measure({ "--hour": hour })}>
            {hour} h
          </span>
        ))}
      </div>
      <ol className="days">
        {days.map((day) => (
          <Column key={day} day={day} today={today} entries={entries.get(day) ?? []} />
        ))}
      </ol>
    </section>
  );
}

type ColumnProps = { day: string; today: string; entries: readonly WeekEntry[] };

/** One day. It reads from its date up, so the first session is the first one after the date. */
function Column({ day, today, entries }: ColumnProps) {
  const date = new Date(day);
  const name = weekday.format(date);
  const { planned, logged } = totalsOf(entries);
  return (
    <li>
      <a className="date" href={`#day-${day}`} aria-current={day === today ? "date" : undefined}>
        <span className="upright">
          {day === today ? (
            <>
              <span className="wide">Today</span>
              <span className="narrow">{name}</span>
            </>
          ) : (
            <span>{name}</span>
          )}{" "}
          <strong>{date.getUTCDate()}</strong>
          <span className="unseen"> {month.format(date)}</span>
        </span>
      </a>
      {entries.length === 0 ? (
        <p className="none">No sessions</p>
      ) : (
        <>
          <ol>
            {entries.map((entry) => (
              <Layer key={anchorOf(entry)} entry={entry} past={day < today} />
            ))}
          </ol>
          <p className="time">
            <strong>{duration(day > today ? planned : logged)}</strong>{" "}
            <span>{day > today ? "planned" : "logged"}</span>
          </p>
        </>
      )}
    </li>
  );
}

function Layer({ entry, past }: { entry: WeekEntry; past: boolean }) {
  const { planned, logged, effort } = measuresOf(entry);
  const { sessionType } = entry.kind === "plan" ? entry.plan : entry.log;
  const { short, minutes, note } = layerWords(entry, past);
  const full = note === undefined ? minutes : `${minutes}, ${note}`;
  const words = (
    <span className="words">
      <b>{sessionType}</b>
      <span className="full">
        {minutes}
        {note && <span className="note">, {note}</span>}
      </span>
      <span className="short">{short}</span>
    </span>
  );
  return (
    <li
      className="layer"
      style={measure({
        "--planned-minutes": planned,
        "--logged-minutes": logged,
        "--effort": effort,
      })}
    >
      <a
        href={`#${anchorOf(entry)}`}
        aria-label={[
          sessionType,
          entry.log === undefined && !past ? `${full} planned` : full,
          ...(entry.log === undefined ? [] : [`effort ${effort}`]),
          sportOf(entry.kind === "plan" ? entry.plan : entry.log),
        ].join(", ")}
      >
        {entry.kind === "plan" && (
          <span className="box-planned">{entry.log === undefined && words}</span>
        )}
        {entry.log !== undefined && <span className="box-logged">{words}</span>}
        {effort > 0 && <span className="ledge" />}
      </a>
    </li>
  );
}
