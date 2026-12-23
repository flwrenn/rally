import type { LogDraft } from "../lib/ground";
import type { ListedPlan } from "../lib/week-record";
import { DateField } from "./date-field";
import { AreaFields, EffortField, SaveLog } from "./log-fields";
import { MinutesField } from "./minutes-field";
import { useSubmit } from "./use-submit";

/** Logs the session that carried out `plan`. Answers what to show when it was not saved. */
export type LogSession = (plan: ListedPlan, form: FormData) => Promise<string | undefined>;

type CardProps = {
  plan: ListedPlan;
  draft: LogDraft;
  saving: boolean;
  onDraft: (plan: ListedPlan, draft: LogDraft) => void;
  onLog: LogSession;
};

export function LoggingCard({ plan, draft, saving, onDraft, onLog }: CardProps) {
  const { notice, submit } = useSubmit((form) => onLog(plan, form));
  const enter = (field: keyof LogDraft) => (value: string) =>
    onDraft(plan, { ...draft, [field]: value });

  return (
    <form className="log" onSubmit={submit}>
      <fieldset disabled={saving}>
        <MinutesField value={draft.minutes} onChange={enter("minutes")} />
        <DateField value={draft.date} onChange={enter("date")} />
        <EffortField value={draft.effort} onChange={enter("effort")} />
        <AreaFields ratings={draft} onChange={(area, value) => enter(area)(value)} />
        <SaveLog minutes={draft.minutes} effort={draft.effort} />
      </fieldset>
      <p role="status">{notice}</p>
    </form>
  );
}
