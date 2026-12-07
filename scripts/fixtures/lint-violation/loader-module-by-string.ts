declare const registry: { get: (id: string) => unknown };

export const loaderModule = registry.get("node:module");
