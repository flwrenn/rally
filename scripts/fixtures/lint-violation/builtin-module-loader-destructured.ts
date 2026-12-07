declare const process: Record<string, (id: string) => unknown>;

export const { getBuiltinModule } = process;
