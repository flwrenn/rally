declare const builtin: Record<string, (url: string) => unknown>;

export const { createRequire: makeLoader } = builtin;
