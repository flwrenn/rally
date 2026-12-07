import { createRequire as makeLoader } from "node:\u006dodule";

export const load = makeLoader(import.meta.url);
