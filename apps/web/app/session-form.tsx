import { SPORTS, TIERS } from "@rally/engine";
import type { SubmitEventHandler } from "react";
import type { NewSession, SessionField, SessionKind } from "../lib/ground";
import { DateField } from "./date-field";
import { sports, tiers } from "./labels";
import { AreaFields, EffortField, SaveLog } from "./log-fields";
import { MinutesField } from "./minutes-field";
import { useSubmit } from "./use-submit";

type SwitchProps = {
  legend: string;
  kind: SessionKind;
  saving: boolean;
  onChoose: (kind: SessionKind) => void;
};

const kinds = [
  ["plan", "Planned"],
  ["log", "Logged"],
] as const;

/** Picks the planned or the logged kind. Its marks are the ones of the key. */
export function KindSwitch({ legend, kind, saving, onChoose }: SwitchProps) {
  return (
    <fieldset className="choices kind" disabled={saving}>
      <legend className="unseen">{legend}</legend>
      <div>
        {kinds.map(([value, label]) => (
          <label key={value}>
            <input
              type="radio"
              name="kind"
              value={value}
              checked={kind === value}
              onChange={() => onChoose(value)}
              // A click on the kind that is shown settles it too, and changes nothing.
              onClick={() => kind === value && onChoose(value)}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type FormProps = {
  draft: NewSession;
  /** Whether the outcome of the last try is known by now, so that its words are old. */
  settled?: boolean;
  /** The session types that the week already has for the chosen sport. */
  types: readonly string[];
  saving: boolean;
  onChoose: (kind: SessionKind) => void;
  onEnter: (field: SessionField, value: string) => void;
  /** Adds the session. Answers what to show when it was not saved. */
  onAdd: (form: FormData) => Promise<string | undefined>;
};

export function SessionForm({
  draft,
  settled,
  types,
  saving,
  onChoose,
  onEnter,
  onAdd,
}: FormProps) {
  const { notice, submit } = useSubmit(onAdd);
  return (
    <>
      <KindSwitch
        legend="The new session is"
        kind={draft.kind}
        saving={saving}
        onChoose={onChoose}
      />
      <div className="work">
        <SessionFields
          draft={draft}
          types={types}
          saving={saving}
          save="Add session"
          notice={settled ? undefined : notice}
          onEnter={onEnter}
          onSubmit={submit}
        />
      </div>
    </>
  );
}

type FieldsProps = {
  draft: NewSession;
  types: readonly string[];
  saving: boolean;
  /** The words on the button of a planned session. */
  save: string;
  notice: string | undefined;
  onEnter: (field: SessionField, value: string) => void;
  onSubmit: SubmitEventHandler<HTMLFormElement>;
};

/** The fields of one session, planned or logged. */
export function SessionFields(props: FieldsProps) {
  const { draft, types, saving, save, notice, onEnter, onSubmit } = props;
  const enter = (field: SessionField) => (value: string) => onEnter(field, value);
  const logged = draft.kind === "log";
  return (
    <form className={logged ? "new-session as-log" : "new-session"} onSubmit={onSubmit}>
      <fieldset disabled={saving}>
        <Choices
          legend="Sport"
          name="sport"
          options={SPORTS.map((sport) => [sport, sports[sport]])}
          chosen={draft.sport}
          onChoose={enter("sport")}
        />
        {draft.sport === "other" && (
          <label className="sport-name">
            Sport name
            <input
              name="sportName"
              required
              value={draft.sportName}
              onChange={(event) => enter("sportName")(event.target.value)}
            />
          </label>
        )}
        <div className="session-type">
          <label>
            Session type
            <input
              name="sessionType"
              required
              value={draft.sessionType}
              onChange={(event) => enter("sessionType")(event.target.value)}
            />
          </label>
          {logged && types.length > 0 && (
            <div className="types">
              <span>From this week</span>
              {types.map((type) => (
                <button
                  key={type}
                  type="button"
                  aria-pressed={draft.sessionType === type}
                  onClick={() => enter("sessionType")(type)}
                >
                  {type}
                </button>
              ))}
            </div>
          )}
        </div>
        <MinutesField value={draft.minutes} onChange={enter("minutes")} />
        <DateField value={draft.date} onChange={enter("date")} />
        {logged ? (
          <>
            <EffortField value={draft.effort} onChange={enter("effort")} />
            <AreaFields ratings={draft} onChange={(area, value) => enter(area)(value)} />
            <SaveLog minutes={draft.minutes} effort={draft.effort} />
          </>
        ) : (
          <>
            <Choices
              legend="Tier"
              name="tier"
              options={TIERS.map((tier) => [tier, tiers[tier]])}
              chosen={draft.tier}
              onChoose={enter("tier")}
            />
            <button type="submit">{save}</button>
          </>
        )}
      </fieldset>
      <p role="status">{notice}</p>
    </form>
  );
}

type ChoicesProps = {
  legend: string;
  name: string;
  options: readonly (readonly [value: string, label: string])[];
  chosen: string;
  onChoose: (value: string) => void;
};

function Choices({ legend, name, options, chosen, onChoose }: ChoicesProps) {
  return (
    <fieldset className={`choices ${name}`}>
      <legend>{legend}</legend>
      <div>
        {options.map(([value, label]) => (
          <label key={value}>
            <input
              type="radio"
              name={name}
              value={value}
              required
              checked={chosen === value}
              onChange={() => onChoose(value)}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
