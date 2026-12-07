declare const process: Record<string, (id: string) => unknown>;

export const loaderModule = process[`getBuiltinModule`]("module");
