declare const loaders: Record<string, (url: string) => unknown>;

export const load = loaders["createRequire"]("file:///");
