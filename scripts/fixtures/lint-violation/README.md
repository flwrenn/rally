# Planted lint violations

Each file holds one thing that the direction gate cannot follow and that a lint plugin in `scripts/lint` therefore bans: any use of the name `require`, `createRequire` or `getBuiltinModule`, called or not, `module.require`, an import of the module `node:module`, an `import()` whose target is not a string literal, a module name or an identifier written with an escape, or a key in brackets that spells a letter with one.

Biome skips `scripts/fixtures`. So `scripts/check.sh` copies each file to a path Biome reads, lints it with the repo's own `biome.json`, and fails unless a plugin rejects it. `scripts/fixtures/lint-clean` is the opposite case: ordinary code that names the same words, which must pass.

When you add a pattern to a plugin, add a file here that only that pattern rejects.
