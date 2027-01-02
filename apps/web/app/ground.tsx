import { TIERS } from "@rally/engine";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  attemptDraft,
  type Draft,
  enterLog,
  firstDraft,
  idOf,
  logsFor,
  type Open,
  unlogged,
  viewOf,
} from "../lib/ground";
import { type Attempt, newSessionId } from "../lib/log-entry";
import { localDay } from "../lib/week";
import {
  isKey,
  type ListedLog,
  type ListedPlan,
  onOtherPlan,
  type WeekEntry,
} from "../lib/week-record";
import { duration, layerWords, totalsOf } from "../lib/week-stack";
import { Attempts } from "./attempts";
import { Icon, SportIcon } from "./icons";
import { dateName, dayName, sportOf, tiers } from "./labels";
import { LoggingCard, type LogSession } from "./logging-card";
import { useEarlyTap } from "./use-early-tap";

/** The heading of the ground. It takes the focus when what it names has changed. */
export const TITLE = "ground-title";
export const ADD = "add-session";

export type GroundProps = {
  /** The entries of each day, or undefined until the week is read. */
  days: ReadonlyMap<string, readonly WeekEntry[]> | undefined;
  /** The logs of the week, as the server lists them. */
  logged: readonly ListedLog[];
  open: Open | undefined;
  today: string;
  saving: boolean;
  /** The result of the last change that the ground does not show by itself. */
  notice: string | undefined;
  drafts: Readonly<Record<ListedPlan["id"], Draft>>;
  onOpen: (open: Required<Open>) => void;
  onClose: () => void;
  onAdd: () => void;
  onTierChange: (plan: ListedPlan, tier: string) => void;
  /** Keeps what the card of a plan holds, or drops it. */
  onDraft: (plan: ListedPlan, draft: Draft | undefined) => void;
  /** Logs the session that carried out a plan, under the id of its card. Answers like the card. */
  onLog: (plan: ListedPlan, id: string, form: FormData) => ReturnType<LogSession>;
  /** Logs another attempt at a plan. Answers like `onLog`. */
  onAttempt: (plan: ListedPlan, attempt: Attempt, form: FormData) => ReturnType<LogSession>;
  /** Moves the link of a plan from the log `from` to the log `to`. */
  onMove: (plan: ListedPlan, from: ListedLog, to: ListedLog) => void;
  /** Opens the Edit form of a session. */
  onEdit: (entry: WeekEntry) => void;
  /** The nutrition of what is open. */
  children?: ReactNode;
  /** The form that takes the place of what is open. */
  form?: GroundForm | undefined;
};

export type GroundForm = { title: "New session" | "Edit session"; fields: ReactNode };

/** The band below the week. It holds whatever is open. */
export function Ground(props: GroundProps) {
  const { days, open, today, notice, onAdd, onClose, children, form } = props;
  const view = viewOf(days ?? new Map(), open);
  const shut = form === undefined && (open === undefined || days === undefined);
  const label = form?.title ?? (open === undefined ? "Week" : dayName(open.day));
  const isEarly = useEarlyTap(props.saving);
  return (
    <section className={`ground showing-${form ? "form" : view.kind}`} aria-label={label}>
      {form ? (
        <>
          <Title>{form.title}</Title>
          {form.fields}
        </>
      ) : days === undefined ? null : view.kind === "session" && open !== undefined ? (
        <Session {...props} view={view} day={open.day} />
      ) : view.kind === "day" && open !== undefined ? (
        <Day {...props} days={days} entries={view.entries} day={open.day} />
      ) : (
        <Week days={days} today={today} onOpen={props.onOpen} />
      )}
      <p className="said" role="status">
        {notice}
      </p>
      {form === undefined && children && <div className="food">{children}</div>}
      {form === undefined && (
        <button
          type="button"
          id={ADD}
          className="add"
          aria-label="Add session"
          onClick={(event) => !isEarly(event) && onAdd()}
        >
          <Icon name="more" />
          <span>Add session</span>
        </button>
      )}
      {!shut && (
        <button type="button" className="close" aria-label={`Close ${label}`} onClick={onClose}>
          <Icon name="close" />
        </button>
      )}
    </section>
  );
}

function Title({ children }: { children: ReactNode }) {
  return (
    <h2 id={TITLE} tabIndex={-1}>
      {children}
    </h2>
  );
}

const todayOr = (day: string, today: string) =>
  day === today ? `Today, ${dayName(day)}` : dayName(day);

type SessionProps = GroundProps & {
  view: Extract<ReturnType<typeof viewOf>, { kind: "session" }>;
  day: string;
};

function Session({
  view,
  day,
  today,
  saving,
  onOpen,
  onEdit,
  onTierChange,
  ...props
}: SessionProps) {
  const { entry, index, entries } = view;
  const session = entry.kind === "plan" ? entry.plan : entry.log;
  const show = (to: WeekEntry) => onOpen({ day, session: idOf(to) });
  const previous = entries[index - 1];
  const next = entries[index + 1];
  const several = entries.length > 1;
  const tabs = useRef<HTMLUListElement>(null);

  // Scrolls the row of tabs alone. `scrollIntoView` could move the page too.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the row scrolls only when another session opens
  useEffect(() => {
    const row = tabs.current;
    const tab = row?.querySelector<HTMLElement>("[aria-current]");
    if (row && tab) row.scrollLeft = tab.offsetLeft - 16;
  }, [session.id]);

  return (
    <>
      <div className="head">
        <p className={several ? "wide" : undefined}>{todayOr(day, today)}</p>
        {several && (
          <>
            {/* Not `disabled`, which would drop the focus at either end. */}
            <div className="pager wide">
              <span>
                {index + 1} of {entries.length}
              </span>
              <button
                type="button"
                aria-label="Previous session"
                aria-disabled={previous === undefined}
                onClick={() => previous && show(previous)}
              >
                <Icon name="previous" />
              </button>
              <button
                type="button"
                aria-label="Next session"
                aria-disabled={next === undefined}
                onClick={() => next && show(next)}
              >
                <Icon name="next" />
              </button>
            </div>
            <ul className="tabs narrow" aria-label={`Sessions, ${dayName(day)}`} ref={tabs}>
              {entries.map((other) => (
                <li key={idOf(other)}>
                  <button
                    type="button"
                    aria-current={other === entry ? "true" : undefined}
                    onClick={() => show(other)}
                  >
                    {(other.kind === "plan" ? other.plan : other.log).sessionType}
                    {other.log && (
                      <>
                        <Icon name="logged" />
                        <span className="unseen">, logged</span>
                      </>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <Title>{session.sessionType}</Title>
      <div className="what">
        <SportIcon sport={session.sport} isKey={isKey(entry)} />
        <p>
          <span>{sportOf(session)}</span>
          <span>{standing(entry)}</span>
          {entry.kind === "plan" && entry.log === undefined && day < today && (
            <span>No log this week</span>
          )}
        </p>
        {entry.kind === "plan" && (
          <select
            aria-label={`Tier for ${entry.plan.sessionType} on ${dateName(day)}`}
            value={entry.plan.tier}
            disabled={saving}
            onChange={(event) => onTierChange(entry.plan, event.target.value)}
          >
            {TIERS.map((tier) => (
              <option value={tier} key={tier}>
                {tiers[tier]}
              </option>
            ))}
          </select>
        )}
        <Edit className="narrow" saving={saving} onClick={() => onEdit(entry)} />
      </div>
      <Edit className="wide" saving={saving} onClick={() => onEdit(entry)} />
      <div className="work">
        <Work key={idOf(entry)} entry={entry} day={day} today={today} saving={saving} {...props} />
      </div>
    </>
  );
}

type EditProps = { className: "wide" | "narrow"; saving: boolean; onClick: () => void };

/** Beside Add session, or beside the tier where the ground is narrow. */
function Edit({ className, saving, onClick }: EditProps) {
  const isEarly = useEarlyTap(saving);
  return (
    <button
      type="button"
      className={`edit ${className}`}
      aria-label="Edit session"
      aria-disabled={saving}
      onClick={(event) => !saving && !isEarly(event) && onClick()}
    >
      Edit
    </button>
  );
}

function standing(entry: WeekEntry): string {
  switch (entry.kind) {
    case "plan":
      return `${entry.plan.minutes} min planned`;
    case "unplanned":
      return "Unplanned";
    case "plan-not-listed":
      return "Logged for a plan not shown this week";
  }
}

type WorkProps = Pick<
  GroundProps,
  "logged" | "today" | "saving" | "drafts" | "onDraft" | "onLog" | "onAttempt" | "onMove"
> & {
  entry: WeekEntry;
  day: string;
};

function Work({ entry, day, today, saving, logged, drafts, onDraft, ...on }: WorkProps) {
  // The id of a first log. Its card keeps it from the first entry on.
  const [newId] = useState(newSessionId);
  if (entry.kind !== "plan") {
    return (
      <>
        <Facts log={entry.log} day={day} />
        <Ratings log={entry.log} />
      </>
    );
  }
  const { plan, log } = entry;
  const draft = drafts[plan.id];
  // Each of these takes the place of the control that was pressed, so the focus goes to the title.
  const setCard = (next: Draft | undefined) => {
    onDraft(plan, next);
    document.getElementById(TITLE)?.focus();
  };
  const card = (held: Draft, onLog: LogSession) => (
    <NoEarlyTaps saving={saving}>
      <LoggingCard
        plan={plan}
        draft={held.fields}
        saving={saving}
        onDraft={(_, fields) => onDraft(plan, enterLog(held, fields))}
        onLog={onLog}
      />
    </NoEarlyTaps>
  );
  if (draft?.first !== undefined) {
    const { id, first } = draft;
    return (
      <>
        <p className="again">
          <span>
            Another attempt.
            {!onOtherPlan(first, plan, logged) &&
              ` ${first.minutes} min on ${dayName(first.date)} stays, as unplanned.`}
          </span>
          <button
            type="button"
            aria-disabled={saving}
            onClick={() => !saving && setCard(undefined)}
          >
            Cancel
          </button>
        </p>
        {card(draft, (_, form) => on.onAttempt(plan, { id, first }, form))}
      </>
    );
  }
  if (log === undefined) {
    const start = draft ?? firstDraft(plan, newId);
    // A session ahead is seldom logged, so its card waits for a click.
    if (draft === undefined && day > today) {
      return (
        <Offer saving={saving} onClick={() => setCard(start)}>
          Log session
        </Offer>
      );
    }
    // In the place that it has beside the words of another attempt, whose log can be deleted.
    return (
      <>
        {null}
        {card(start, (_, form) => on.onLog(plan, start.id, form))}
      </>
    );
  }
  const logs = logsFor(plan, logged);
  return (
    <>
      {logs.length > 1 ? (
        <Attempts
          logs={logs}
          held={log}
          saving={saving}
          onMove={(to) => on.onMove(plan, log, to)}
        />
      ) : (
        <Facts log={log} day={day} />
      )}
      <Ratings log={log} />
      <Offer
        saving={saving}
        // Not the day the week was read, which can be yesterday in a tab that stayed open.
        onClick={() => setCard(attemptDraft(plan, log, localDay(new Date())))}
      >
        Log another attempt
      </Offer>
    </>
  );
}

type NoEarlyTapsProps = { saving: boolean; children: ReactNode };

/**
 * A card or a form opens under the finger, and an early tap would change what it holds. The second
 * tap of a double tap can also come after a refusal, and would send what nobody has read yet.
 */
export function NoEarlyTaps({ saving, children }: NoEarlyTapsProps) {
  const isEarly = useEarlyTap(saving);
  return (
    <div
      className="no-early-taps"
      onClickCapture={(event) => {
        if (!isEarly(event)) return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {children}
    </div>
  );
}

type OfferProps = { saving: boolean; onClick: () => void; children: string };

/** Opens a card. It can lie where a save has just taken another card away. */
function Offer({ saving, onClick, children }: OfferProps) {
  const isEarly = useEarlyTap(saving);
  return (
    <button
      type="button"
      className="offer"
      aria-disabled={saving}
      onClick={(event) => !saving && !isEarly(event) && onClick()}
    >
      {children}
    </button>
  );
}

function Facts({ log, day }: { log: ListedLog; day: string }) {
  return (
    <dl className="facts">
      <div>
        <dt>Logged</dt>
        <dd>
          {log.minutes} min
          {log.date !== day && <small> on {dateName(log.date)}</small>}
        </dd>
      </div>
      <div>
        <dt>Effort</dt>
        <dd>
          {log.effort} <small>of 10</small>
        </dd>
      </div>
    </dl>
  );
}

const areas = [
  ["breathing", "Breathing"],
  ["legs", "Legs"],
  ["upperBody", "Upper body"],
] as const;

function Ratings({ log }: { log: ListedLog }) {
  if (areas.every(([area]) => log.ratings[area] === undefined)) return null;
  return (
    <dl className="facts rated">
      {areas.map(([area, name]) => (
        <div key={area}>
          <dt>{name}</dt>
          <dd>{log.ratings[area] ?? "Unrated"}</dd>
        </div>
      ))}
    </dl>
  );
}

type DayProps = Pick<GroundProps, "today" | "onOpen"> & {
  days: ReadonlyMap<string, readonly WeekEntry[]>;
  entries: readonly WeekEntry[];
  day: string;
};

function Day({ days, entries, day, today, onOpen }: DayProps) {
  const { planned, logged } = totalsOf(entries);
  const waiting = unlogged(days);
  const latest = waiting.filter(({ date }) => date <= today).at(-1);
  const next = waiting.find(({ date }) => date > today);
  return (
    <>
      <div className="head">
        <p>{todayOr(day, today)}</p>
      </div>
      <Title>{entries.length === 0 ? "No sessions" : "All logged"}</Title>
      {entries.length > 0 && (
        <p className="what">
          {duration(logged)} logged, {duration(planned)} planned
        </p>
      )}
      <div className="work">
        {entries.length > 0 ? (
          <ul className="choose">
            {entries.map((entry) => (
              <li key={idOf(entry)}>
                <button type="button" onClick={() => onOpen({ day, session: idOf(entry) })}>
                  <b>{(entry.kind === "plan" ? entry.plan : entry.log).sessionType}</b>
                  <span>{wordsOf(entry)}</span>
                  <span>Effort {entry.log?.effort}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          day === today && (
            <ul className="choose">
              {latest && <PlanButton plan={latest} note=", no log this week" onOpen={onOpen} />}
              {next && <PlanButton plan={next} note=", planned" onOpen={onOpen} />}
            </ul>
          )
        )}
      </div>
    </>
  );
}

function wordsOf(entry: WeekEntry) {
  const { minutes, note } = layerWords(entry, true);
  return note === undefined ? minutes : `${minutes}, ${note}`;
}

type WeekProps = Pick<GroundProps, "today" | "onOpen"> & {
  days: ReadonlyMap<string, readonly WeekEntry[]>;
};

function Week({ days, today, onOpen }: WeekProps) {
  const entries = [...days.values()].flat();
  const plans = entries.filter(({ kind }) => kind === "plan");
  const waiting = unlogged(days).filter(({ date }) => date <= today);
  if (entries.length === 0) {
    return (
      <div className="so-far">
        <Title>No sessions</Title>
      </div>
    );
  }
  return (
    <div className="so-far">
      <p id={TITLE} tabIndex={-1}>
        {plans.length === 0
          ? "No planned sessions"
          : `${plans.filter(({ log }) => log).length} of ${plans.length} planned sessions have a log this week`}
      </p>
      {waiting.length > 0 && (
        <ul className="choose">
          {waiting.map((plan) => (
            <PlanButton key={plan.id} plan={plan} note=", no log this week" onOpen={onOpen} />
          ))}
        </ul>
      )}
    </div>
  );
}

type PlanButtonProps = { plan: ListedPlan; note: string; onOpen: GroundProps["onOpen"] };

function PlanButton({ plan, note, onOpen }: PlanButtonProps) {
  return (
    <li>
      <button type="button" onClick={() => onOpen({ day: plan.date, session: plan.id })}>
        <span>
          <b>{plan.sessionType}</b>, {dayName(plan.date)}
          {note}
        </span>
        <Icon name="next" />
      </button>
    </li>
  );
}
