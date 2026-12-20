import { nutritionOf } from "../lib/nutrition";
import type { ListedTotal } from "../lib/week-record";

const amount = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 });

type NutritionProps = {
  day: string;
  totals: readonly ListedTotal[];
  /** A day after today, which cannot have been logged yet. */
  upcoming: boolean;
};

export function DayNutrition({ day, totals, upcoming }: NutritionProps) {
  const nutrition = nutritionOf(totals, day);
  if (nutrition.kind === "none") {
    return upcoming ? null : <p className="nutrition">No nutrition totals</p>;
  }
  return (
    <dl className="nutrition">
      {nutrition.items.map(({ label, total }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            {total === undefined
              ? "no total"
              : `${amount.format(Number(total.value))} ${total.unit}`}
          </dd>
        </div>
      ))}
    </dl>
  );
}
