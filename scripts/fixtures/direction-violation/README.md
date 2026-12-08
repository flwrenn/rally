# Planted direction violations

Each folder is a small workspace root that holds exactly one violation of boundary 12 in `docs/ARCHITECTURE.md`. `scripts/check.sh` runs `scripts/check-dependency-direction.ts` on every folder here and fails if the gate passes any of them.

The gate asks the compiler what each package imports. So every package here has a `tsconfig.json` that extends the repo's base config, and the gate runs the repo's compiler on it. Nothing else reads these files. They are not workspace members, and Biome, `pnpm typecheck`, and Vitest skip them.

A fixture has no installed `node_modules`, so the compiler resolves no package by name here. Two cases hold a `node_modules` folder of their own, added to git by force because the repo ignores that name. `link-kept-as-written` holds a link under a neutral name, and the gate rejects it by where the link really leads. `forbidden-name-installed` holds a copy of a forbidden package, and the gate rejects it by the name. A case that needs the compiler to reach a sibling's file holds the sibling too, and reaches it by a path or by an alias in tsconfig `paths`.

| What the gate rejects | Cases |
|---|---|
| A manifest that breaks the table | `unknown-package`, `name-mismatch`, `sibling-declared`, `sibling-declared-by-alias`, `engine-declares-adapter`, `local-path-dependency`, `bare-path-dependency` |
| A package.json `imports` entry that names another package, the loader's module, or a path outside the package | `imports-alias-to-sibling`, `imports-alias-to-allowed`, `imports-condition-to-allowed`, `imports-alias-to-loader`, `imports-alias-leaves-package`, `imports-climbs-out-of-a-dependency`, `imports-climbs-out-with-backslashes`, `imports-wildcard-names-the-package` for a target whose package is whatever the import names, `imports-wildcard-over-a-link` for a folder of targets that holds a link out of the package, and `nested-imports-to-sibling` and `linked-nested-manifest` for a package.json deeper in the package, the second one a link |
| The name of a package the row forbids | `sibling-imported`, `sibling-reexported`, `side-effect-import`, `type-only-import`, `dynamic-import`, `type-reference-to-sibling`, `types-option-names-sibling`, `forbidden-name-installed` |
| The same, in a spelling the text gate once misread | `escaped-specifier`, `import-in-template-expression`, `import-after-keyword-in-string`, `comment-before-specifier` |
| A file of a package the row forbids | `relative-escape`, `alias-to-sibling`, `reference-path-to-sibling`, `link-kept-as-written`, `asset-path-to-sibling`, `asset-alias-to-sibling`, `asset-alias-with-a-query`, `alias-with-a-query-to-a-source-file`, `reference-path-to-link`, `asset-path-through-link`, `asset-link-with-a-query`, `typed-stylesheet-through-a-link` for a stylesheet that the compiler reads through a declaration file beside it |
| A stylesheet that imports a file outside its package | `stylesheet-import-to-sibling` |
| A module named by URL, which the compiler does not follow and Node loads | `file-url-import` |
| A file with no extension, which Node loads as a module and the compiler never reads | `declaration-beside-a-file-without-extension`, `import-of-a-file-without-extension`, `imports-target-without-extension` |
| An entry field of a package.json that leaves the package or names another | `main-leaves-package`, `browser-field-names-sibling`, and `nested-main-to-sibling` for a package.json deeper in the package |
| An allowed package under another name | `alias-to-allowed`, `allowed-declared-by-alias` |
| A path that leaves the package, also into an allowed one | `relative-into-allowed`, `reference-path-without-dots` |
| An import the compiler resolves to a file it does not read | `untyped-javascript-import`, an alias onto a JavaScript file outside every package. Only the file name the compiler resolved rejects it, so the case fails when the gate stops reading that name |
| The package's own name | `self-import` |
| A file outside every package | `alias-outside-every-package` |
| A source file the compiler does not read | `unread-file`, `javascript-file`, `linked-source-file` |
| A CommonJS file | `commonjs-typescript-file`, and `commonjs-file`, which the compiler reads, so that only this rule rejects it |
| A tsconfig that names a file outside its package | `tsconfig-includes-sibling`, `default-include-link` |
| A package with no tsconfig | `no-tsconfig` |

`scripts/fixtures/direction-clean` is the opposite case. It is a root that uses every import the table allows, beside comments that quote the imports it forbids and ordinary lines that the text gate once reported as imports. Its tsconfig `paths` stand in for the links an install makes, so the compiler resolves its imports. `scripts/check.sh` fails if the gate rejects it.

When you add a rule to the gate, add a folder here with one package that breaks only that rule. Then turn the rule off and see that the gate passes the folder.
