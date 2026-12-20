import { nutritionOf } from "../lib/nutrition";
import type { ListedTotal } from "../lib/week-record";

// Formatting the decimal text, not a Number, rounds the exact value: 212.44999999999999999
// would become 212.45 as a double and show as 212.5.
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
            {total === undefined ? "no total" : `${amount.format(total.value)} ${total.unit}`}
          </dd>
        </div>
      ))}
    </dl>
  );
}
