import type { ListedTotal } from "./week-record";

/** The nutrition totals the week shows, in the order it shows them. */
export const NUTRITION = [
  { type: "Dietary Calories", label: "Calories" },
  { type: "Carbohydrates", label: "Carbohydrate" },
  { type: "Protein", label: "Protein" },
  { type: "Total Fat", label: "Fat" },
] as const;

export type NutritionItem = {
  readonly label: (typeof NUTRITION)[number]["label"];
  /** Undefined when the day has no total of the type, which is not a total of zero. */
  readonly total: Pick<ListedTotal, "value" | "unit"> | undefined;
};

export type DayNutrition =
  | { readonly kind: "none" }
  | { readonly kind: "totals"; readonly items: readonly NutritionItem[] };

export function nutritionOf(totals: readonly ListedTotal[], day: string): DayNutrition {
  const ofDay = totals.filter((total) => total.day === day);
  const items = NUTRITION.map(({ type, label }): NutritionItem => {
    const total = ofDay.find((candidate) => candidate.type === type);
    return { label, total: total && { value: total.value, unit: total.unit } };
  });
  return items.some(({ total }) => total !== undefined)
    ? { kind: "totals", items }
    : { kind: "none" };
}
