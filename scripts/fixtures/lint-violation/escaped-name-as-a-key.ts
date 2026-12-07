declare const loaders: Record<string, (from: string) => unknown>;

const { createR\u0065quire: makeLoader } = loaders;
export const load = makeLoader;
