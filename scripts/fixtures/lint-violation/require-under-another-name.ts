declare const require: (id: string) => unknown;

const load = require;
export const leaked = load("@rally/db");
