declare const require: (id: string) => unknown;

export const leaked = (require)("@rally/db");
