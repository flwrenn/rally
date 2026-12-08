// Ordinary code that the plugins must leave alone.
export const loader = {
  require() {},
  import(name: string) {
    return name;
  },
};
export const copy = "Plan import (paste or photo), or require(it)";
export const fs = () => import("node:fs");
export const path = () => import('node:path');
export const os = () => import(`node:os`);
export const price = () => import(`./price$1.ts`);
export const json = () => import("./data.json", { with: { type: "json" } });
export const quoted = () => import("./it's-fine.ts");
export const via = { kind: "module", from: "./module" };
export const word = ["createRequire", "require"].length;
// A package.json "exports" condition named require, read as data.
export const commonJsEntry = (module: { require?: string }) => module.require;
