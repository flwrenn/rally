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
