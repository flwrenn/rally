export function load(require?: (id: string) => unknown) {
  return require?.("@rally/db");
}
