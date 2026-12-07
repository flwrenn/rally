declare const process: { getBuiltinModule: (id: string) => Record<string, unknown> };

const { getBuiltinModule } = process;
export const loaderModule = getBuiltinModule;
