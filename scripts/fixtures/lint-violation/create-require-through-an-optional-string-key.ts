declare const builtin: Record<string, (from: string) => unknown> | undefined;

export const load = builtin?.["createRequire"];
