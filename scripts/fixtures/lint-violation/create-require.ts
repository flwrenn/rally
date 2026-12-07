declare const createRequire: (url: string) => (id: string) => unknown;

export const load = createRequire("file:///");
