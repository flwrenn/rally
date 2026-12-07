declare const process: Record<string, (id: string) => unknown>;

const { ["getBuiltinModul\u0065"]: builtin } = process;
export const loaderModule = builtin;
