export async function load() {
  // Not the database: await import("@rally/db")
  return await import(/* loaded late */ "@rally/engine");
}

// Ordinary code that names a keyword in a string at the end of a line.
const missing = 0;
export const keywords = [
  "from",
  "import",
  "require",
];
export const issues = [{ field: "from", problem: missing }, { field: "import", problem: missing }];

// Ordinary code that names a keyword inside a string, with more text after it.
export const label = (field: string, a: string) => (field === "from" ? `${a}` : "to");
export const heading = "Plan import (paste or photo)";
export const hint = 'Use require ( or import ( to load "100%" of it';
const feature = "Plan";
export const help = `${feature} import (paste or photo), from ${keywords.length} sources`;

// Ordinary code that declares a method named after a keyword.
export interface Importer {
  import(text: string): Promise<number>;
  require(name?: string): void;
}
export class PlanImporter implements Importer {
  async import(text: string): Promise<number> {
    return text.length;
  }
  require() {}
}

// Ordinary code that the text gate reported, and that the compiler reads as text or as a name.
export const continued = "Use import(\
  the plan) to load it";
export const loader = {
  import(text) {
    return text;
  },
};
