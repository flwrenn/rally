declare const process: Record<string, (id: string) => unknown>;

const { getBuiltinModule } = process;
export const loaderModule = getBuiltinModule;
