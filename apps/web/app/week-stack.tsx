import { isSport } from "@rally/engine";
import type { CSSProperties, ReactNode } from "react";
import type { Landing } from "../lib/editing";
import {
  drawnMinutes,
  idOf,
  type NewSession,
  type Open,
  type Unsaved,
  viewOf,
} from "../lib/ground";
import { isKey, type ListedPlan, type WeekEntry } from "../lib/week-record";
import {
  duration,
  hourLines,
  layerWords,
  measuresOf,
  tallestDay,
  totalsOf,
} from "../lib/week-stack";
import { TITLE } from "./ground";
import { SportIcon } from "./icons";
import { sportOf } from "./labels";

const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
const month = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" });

export const dateId = (day: string) => `date-${day}`;

/** Hands numbers to plan.css, which turns minutes and effort into heights and widths. */
function measure(values: Record<`--${string}`, number>) {
  return values as CSSProperties;
}

type StackProps = {
  days: readonly string[];
  today: string;
  entries: ReadonlyMap<string, readonly WeekEntry[]>;
  open: Open | undefined;
  /** The New session form, drawn on its day while it is filled in. */
  adding: NewSession | undefined;
  /** What the Edit form changes, drawn where it lands. */
  editing?: Landing | undefined;
  unsavedOf: (plan: ListedPlan) => Unsaved | undefined;
  onDay: (day: string) => void;
  onSession: (open: Required<Open>) => void;
};

export function WeekStack(props: StackProps) {
  const { days, today, entries, open, adding, editing, unsavedOf, ...on } = props;
  const unsaved = (entry: WeekEntry) => {
    if (idOf(entry) === editing?.session) return editing.unsaved;
    return entry.kind === "plan" ? unsavedOf(entry.plan) : undefined;
  };
  const drawn = adding ? { draft: adding } : editing?.preview;
  const added = drawn === undefined ? 0 : drawnMinutes(drawn.draft.minutes);
  const tallest = tallestDay(
    days.map((day) => {
      const list = entries.get(day) ?? [];
      const drafts = list.reduce((sum, entry) => {
        const { planned, logged } = measuresOf(entry);
        return sum + Math.max(0, (unsaved(entry)?.minutes ?? 0) - Math.max(planned, logged));
      }, 0);
      return { entries: list, extra: drafts + (drawn?.draft.date === day ? added : 0) };
    }),
  );
  const view = viewOf(entries, open);
  const openId = view.kind === "session" && !adding ? idOf(view.entry) : undefined;
  const openDay = adding?.date ?? editing?.day ?? open?.day;
  const form = adding ? "New session" : editing && "Edit session";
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
          <Column
            key={day}
            day={day}
            today={today}
            entries={entries.get(day) ?? []}
            open={day === openDay}
            skip={form ?? (openId === undefined ? "the open day" : undefined)}
            onDay={on.onDay}
            preview={
              drawn?.draft.date === day && added > 0 && <Preview {...drawn} height={added} />
            }
          >
            {(entry) => (
              <Layer
                key={idOf(entry)}
                entry={entry}
                past={day < today}
                open={idOf(entry) === openId}
                skip={form === undefined}
                unsaved={unsaved(entry)}
                onOpen={() => on.onSession({ day, session: idOf(entry) })}
              />
            )}
          </Column>
        ))}
      </ol>
    </section>
  );
}

/** Takes the keyboard from what was just opened to the ground, past the rest of the week. */
function Skip({ to }: { to: string }) {
  return (
    <a className="skip" href={`#${TITLE}`}>
      Go to {to}
    </a>
  );
}

type ColumnProps = {
  day: string;
  today: string;
  entries: readonly WeekEntry[];
  open: boolean;
  skip: string | undefined;
  onDay: (day: string) => void;
  preview: ReactNode;
  children: (entry: WeekEntry) => ReactNode;
};

/** One day. It reads from its date up, so the first session is the first one after the date. */
function Column({ day, today, entries, open, skip, onDay, preview, children }: ColumnProps) {
  const date = new Date(day);
  const name = weekday.format(date);
  const { planned, logged } = totalsOf(entries);
  return (
    <li>
      <button
        type="button"
        className="date"
        id={dateId(day)}
        aria-expanded={open}
        aria-current={day === today ? "date" : undefined}
        onClick={() => onDay(day)}
      >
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
      </button>
      {open && skip && <Skip to={skip} />}
      {entries.length === 0 && !preview ? (
        <p className="none">No sessions</p>
      ) : (
        <>
          <ol>
            {entries.map(children)}
            {preview}
          </ol>
          {entries.length > 0 && (
            <p className="time">
              <strong>{duration(day > today ? planned : logged)}</strong>{" "}
              <span>{day > today ? "planned" : "logged"}</span>
            </p>
          )}
        </>
      )}
    </li>
  );
}

type LayerProps = {
  entry: WeekEntry;
  past: boolean;
  open: boolean;
  /** Whether the ground shows this session. A form has a link of its own. */
  skip: boolean;
  unsaved: Unsaved | undefined;
  onOpen: () => void;
};

function Layer({ entry, past, open, skip, unsaved, onOpen }: LayerProps) {
  const { planned, logged, effort } = measuresOf(entry);
  const session = entry.kind === "plan" ? entry.plan : entry.log;
  const { sessionType, sport } = session;
  const { short, minutes, note } = layerWords(entry, past);
  const full = note === undefined ? minutes : `${minutes}, ${note}`;
  // Behind a shorter log and in front of a longer one, so that the log never hides it.
  const inFront = unsaved !== undefined && unsaved.minutes <= logged;
  const draft = unsaved && (
    <>
      <Box
        className={unsaved.of === "plan" ? "box-unsaved of-plan" : "box-unsaved"}
        minutes={unsaved.minutes}
      />
      {unsaved.effort > 0 && (
        <Box className="ledge unsaved" minutes={unsaved.minutes} effort={unsaved.effort} />
      )}
    </>
  );
  const icon = <SportIcon sport={sport} isKey={isKey(entry)} />;
  const words = <Words name={sessionType} {...{ icon, short, minutes, note }} />;
  const log = (
    <Box className="box-logged" minutes={logged}>
      {words}
    </Box>
  );
  return (
    <li
      className="layer"
      style={measure({
        "--planned-minutes": planned,
        "--logged-minutes": Math.max(logged, unsaved?.minutes ?? 0),
      })}
    >
      <button
        type="button"
        aria-current={open ? "true" : undefined}
        onClick={onOpen}
        aria-label={[
          sessionType,
          entry.log === undefined && !past ? `${full} planned` : full,
          ...(entry.log === undefined ? [] : [`effort ${effort}`]),
          sportOf(session),
          ...(isKey(entry) ? ["key session"] : []),
          ...(unsaved ? [unsavedWords(entry, unsaved)] : []),
        ].join(", ")}
      >
        {entry.kind === "plan" && (
          <span className="box-planned">{entry.log === undefined && words}</span>
        )}
        {!inFront && draft}
        {entry.log !== undefined &&
          (entry.kind === "plan" ? (
            <Box className="rest" minutes={logged}>
              {log}
            </Box>
          ) : (
            log
          ))}
        {/* The ledge of a log that is changed would hide a lower one. */}
        {effort > 0 && unsaved?.of !== "log" && (
          <Box className="ledge" minutes={logged} effort={effort} />
        )}
        {inFront && draft}
      </button>
      {open && skip && <Skip to={sessionType} />}
    </li>
  );
}

function unsavedWords(entry: WeekEntry, { of }: Unsaved) {
  if (of !== undefined) return "changed, not saved";
  return entry.log === undefined ? "entered, not saved" : "another attempt entered, not saved";
}

type BoxProps = { className: string; minutes: number; effort?: number; children?: ReactNode };

function Box({ className, minutes, effort = 0, children }: BoxProps) {
  return (
    <span
      className={className}
      style={measure({ "--logged-minutes": minutes, "--effort": effort })}
    >
      {children}
    </span>
  );
}

type WordsProps = {
  name: string;
  /** Shows when the box has room for it beside the words. A phone shows it alone. */
  icon: ReactNode;
  short: string;
  minutes: string;
  note?: string | undefined;
};

function Words({ name, icon, short, minutes, note }: WordsProps) {
  return (
    <span className="words">
      <span className="name">
        <b>{name}</b>
        {icon}
      </span>
      <span className="full">
        {minutes}
        {note && <span className="note">, {note}</span>}
      </span>
      <span className="short">{short}</span>
    </span>
  );
}

type PreviewProps = { draft: NewSession; height: number; note?: string };

/** A session that is not saved, drawn as the kind it will be. */
function Preview({ draft, height, note = "unplanned" }: PreviewProps) {
  const minutes = `${Number(draft.minutes)}`;
  const logged = draft.kind === "log";
  const effort = logged ? Number(draft.effort) : 0;
  const isKeyDraft = !logged && draft.tier === "key";
  return (
    <li
      className="layer preview"
      aria-hidden="true"
      style={measure({
        "--planned-minutes": logged ? 0 : height,
        "--logged-minutes": logged ? height : 0,
        "--effort": effort,
      })}
    >
      <span className={logged ? "box-logged" : "box-planned"}>
        <Words
          name={draft.sessionType.trim() || "New session"}
          icon={isSport(draft.sport) && <SportIcon sport={draft.sport} isKey={isKeyDraft} />}
          short={minutes}
          minutes={`${minutes} min`}
          note={logged ? note : undefined}
        />
      </span>
      {effort > 0 && <span className="ledge unsaved" />}
    </li>
  );
}
