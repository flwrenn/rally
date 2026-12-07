declare const builtin: Record<string, (from: string) => unknown> | undefined;

export const loaderModule = builtin?.getBuiltinModule;
