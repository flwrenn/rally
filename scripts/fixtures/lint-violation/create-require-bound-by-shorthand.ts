declare const loaders: Record<string, (from: string) => unknown>;

export const { createRequire } = loaders;
