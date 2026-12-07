// Ordinary code that the plugins must leave alone.
import type { SourceMap } from "node:module";

export type Mapping = SourceMap;
export const loader = {
  require() {},
  import(name: string) {
    return name;
  },
};
export const copy = "Plan import (paste or photo), or require(it)";
export const fs = () => import("node:fs");
export const path = () => import('node:path');
export const json = () => import("./data.json", { with: { type: "json" } });
export const quoted = () => import("./it's-fine.ts");
export const via = { kind: "module", from: "./module" };
export const named = new Error("node:module").message === "node:module";
export const accented = "caf\u00e9, and a tab\t";
export const label = { name: "getBuiltinModule", ["normal"]: 1 };
export const picked = label["normal"];
export const word = ["createRequire", "require"].length;
