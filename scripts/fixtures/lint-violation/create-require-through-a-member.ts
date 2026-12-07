declare const nodeModule: { createRequire: (url: string) => (id: string) => unknown };

export const load = nodeModule.createRequire("file:///");
