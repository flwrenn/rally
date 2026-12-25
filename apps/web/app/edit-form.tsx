import type { ReactNode } from "react";
import type { Editing, Half } from "../lib/editing";
import type { SessionField, SessionKind } from "../lib/ground";
import { dateName } from "./labels";
import { KindSwitch, SessionFields } from "./session-form";
import { useSubmit } from "./use-submit";

/** The question before a delete. It takes the focus when it opens. */
export const QUESTION = "delete-question";
/** The button that asks it. It takes the focus back when the session is kept. */
export const DELETE = "delete-session";

const deletes = { plan: "Delete planned session", log: "Delete log" };

/** Answers what to show when it was not done. */
type Attempted = () => Promise<string | undefined>;

type FormProps = {
  editing: Editing;
  saving: boolean;
  onSwitch: (kind: SessionKind) => void;
  onEnter: (field: SessionField, value: string) => void;
  onSave: Attempted;
  onAsk: () => void;
  onKeep: () => void;
  onDelete: Attempted;
};

/** The form of a saved session. It is the New session form, filled in, with a way to delete. */
export function EditForm({ editing, saving, onSwitch, onEnter, ...on }: FormProps) {
  const { half, other, asking } = editing;
  if (asking) {
    return <Question editing={editing} saving={saving} onKeep={on.onKeep} onDelete={on.onDelete} />;
  }
  return (
    <>
      {other === undefined ? (
        <p className="what">{standing(half)}</p>
      ) : (
        <KindSwitch legend="Change what was" kind={half.kind} saving={saving} onChoose={onSwitch} />
      )}
      <Entries key={half.kind} half={half} saving={saving} onEnter={onEnter} onSave={on.onSave} />
      <button
        type="button"
        id={DELETE}
        className="drop"
        aria-disabled={saving}
        onClick={() => !saving && on.onAsk()}
      >
        {deletes[half.kind]}
      </button>
    </>
  );
}

function standing({ kind, was }: Half): string {
  if (kind === "plan") return "Planned";
  return was.plannedSessionId === undefined
    ? "Logged, unplanned"
    : "Logged for a plan not shown this week";
}

type EntriesProps = {
  half: Half;
  saving: boolean;
  onEnter: (field: SessionField, value: string) => void;
  onSave: Attempted;
};

function Entries({ half, saving, onEnter, onSave }: EntriesProps) {
  const { notice, submit } = useSubmit(onSave);
  return (
    <div className="work">
      <SessionFields
        draft={half.draft}
        types={[]}
        saving={saving}
        save="Save session"
        notice={notice}
        onEnter={onEnter}
        onSubmit={submit}
      />
    </div>
  );
}

type QuestionProps = {
  editing: Editing;
  saving: boolean;
  onKeep: () => void;
  onDelete: Attempted;
};

function Question({ editing: { half, other }, saving, onKeep, onDelete }: QuestionProps) {
  const { notice, submit } = useSubmit(onDelete);
  return (
    <div className="work">
      <form className="ask" onSubmit={submit}>
        <p id={QUESTION} tabIndex={-1}>
          <b>{half.kind === "log" ? "Delete this log?" : "Delete this planned session?"}</b>{" "}
          <span>{consequence(half, other)}</span>
        </p>
        <fieldset disabled={saving}>
          <button type="button" onClick={onKeep}>
            Keep
          </button>
          <button type="submit">{deletes[half.kind]}</button>
        </fieldset>
        <p role="status">{notice}</p>
      </form>
    </div>
  );
}

/** What goes, by the values that are stored, and what stays. */
function consequence(half: Half, other: Half | undefined): ReactNode {
  const { minutes, date } = half.was;
  if (half.kind === "plan") {
    // The week does not list a log that is dated in another one.
    const isIts = other?.kind === "log" && other.was.plannedSessionId === half.was.id;
    const log = isIts ? `Its log of ${other.was.minutes} min` : "A log in another week";
    return `${minutes} min on ${dateName(date)}. ${log} stays, as unplanned.`;
  }
  // Also when its planned session is in another week.
  const stays = half.was.plannedSessionId ? " The planned session stays, with no log." : "";
  return `${minutes} min, effort ${half.was.effort}, on ${dateName(date)}.${stays}`;
}
