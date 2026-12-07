declare const require: (id: string) => { marker: string };

export const leaked = require("../../db/src/marker.ts").marker;
