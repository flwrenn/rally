declare const module: { require(id: string): unknown };

export const load = module!.require;
