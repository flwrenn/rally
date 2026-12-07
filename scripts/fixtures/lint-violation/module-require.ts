declare const module: { require: (id: string) => unknown };

export const leaked = module.require("../../db/src/marker.ts");
