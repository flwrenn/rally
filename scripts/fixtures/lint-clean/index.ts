// Ordinary code that the two plugins must leave alone.
export const loader = {
  require() {},
  import(name: string) {
    return name;
  },
};
export const copy = "Plan import (paste or photo), or require(it)";
export const fs = () => import("node:fs");
export const path = () => import('node:path');
