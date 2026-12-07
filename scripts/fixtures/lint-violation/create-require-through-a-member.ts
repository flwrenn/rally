declare const nodeModule: Record<string, (url: string) => unknown>;

export const load = nodeModule.createRequire("file:///");
