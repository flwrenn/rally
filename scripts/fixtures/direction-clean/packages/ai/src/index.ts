export async function load() {
  // Not the database: await import("@rally/db")
  return await import(/* loaded late */ "@rally/engine");
}
