declare const process: Record<string, (id: string) => unknown>;

const { [/* hidden */ "getBuiltinModule"]: builtin } = process;
export const loaderModule = builtin;
