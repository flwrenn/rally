declare const module: { require: (id: string) => unknown } | undefined;

export const load = module!["require"];
