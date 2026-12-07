declare const module: { require: (id: string) => unknown } | undefined;

export const leaked = module?.["require"]("@rally/db");
