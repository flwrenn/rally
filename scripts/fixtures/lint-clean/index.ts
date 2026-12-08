// Ordinary code that the plugins must leave alone.
import type Module from "node:module";
import type { SourceMap } from "node:module";

export type { SourceMapping } from "node:module";
export type Loaded = Module;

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
export const caption = (captions: Record<string, string>, value: string) =>
  captions[value.replaceAll("\u00a0", "")];
export const typography = (marks: Record<string, string>) => marks["\u2019"];
export const folder = (sizes: Record<string, number>) => sizes["C:\\users"];
// A package.json "exports" condition named require, read as data.
export const commonJsEntry = (module: { require?: string }) => module.require;
