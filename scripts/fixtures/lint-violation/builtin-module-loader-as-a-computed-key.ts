declare const process: Record<string, (id: string) => unknown>;

const { ["getBuiltinModule"]: builtin } = process;
export const loaderModule = builtin;
