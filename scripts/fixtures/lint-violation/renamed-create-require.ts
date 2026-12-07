import { createRequire as makeLoader } from "node:module";

export const load = makeLoader(import.meta.url);
