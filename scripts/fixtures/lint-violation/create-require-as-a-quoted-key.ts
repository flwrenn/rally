declare const loaders: Record<string, (from: string) => unknown>;

const { "createRequire": makeLoader } = loaders;
export const load = makeLoader;
