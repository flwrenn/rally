// Enforces docs/ARCHITECTURE.md boundary 12 (decision D36): dependencies point
// at the engine. DIRECTION below is the only place the direction is written.
//
// The gate asks the TypeScript compiler which file each import reaches, and
// applies the table to the answer. It used to find imports by matching text,
// and each review round proved another spelling it missed or another
// ordinary line it failed. The compiler reads the language, so spelling is
// not this file's problem.
//
// The compiler does not follow a `require` in a TypeScript file, nor an
// import whose target is computed. Both are banned by the lint plugins,
// scripts/lint/*.grit, which match syntax: the names `require`,
// `createRequire` and `getBuiltinModule`, an import of the module that holds
// `createRequire`, a computed import, and a name written with an escape.
// What stays unseen is a module
// loaded with no import and none of those names, as through `globalThis` or
// `new Function`, one of those names written only as text, a path handed to a
// test tool such as `vi.importActual`, and an alias that only a bundler
// knows, which the compiler reports as unresolved.
//
// usage: node scripts/check-dependency-direction.ts [ROOT]   (default: the repo root)
// exit:  0 clean, 1 violations found, 2 bad invocation or a compiler run that proves nothing.
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";

type Row = { readonly name: string; readonly mayDependOn: readonly string[] };

const DIRECTION: ReadonlyMap<string, Row> = new Map([
  ["packages/engine", { name: "@rally/engine", mayDependOn: [] }],
  ["packages/db", { name: "@rally/db", mayDependOn: ["@rally/engine"] }],
  ["packages/ingest", { name: "@rally/ingest", mayDependOn: ["@rally/engine"] }],
  ["packages/ai", { name: "@rally/ai", mayDependOn: ["@rally/engine"] }],
  [
    "apps/web",
    {
      name: "@rally/web",
      mayDependOn: ["@rally/engine", "@rally/db", "@rally/ingest", "@rally/ai"],
    },
  ],
]);

const WORKSPACE_GLOBS = ["packages", "apps"];
const DEPENDENCY_FIELDS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
];
const SOURCE_FILE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
// CommonJS files. The compiler does not follow a `require` call in a
// TypeScript file, and the lint ban on `require` should never have to argue
// with a file type.
const COMMONJS_FILE = /\.(?:cjs|cts)$/;
// The folders .gitignore keeps out of the repo. Nothing else is skipped, so a
// source folder cannot hide behind a name that only looks like build output.
const SKIPPED_FOLDERS = new Set(["node_modules", ".next", "coverage"]);

const WORKSPACE_NAME = /@rally\/[\w.-]+/g;
// A range that names a folder instead of a package, such as link:../ingest
// or a bare ../ingest, which pnpm links the same way.
const LOCAL_PATH_RANGE = /^(?:link|file|portal):|^(?:workspace:)?(?:\.{0,2}|~)\//;
// A specifier that names a file by where it is instead of a package: "./a",
// "../a", ".", "..", or a path from the root of the disk.
// A stylesheet's own imports: `@import "a.css"`, `@import url(a.css)`. The
// compiler reads no stylesheet, and a bundler follows these.
const STYLESHEET = /\.css$/;
const STYLE_IMPORT = /@import\s+(?:url\(\s*)?(?:"([^"]+)"|'([^']+)'|([^"'\s)]+))/g;
const PATH_SPECIFIER = /^(?:\.{1,2}(?:\/|$)|\/)/;
// A module named by URL. Node loads one, and the compiler follows none.
const URL_SPECIFIER = /^(?:file|data|https?|blob):/i;

// --traceResolution says where every import of every file leads, with the
// specifier as the language reads it. --explainFiles lists the files the
// compiler reads. It also lists an import, but as written in the source,
// escapes and all, and only when the target is a file the compiler reads: an
// import of a .js file with no types is missing from it and is in the trace.
const COMPILER_FLAGS = [
  "--noEmit",
  "--pretty",
  "false",
  "--traceResolution",
  "--explainFiles",
  "-p",
  ".",
];
// The specifier ends at the first "' from '", so a file with those words in
// its name is read whole.
const RESOLVING_MODULE = /^======== Resolving module '(.*?)' from '(.*)'\. ========$/;
const RESOLVING_TYPES =
  /^======== Resolving type reference directive '(.*)', containing file '(.*?)', root directory '.*'\. ========$/;
const RESOLVED_TO =
  /^successfully resolved to '(.*?)'(?: with Package ID '.*')?(?:, primary: (?:true|false))?\. ========$/;
const REFERENCED_BY_PATH = /^ {3}Referenced via '(.*?)' from file '(.*)'$/;
// Why --explainFiles says a file is read when the tsconfig names it and no
// import leads to it.
const NAMED_BY_TSCONFIG =
  /^ {3}(?:Matched by (?:default )?include pattern|Part of 'files' list|Root file specified)/;
const UNRESOLVED_DIAGNOSTIC = /^(.+)\((\d+),\d+\): error TS(?:2307|2882|2688): (.*)$/;
// What the compiler says when it cannot use a tsconfig as written: an option
// it does not know, a file "extends" does not find, no input at all. It then
// carries on with what is left, and what it prints proves nothing.
const CONFIG_DIAGNOSTIC = /^(?:.+[(][0-9]+,[0-9]+[)]: )?error TS(?:5[0-9]{3}|18003): (.*)$/;
// Any complaint about a file that is not source, such as a missing comma: the
// tsconfig itself, or a config it extends under any name.
const LOCATED_DIAGNOSTIC = /^(.+)[(][0-9]+,[0-9]+[)]: error TS[0-9]+: (.*)$/;
// Where the compiler looks for a module it then may not resolve. For an alias
// in tsconfig "paths" this is the file the alias stands for.
const CANDIDATE =
  /^Loading module as file [/] folder, candidate module location '(.*)', target file types: /;
// The compiler's name for "the `types` option of the tsconfig in this folder".
const TYPES_OPTION_FILE = "__inferred type names__.ts";

type Violation = {
  readonly file: string;
  readonly line: number | null;
  readonly problem: string;
  readonly text: string;
};

// One thing a file names and where the compiler found it. Paths are absolute.
type Reached = {
  readonly kind: "reached";
  readonly importer: string;
  readonly specifier: string;
  // "path" is a `/// <reference path>`, which names a file even with no "./"
  // in front. Everything else is resolved as a module name.
  readonly via: "module" | "path";
  readonly file: string;
};
type Unresolved = {
  readonly kind: "unresolved";
  readonly importer: string;
  readonly specifier: string;
  // Where the compiler looked for it. A bundler loads a stylesheet or an
  // image from there, though the compiler resolves neither.
  readonly candidates: readonly string[];
};
type Reference = Reached | Unresolved;

// Where the compiler reported an import it could not resolve. Used to print a
// line number, never to decide.
type Located = { readonly importer: string; readonly line: number; readonly message: string };

type Facts = {
  readonly program: ReadonlySet<string>;
  // The files the tsconfig names itself, through "include" or "files".
  readonly roots: ReadonlySet<string>;
  readonly references: readonly Reference[];
  readonly located: readonly Located[];
};

type Package = { readonly folder: string; readonly path: string; readonly row: Row };

function badInvocation(message: string): never {
  console.error(`usage: check-dependency-direction.ts [ROOT] (${message})`);
  process.exit(2);
}

// For a run that cannot say whether the direction holds. It is not a
// rejection, so it does not exit 1.
function provesNothing(message: string): never {
  console.error(`dependency-direction: cannot check, which proves nothing: ${message}`);
  process.exit(2);
}

function isFolder(path: string): boolean {
  return existsSync(path) && statSync(path).isDirectory();
}

function isFile(path: string): boolean {
  return existsSync(path) && statSync(path).isFile();
}

// Node loads a file with no extension as a module. The compiler reads none,
// so nothing checks what such a file imports.
function hasNoExtension(path: string): boolean {
  return extname(path) === "" && isFile(path);
}
const NO_EXTENSION =
  "a file with no extension, which Node loads as a module and the compiler does not read";

// A target with a star stands for the files under a folder that end as the
// target does, and Node takes whichever one an import names. A link among
// them that leads out of the package is another package's file under a name
// of this one.
function linkOutOf(
  folder: string,
  packageFolder: string,
  ending: string,
  seen = new Set<string>(),
): string | null {
  if (!isFolder(folder)) return null;
  const here = realpathSync(folder);
  if (seen.has(here)) return null;
  seen.add(here);
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (SKIPPED_FOLDERS.has(entry.name)) continue;
    if (entry.isSymbolicLink()) {
      // The star can stand for a linked folder's files, and for a linked file
      // only when its name ends as the target does.
      const led = real(path);
      const reachable = isFolder(path) || entry.name.endsWith(ending);
      if (reachable && led !== packageFolder && !isWithin(packageFolder, led)) return path;
    } else if (entry.isDirectory()) {
      const found = linkOutOf(path, packageFolder, ending, seen);
      if (found !== null) return found;
    }
  }
  return null;
}

// What is wrong with a path that a package.json names, or null.
function pathTargetProblem(target: string, folder: string, packageFolder: string): string | null {
  // A pattern such as "./src/*" is judged by the folder before the star.
  const before = target.split("*")[0] ?? target;
  const led = real(resolve(folder, before));
  if (led !== packageFolder && !isWithin(packageFolder, led)) {
    return "a path that leaves the package";
  }
  if (!target.includes("*")) return null;
  const ending = target.slice(target.lastIndexOf("*") + 1);
  const link = linkOutOf(before.endsWith("/") ? led : dirname(led), packageFolder, ending);
  return link === null
    ? null
    : `a folder that holds a link out of the package, ${relative(packageFolder, link)}`;
}

// The line of a package.json that a violation shows, counted from 1.
function lineOf(lines: readonly string[], holds: (line: string) => boolean): number | null {
  const found = lines.findIndex(holds);
  return found === -1 ? null : found + 1;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// A root outside the working directory, as a scratch root is, reads better
// whole than as a row of "../".
function shown(path: string): string {
  const fromHere = relative(process.cwd(), path);
  return fromHere.startsWith("..") ? path : fromHere || ".";
}

function isWithin(folder: string, file: string): boolean {
  return file.startsWith(folder + sep);
}

// With preserveSymlinks the compiler prints a linked file where the link is,
// under node_modules. Where the file really is decides whose it is. For a path
// that does not exist, the part that does is followed, so a folder that is a
// link still leads where it leads.
function real(file: string): string {
  const missing: string[] = [];
  let existing = file;
  while (!existsSync(existing)) {
    const parent = dirname(existing);
    if (parent === existing) return file;
    missing.unshift(basename(existing));
    existing = parent;
  }
  return join(realpathSync(existing), ...missing);
}

// A bundler reads "./a.txt?raw" as the file "./a.txt", loaded another way.
function withoutQuery(path: string): string {
  return path.replace(/[?#].*$/, "");
}

function isInstalled(file: string): boolean {
  return file.split(sep).includes("node_modules");
}

function workspaceFolders(root: string): string[] {
  return WORKSPACE_GLOBS.flatMap((glob) =>
    isFolder(join(root, glob))
      ? readdirSync(join(root, glob))
          .sort()
          .map((entry) => `${glob}/${entry}`)
          .filter((folder) => existsSync(join(root, folder, "package.json")))
      : [],
  );
}

// A link is followed, so that a linked file or folder is scanned like any
// other. `seen` holds the real folders already walked, against a link that
// leads back up.
function sourceFiles(
  folder: string,
  seen: Set<string> = new Set(),
  pattern: RegExp = SOURCE_FILE,
): string[] {
  const here = realpathSync(folder);
  if (seen.has(here)) return [];
  seen.add(here);
  return readdirSync(folder, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => {
      const path = join(folder, entry.name);
      if (isFolder(path)) {
        return SKIPPED_FOLDERS.has(entry.name) ? [] : sourceFiles(path, seen, pattern);
      }
      return isFile(path) && pattern.test(entry.name) ? [path] : [];
    });
}

function packageNamed(specifier: string): string | null {
  return specifier.startsWith("@rally/") ? specifier.split("/").slice(0, 2).join("/") : null;
}

function mayNot(row: Row, target: string): string {
  const allowed = row.mayDependOn.length > 0 ? row.mayDependOn.join(", ") : "nothing";
  return `${target}, which ${row.name} may not depend on (it may depend on: ${allowed})`;
}

function stringsIn(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(stringsIn);
  return isRecord(value) ? Object.values(value).flatMap(stringsIn) : [];
}

function importsTargetProblem(
  target: string,
  folder: string,
  packageFolder: string,
  row: Row,
): string | null {
  const named = packageNamed(target);
  if (named !== null) {
    return row.mayDependOn.includes(named)
      ? `gives ${named} another name, and a package uses another only by its name`
      : `maps a name onto ${mayNot(row, named)}`;
  }
  if (/^(?:node:)?module$/.test(target)) {
    return "maps a name onto the module that holds createRequire, which the lint bans";
  }
  if (!PATH_SPECIFIER.test(target)) {
    // A star in the package's own name lets the import choose the package.
    const packageName = target.split("/").slice(0, target.startsWith("@") ? 2 : 1);
    if (packageName.join("/").includes("*")) {
      return "maps a name onto whatever package the import names";
    }
    // A dependency's name followed by ".." climbs out of the dependency.
    return target.split(/[\\/]/).includes("..")
      ? "maps a name onto a path that climbs out of a dependency"
      : null;
  }
  const problem = pathTargetProblem(target, folder, packageFolder);
  if (problem !== null) return `maps a name onto ${problem}`;
  // Node takes this branch of an entry where the compiler may take another.
  return hasNoExtension(real(resolve(folder, target))) ? `maps a name onto ${NO_EXTENSION}` : null;
}

// "imports" gives a folder private names for modules. The compiler may take
// one branch of an entry and the run time another, so every target is read
// here: it may name a file of the package or an installed dependency, and
// nothing else.
function importsViolations(
  file: string,
  manifest: Record<string, unknown>,
  lines: readonly string[],
  packageFolder: string,
  row: Row,
): Violation[] {
  return [...new Set(stringsIn(manifest.imports))].flatMap((target) => {
    const problem = importsTargetProblem(target, dirname(file), packageFolder, row);
    if (problem === null) return [];
    const line = lineOf(lines, (candidate) => candidate.includes(JSON.stringify(target)));
    return [
      {
        file,
        line,
        problem: `"imports" ${problem}`,
        text: JSON.stringify(target),
      },
    ];
  });
}

// The entry fields say which file stands for a folder. The compiler reads
// "types" and "exports", and a bundler or a test runner reads "main",
// "module" and "browser", so each may lead to a different file. Every one of
// them must stay inside the package.
const ENTRY_FIELDS = ["main", "module", "browser", "types", "typings", "exports"] as const;

function entryViolations(
  file: string,
  manifest: Record<string, unknown>,
  lines: readonly string[],
  packageFolder: string,
  row: Row,
): Violation[] {
  return ENTRY_FIELDS.flatMap((field) => {
    const value = manifest[field];
    return [...new Set(stringsIn(value))].flatMap((target) => {
      // A "browser" map stands one module in for another, by path or by name,
      // as "imports" does. Anywhere else a target is a path from this folder.
      const path = pathTargetProblem(target, dirname(file), packageFolder);
      const problem =
        field === "browser" && isRecord(value)
          ? importsTargetProblem(target, dirname(file), packageFolder, row)
          : path === null
            ? null
            : `names ${path}`;
      if (problem === null) return [];
      const line = lineOf(lines, (candidate) => candidate.includes(JSON.stringify(target)));
      return [
        {
          file,
          line,
          problem: `"${field}" ${problem}`,
          text: JSON.stringify(target),
        },
      ];
    });
  });
}

// A package.json deeper in the package can hold "imports" and entry fields
// too. Node and the compiler read the nearest one, and a bundler reads the
// one in a folder that an import names.
function nestedManifestViolations(own: Package): Violation[] {
  return manifestsUnder(own.path).flatMap((file) => {
    const text = readFileSync(file, "utf8");
    const manifest: unknown = JSON.parse(text);
    if (!isRecord(manifest)) return [];
    const lines = text.split("\n");
    return [
      ...importsViolations(file, manifest, lines, own.path, own.row),
      ...entryViolations(file, manifest, lines, own.path, own.row),
    ];
  });
}

// Node reads a package.json that is a link, so links are followed here too.
function manifestsUnder(folder: string, seen: Set<string> = new Set()): string[] {
  const isRoot = seen.size === 0;
  const here = realpathSync(folder);
  if (seen.has(here)) return [];
  seen.add(here);
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (isFolder(path)) return SKIPPED_FOLDERS.has(entry.name) ? [] : manifestsUnder(path, seen);
    return !isRoot && isFile(path) && entry.name === "package.json" ? [path] : [];
  });
}

function manifestViolations(file: string, row: Row): Violation[] {
  const text = readFileSync(file, "utf8");
  const manifest: unknown = JSON.parse(text);
  if (!isRecord(manifest)) throw new Error("it is not a JSON object");
  const lines = text.split("\n");
  const violations: Violation[] = [];

  if (manifest.name !== row.name) {
    const line = lineOf(lines, (candidate) => /^\s*"name"\s*:/.test(candidate));
    violations.push({
      file,
      line,
      problem: `the package in this folder must be named ${row.name}`,
      text: `"name": ${JSON.stringify(manifest.name)}`,
    });
  }

  violations.push(...importsViolations(file, manifest, lines, dirname(file), row));
  violations.push(...entryViolations(file, manifest, lines, dirname(file), row));

  for (const field of DEPENDENCY_FIELDS) {
    const declared = manifest[field];
    if (!isRecord(declared)) continue;
    for (const [key, range] of Object.entries(declared)) {
      if (LOCAL_PATH_RANGE.test(String(range))) {
        const line = lineOf(lines, (candidate) => candidate.includes(`${JSON.stringify(key)}:`));
        violations.push({
          file,
          line,
          problem: `${field} declares a folder, which cannot be checked against the table`,
          text: `${JSON.stringify(key)}: ${JSON.stringify(range)}`,
        });
        continue;
      }
      // The range is read too, because an alias names its target there:
      // "store": "workspace:@rally/db@*".
      const targets = `${key} ${String(range)}`.match(WORKSPACE_NAME) ?? [];
      for (const target of new Set(targets)) {
        if (row.mayDependOn.includes(target)) {
          if (key === target) continue;
          const line = lineOf(lines, (candidate) => candidate.includes(`${JSON.stringify(key)}:`));
          violations.push({
            file,
            line,
            problem: `${field} declares ${target} under another name, and a package uses another only by its name`,
            text: `${JSON.stringify(key)}: ${JSON.stringify(range)}`,
          });
          continue;
        }
        const line = lineOf(lines, (candidate) => candidate.includes(`${JSON.stringify(key)}:`));
        violations.push({
          file,
          line,
          problem: `${field} declares ${mayNot(row, target)}`,
          text: `${JSON.stringify(key)}: ${JSON.stringify(range)}`,
        });
      }
    }
  }
  return violations;
}

function compile(compiler: string, folder: string): Promise<string> {
  return new Promise((done, fail) => {
    // The compiler takes its folder from PWD when PWD names the same folder,
    // and prints paths under it. Both are set, so every path it prints starts
    // at the real root and can be compared with the paths this file builds.
    const child = spawn(compiler, COMPILER_FLAGS, {
      cwd: folder,
      env: { ...process.env, PWD: folder },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const printed: Buffer[] = [];
    const complained: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => printed.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => complained.push(chunk));
    child.on("error", fail);
    child.on("close", (_code, signal) => {
      const output = Buffer.concat(printed).toString("utf8");
      const complaint = Buffer.concat(complained).toString("utf8").trim();
      // The exit code says nothing here: it is 1 for a type error and 2 for a
      // config error, and the compiler prints its answer in both cases. It
      // writes to stderr only when it breaks, and it always prints something.
      if (signal !== null) fail(new Error(`the compiler was stopped by ${signal}`));
      else if (complaint !== "") fail(new Error(`the compiler failed: ${complaint.slice(0, 400)}`));
      else if (output.trim() === "") fail(new Error("the compiler printed nothing"));
      else done(output);
    });
  });
}

// Turns what the compiler printed into plain data. A line that marks a
// resolution and does not read as one stops the run, because a guess here
// could drop an import.
function factsFrom(output: string, folder: string): Facts {
  const unreadable = (line: string) =>
    new Error(`cannot read this line of the compiler's output: ${line.slice(0, 200)}`);
  const lines = output.split(/\r?\n/);
  const program = new Set<string>();
  const roots = new Set<string>();
  const references: Reference[] = [];
  const located: Located[] = [];
  // A resolution can start inside another one: an alias in package.json
  // "imports" resolves its target before the alias itself ends. The inner one
  // may print no end of its own, so an end closes the start it names and
  // drops the starts opened after it.
  const resolving: { start: string; specifier: string; importer: string; candidates: string[] }[] =
    [];
  let listed: string | null = null;

  for (const [index, line] of lines.entries()) {
    if (line.startsWith("======== ")) {
      const module = RESOLVING_MODULE.exec(line);
      const types = RESOLVING_TYPES.exec(line);
      const [label, match] = module ? ["Module name", module] : ["Type reference directive", types];
      if (match !== null) {
        const [, specifier, importer] = match;
        if (specifier === undefined || importer === undefined) throw unreadable(line);
        const inTypesOption = basename(importer) === TYPES_OPTION_FILE;
        resolving.push({
          // The end of a resolution repeats the specifier of its start, so the
          // two are matched as whole text and a quote in a specifier splits nothing.
          start: `======== ${label} '${specifier}' was `,
          specifier,
          importer: inTypesOption ? join(dirname(importer), "tsconfig.json") : importer,
          candidates: [],
        });
        continue;
      }
      const opened = resolving.findLastIndex((candidate) => line.startsWith(candidate.start));
      const ended = resolving[opened];
      if (ended === undefined) throw unreadable(line);
      // A start with no end of its own is the target of an alias in
      // package.json "imports". The manifest check reads those targets.
      resolving.length = opened;
      const result = line.slice(ended.start.length);
      const { specifier, importer, candidates } = ended;
      const file = RESOLVED_TO.exec(result)?.[1];
      if (file !== undefined)
        references.push({ kind: "reached", importer, specifier, via: "module", file: real(file) });
      else if (result === "not resolved. ========")
        references.push({ kind: "unresolved", importer, specifier, candidates });
      else throw unreadable(line);
      continue;
    }
    const candidate = CANDIDATE.exec(line)?.[1];
    if (candidate !== undefined) {
      resolving.at(-1)?.candidates.push(resolve(folder, candidate));
      continue;
    }
    // --explainFiles prints a file on a line of its own and the reasons it is
    // read under it, indented by three spaces. Nothing else the compiler
    // prints is indented by three.
    if (/^ {3}\S/.test(line)) {
      const before = lines[index - 1] ?? " ";
      if (!before.startsWith(" ")) {
        listed = resolve(folder, before);
        program.add(listed);
      }
      if (listed === null) throw unreadable(line);
      if (NAMED_BY_TSCONFIG.test(line)) roots.add(real(listed));
      const [, specifier, importer] = REFERENCED_BY_PATH.exec(line) ?? [];
      if (specifier !== undefined && importer !== undefined) {
        references.push({
          kind: "reached",
          importer: resolve(folder, importer),
          specifier,
          via: "path",
          file: real(listed),
        });
      }
      continue;
    }
    const [, diagnosed, complaint] = LOCATED_DIAGNOSTIC.exec(line) ?? [];
    const config = CONFIG_DIAGNOSTIC.exec(line)?.[1];
    if (config !== undefined) {
      throw new Error(`the compiler could not use tsconfig.json: ${config.slice(0, 200)}`);
    }
    // An error in a file that is not source is one in a tsconfig, under any
    // name, or in a data file. Either way the compiler's answer is partial.
    if (diagnosed !== undefined && complaint !== undefined && !SOURCE_FILE.test(diagnosed)) {
      throw new Error(`the compiler could not use ${diagnosed}: ${complaint.slice(0, 200)}`);
    }
    const [, importer, at, message] = UNRESOLVED_DIAGNOSTIC.exec(line) ?? [];
    if (importer !== undefined && at !== undefined && message !== undefined) {
      located.push({ importer: resolve(folder, importer), line: Number(at), message });
    }
  }
  if (resolving.length > 0) throw new Error(`the compiler's output stops inside a resolution`);
  return { program, roots, references, located };
}

// Applies the table to one reference from one of the package's own files.
// Every decision is made from what the compiler resolved, never from how the
// source spells it. The order is the order of what is worth saying first.
function problemWith(
  reference: Reference,
  own: Package,
  packages: readonly Package[],
): string | null {
  const named = packageNamed(reference.specifier);
  if (named === own.row.name) return `${own.row.name} imports itself by name`;
  // The name alone decides, wherever it resolves: a copy under node_modules
  // is the forbidden package all the same.
  if (named !== null && !own.row.mayDependOn.includes(named)) {
    return `imports ${mayNot(own.row, named)}`;
  }
  if (URL_SPECIFIER.test(reference.specifier)) {
    return "names a module by URL, which the compiler does not follow. Write a relative import";
  }
  // The compiler may read a declaration file of the same name in its place,
  // or nothing at all.
  if (
    PATH_SPECIFIER.test(reference.specifier) &&
    hasNoExtension(resolve(dirname(reference.importer), withoutQuery(reference.specifier)))
  ) {
    return `names ${NO_EXTENSION}`;
  }
  // The compiler does not resolve a stylesheet or an image, and a bundler
  // loads it all the same. A path says where it leads without the compiler.
  // An alias with a query, as "@db/marker?raw", names a source file without
  // its extension. No candidate is a file then, and one inside another
  // package still says where the alias leads.
  const candidates =
    reference.kind === "reached" ? [] : reference.candidates.map(withoutQuery).map(real);
  const written = PATH_SPECIFIER.test(reference.specifier)
    ? real(resolve(dirname(reference.importer), withoutQuery(reference.specifier)))
    : null;
  // A bundler loads the file a path names, also when the compiler reads a
  // declaration file beside it, as for a typed stylesheet. A source file the
  // compiler does not read has a rule of its own.
  const leavesByPath =
    written !== null &&
    isFile(written) &&
    !SOURCE_FILE.test(written) &&
    !isWithin(own.path, written);
  const led =
    reference.kind === "reached"
      ? leavesByPath
        ? written
        : reference.file
      : (written ??
        candidates.find(isFile) ??
        candidates.find((candidate) =>
          packages.some((other) => other !== own && isWithin(other.path, candidate)),
        ) ??
        null);
  // An unresolved import of anything else is the typecheck's to report.
  if (led === null) return null;
  if (isWithin(own.path, led)) return null;
  const target = packages.find((other) => isWithin(other.path, led));
  if (target !== undefined && !own.row.mayDependOn.includes(target.row.name)) {
    return `imports ${mayNot(own.row, target.row.name)}`;
  }
  const byPath = reference.kind === "reached" && reference.via === "path";
  if (byPath || PATH_SPECIFIER.test(reference.specifier)) {
    return `a path that leaves ${own.row.name}, and a package uses another only by its name`;
  }
  if (target !== undefined) {
    if (named === target.row.name) return null;
    return `reaches ${target.row.name} under another name, and a package uses another only by its name`;
  }
  return isInstalled(led) ? null : "imports a file that is outside every package";
}

function importViolations(
  facts: Facts,
  own: Package,
  packages: readonly Package[],
  root: string,
): Violation[] {
  // The compiler resolves a specifier once for every import that names it.
  const seen = new Set<string>();
  return facts.references.flatMap((reference) => {
    // A file of another package shows up here with its own imports when this
    // package imports it. Those are that package's doing, and its own run's.
    if (!isWithin(own.path, reference.importer) || isInstalled(reference.importer)) return [];
    const key = JSON.stringify(reference);
    if (seen.has(key)) return [];
    seen.add(key);
    const problem = problemWith(reference, own, packages);
    if (problem === null) return [];

    // From here on it is the report: which line to show for it.
    const { importer, specifier } = reference;
    const source = existsSync(importer) ? readFileSync(importer, "utf8").split("\n") : [];
    const reported = facts.located.find(
      (candidate) =>
        candidate.importer === importer && candidate.message.includes(`'${specifier}'`),
    );
    const quoted = ['"', "'", "`"].map((quote) => quote + specifier + quote);
    const found = source.findIndex((line) => quoted.some((text) => line.includes(text)));
    const line = reported?.line ?? (found === -1 ? null : found + 1);
    const written =
      (line === null ? undefined : source[line - 1]?.trim()) ?? JSON.stringify(specifier);
    const leadsTo = reference.kind === "reached" ? `  -> ${relative(root, reference.file)}` : "";
    return [{ file: importer, line, problem, text: written + leadsTo }];
  });
}

// A tsconfig can name a file of another package, and the compiler then reads
// it with no import: its global declarations leak in.
function tsconfigViolations(facts: Facts, own: Package, root: string): Violation[] {
  return [...facts.roots]
    .filter((file) => !isWithin(own.path, file) && !isInstalled(file))
    .map((file) => ({
      file: join(own.path, "tsconfig.json"),
      line: null,
      problem: `reads a file outside ${own.row.name}, and a package uses another only by its name`,
      text: relative(root, file),
    }));
}

// A stylesheet may import a stylesheet of its own package, by path, and one
// of a package its row allows, by name.
function stylesheetViolations(own: Package, packages: readonly Package[]): Violation[] {
  return sourceFiles(own.path, new Set(), STYLESHEET).flatMap((file) => {
    // A comment keeps its line breaks, so that a line number still holds.
    const text = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, (comment) =>
      comment.replace(/[^\n]/g, " "),
    );
    return [...text.matchAll(STYLE_IMPORT)].flatMap((match) => {
      const target = match[1] ?? match[2] ?? match[3] ?? "";
      const named = packageNamed(target);
      const led = /^\.{1,2}\//.test(target)
        ? real(resolve(dirname(file), withoutQuery(target)))
        : null;
      const reached =
        led === null ? undefined : packages.find((other) => isWithin(other.path, led));
      const forbidden = named ?? (reached === own ? null : (reached?.row.name ?? null));
      const problem =
        forbidden !== null && forbidden !== own.row.name && !own.row.mayDependOn.includes(forbidden)
          ? `imports ${mayNot(own.row, forbidden)}`
          : led !== null && !isWithin(own.path, led)
            ? `a path that leaves ${own.row.name}, and a package uses another only by its name`
            : null;
      if (problem === null) return [];
      const line = text.slice(0, match.index).split("\n").length;
      return [{ file, line, problem, text: match[0] }];
    });
  });
}

function unreadFileViolations(facts: Facts, own: Package): Violation[] {
  return sourceFiles(own.path).flatMap((file) => {
    if (COMMONJS_FILE.test(file)) {
      return [
        {
          file,
          line: null,
          problem: "a CommonJS file, where the compiler does not follow a require",
          text: "write it as an ES module in a .ts file",
        },
      ];
    }
    if (facts.program.has(file)) return [];
    // A JavaScript file is read only when the tsconfig also sets allowJs.
    const javascript = /\.(?:js|jsx|mjs)$/.test(file);
    const how = javascript ? `set "allowJs" and add it to "include"` : `add it to "include"`;
    return [
      {
        file,
        line: null,
        problem: "the compiler does not read this file, so its imports cannot be checked",
        text: `${how} in ${own.folder}/tsconfig.json, or remove it`,
      },
    ];
  });
}

async function packageViolations(
  root: string,
  folder: string,
  packages: readonly Package[],
  compiler: string,
): Promise<Violation[]> {
  const manifestFile = join(root, folder, "package.json");
  const own = packages.find((candidate) => candidate.folder === folder);
  if (own === undefined) {
    return [
      {
        file: manifestFile,
        line: null,
        problem: `${folder} is not in the table of packages`,
        text: "add its row to DIRECTION in scripts/check-dependency-direction.ts, with a decision entry",
      },
    ];
  }
  const declared = [...manifestViolations(manifestFile, own.row), ...nestedManifestViolations(own)];
  if (!existsSync(join(own.path, "tsconfig.json"))) {
    return [
      ...declared,
      {
        file: manifestFile,
        line: null,
        problem: `${folder} has no tsconfig.json, so the compiler cannot say what its files import`,
        text: `add ${folder}/tsconfig.json`,
      },
    ];
  }
  const facts = factsFrom(await compile(compiler, own.path), own.path);
  return [
    ...declared,
    ...importViolations(facts, own, packages, root),
    ...tsconfigViolations(facts, own, root),
    ...unreadFileViolations(facts, own),
    ...stylesheetViolations(own, packages),
  ];
}

const repoRoot = join(import.meta.dirname, "..");
const args = process.argv.slice(2);
if (args.length > 1) badInvocation("it takes one folder at most");
const given = resolve(args[0] ?? repoRoot);
if (!isFolder(given)) badInvocation(`no such directory: ${given}`);
// The compiler prints the real path of a file it reaches through a link.
const root = realpathSync(given);
const folders = workspaceFolders(root);
if (folders.length === 0) badInvocation(`no package under packages/ or apps/ in ${root}`);
// The repo's own compiler, also for a fixture root, which has none.
const compiler = join(repoRoot, "node_modules", ".bin", "tsc");
if (!existsSync(compiler)) provesNothing(`no compiler at ${compiler}. Run pnpm install first`);

const packages = folders.flatMap((folder): Package[] => {
  const row = DIRECTION.get(folder);
  return row === undefined ? [] : [{ folder, path: join(root, folder), row }];
});

let violations: Violation[];
try {
  const perPackage = await Promise.all(
    folders.map((folder) => packageViolations(root, folder, packages, compiler)),
  );
  violations = perPackage.flat();
} catch (error) {
  // An unreadable package or a broken compiler run is not a rejection.
  provesNothing(`${shown(root)}: ${error instanceof Error ? error.message : String(error)}`);
}

if (violations.length > 0) {
  for (const { file, line, problem, text } of violations) {
    const where = shown(file) + (line === null ? "" : `:${line}`);
    console.error(`  ${where}: ${problem}\n      ${text}`);
  }
  console.error(`\ndependency-direction: FAILED for ${shown(root)}`);
  console.error(
    "This is boundary 12 in docs/ARCHITECTURE.md, decided in D36 in docs/DECISIONS.md. Do not add an exception here.",
  );
  console.error(
    "Fix each line above as it says. Where one names a package, move the code to the package that may import what it needs, or pass it in.",
  );
  process.exit(1);
}
console.log(`dependency-direction: clean (${shown(root)}, ${folders.length} packages)`);
