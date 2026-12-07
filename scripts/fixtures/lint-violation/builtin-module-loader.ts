declare const process: { getBuiltinModule: (id: string) => Record<string, unknown> };

export const { createRequire: makeLoader } = process.getBuiltinModule("module");
