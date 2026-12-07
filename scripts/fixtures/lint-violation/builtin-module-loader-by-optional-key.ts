declare const process: Record<string, (id: string) => unknown> | undefined;

export const loaderModule = process?.["getBuiltinModule"]("module");
