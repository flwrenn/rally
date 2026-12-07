// Enforces docs/ARCHITECTURE.md boundary 12 (decision D36): dependencies point
// at the engine. DIRECTION below is the only place the direction is written.
//
// TypeScript 7 ships no JavaScript API to parse with, so this matches text. It
// is built to fail closed: a comment beside code can cause a false report, and
// can hide an import only through a quote inside it, and an import or require
// passes only when its target is one plain string. Two things are skipped: a comment that fills whole
// lines, and a keyword inside a string that opens and closes on its line.
// docs/ARCHITECTURE.md boundary 12 says what a text matcher cannot see.
//
// usage: node scripts/check-dependency-direction.ts [ROOT]   (default: the repo root)
// exit:  0 clean, 1 violations found, 2 bad invocation.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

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
// The folders .gitignore keeps out of the repo. Nothing else is skipped, so a
// source folder cannot hide behind a name that only looks like build output.
const SKIPPED_FOLDERS = new Set(["node_modules", ".next", "coverage"]);

const WORKSPACE_NAME = /@rally\/[\w.-]+/g;
// A keyword counts only when it is not part of a longer name or a member
// access. A spread, `...require("x")`, is not a member access.
// `module.require` is the one member access that loads a module.
const KEYWORD =
  /(?:(?<![\w$#])(?<!(?<!\.)\.)(?:from|import|require)|(?<=(?<![\w$#.])module\s*\.\s*)require)(?![\w$])/g;
// A comment may sit between the keyword and what follows it. Neither kind of
// comment can stretch past its own end, so the gap never swallows code.
const GAP = String.raw`(?:\s|/\*(?:(?!\*/)[\s\S])*\*/|//[^\n]*\n)*`;
// Both patterns are tried at one keyword at a time ("y"). Every keyword in the
// file is read on its own, so text that only looks like an import, inside a
// string for example, cannot use up a real import that follows it.
// A specifier that a line continuation carries to the next line leaves the
// target unread and is reported. A quote that follows the keyword with no
// string after it is the end of a string such as "from", and is not an import.
const STATIC = new RegExp(String.raw`(?:from|import)${GAP}(["'])(?:(.*?)\1|.*\\(?=\n|$))`, "y");
// The target is one whole string and nothing else. An expression after the
// string, such as "../" + name, leaves the target unread and is reported.
const CALL = new RegExp(
  String.raw`(?:import|require)${GAP}\(${GAP}(?:(["'\`])((?:(?!\1).)*)\1${GAP}[,)])?`,
  "y",
);
// What follows the "(" of a declaration and never of a call: nothing, or a
// name and its type.
const PARAMETERS = /^(?:\)|[A-Za-z_$][\w$]*\??\s*:)/;
// A range that names a folder instead of a package, such as link:../ingest
// or a bare ../ingest, which pnpm links the same way.
const LOCAL_PATH_RANGE = /^(?:link|file|portal):|^(?:workspace:)?(?:\.{0,2}|~)\//;

type Violation = {
  readonly file: string;
  readonly line: number | null;
  readonly problem: string;
  readonly text: string;
};
type Specifier = { readonly line: number; readonly value: string | null; readonly text: string };

function badInvocation(message: string): never {
  console.error(`usage: check-dependency-direction.ts [ROOT] (${message})`);
  process.exit(2);
}

function isFolder(path: string): boolean {
  return existsSync(path) && statSync(path).isDirectory();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

function sourceFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) return SKIPPED_FOLDERS.has(entry.name) ? [] : sourceFiles(path);
      return entry.isFile() && SOURCE_FILE.test(entry.name) ? [path] : [];
    });
}

// Lines are blanked, never deleted, so reported line numbers match the file.
// Text after the end of a block comment is kept, because it can be code.
function blankWholeLineComments(source: string): string {
  let insideBlock = false;
  return source
    .split("\n")
    .map((line) => {
      const opensBlock = !insideBlock && line.trimStart().startsWith("/*");
      if (!insideBlock && !opensBlock) return line.trimStart().startsWith("//") ? "" : line;
      const end = line.indexOf("*/", opensBlock ? line.indexOf("/*") + 2 : 0);
      insideBlock = end === -1;
      return insideBlock ? "" : line.slice(end + 2);
    })
    .join("\n");
}

// JavaScript ends a line at more than a line feed, and reads a Unicode escape
// in a name as the letter it spells. Both are undone first, so that a comment
// ends where the language ends it and an escaped letter inside `require` is
// read as that letter. Only an escape that spells a letter, a digit or "_" is
// undone. Any other one, such as an escaped quote or dollar sign, stays as
// written, so it cannot open or close a string or a template expression that
// the source does not open or close.
function asWritten(source: string): string {
  return source
    .replace(/\r\n?|[\u2028\u2029]/g, "\n")
    .replace(/\\u(?:\{([0-9a-fA-F]{1,6})\}|([0-9a-fA-F]{4}))/g, (written, braced, plain) => {
      const point = Number.parseInt(braced ?? plain, 16);
      if (point > 0x10ffff) return written;
      const spelled = String.fromCodePoint(point);
      return /[A-Za-z0-9_]/.test(spelled) ? spelled : written;
    });
}

const ESCAPE = "\\";

// Whether a column of a line sits inside a string that opens and closes on
// that line: a quoted string, or the text of a template. A keyword there is
// text, not code. The expression of a template, between its opening brace and
// the matching closing brace, is code again. The answer is "no" wherever it is
// unsure, so that a keyword is read as code: when the string does not close on
// the line, after a line comment starts, and in a block comment that does not
// close on the line. A quote that closes nothing on its line is not trusted,
// because it may be the end of a template that began on an earlier line, or
// no quote at all, as in a regular expression.
function insideString(line: string, column: number): boolean {
  let quote: string | null = null;
  // One entry per open template: -1 in its text, else the depth of braces
  // opened inside its expression.
  const templates: number[] = [];
  // Set once the column is reached inside a string: how many templates were
  // open there, or null for a quoted string. The string has to close.
  let open: { templates: number | null } | undefined;
  for (let i = 0; i < line.length; i++) {
    if (open === undefined && i >= column) {
      if (quote !== null) open = { templates: null };
      else if (templates.at(-1) === -1) open = { templates: templates.length };
      else return false;
    }
    const char = line[i];
    const depth = templates.at(-1);
    if (quote !== null) {
      if (char === ESCAPE) i++;
      else if (char === quote) quote = null;
    } else if (depth === -1) {
      if (char === ESCAPE) i++;
      else if (char === "`") templates.pop();
      else if (char === "$" && line[i + 1] === "{") {
        templates[templates.length - 1] = 0;
        i++;
      }
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === "`") {
      templates.push(-1);
    } else if (char === "{" && depth !== undefined) {
      templates[templates.length - 1] = depth + 1;
    } else if (char === "}" && depth !== undefined) {
      templates[templates.length - 1] = depth - 1;
    } else if (char === "/" && line[i + 1] === "/") {
      return false;
    } else if (char === "/" && line[i + 1] === "*") {
      const end = line.indexOf("*/", i + 2);
      if (end === -1) return false;
      i = end + 1;
    }
    if (open !== undefined) {
      if (open.templates === null ? quote === null : templates.length < open.templates) return true;
    }
  }
  return false;
}

function specifiersIn(source: string): Specifier[] {
  const text = asWritten(source);
  const code = blankWholeLineComments(text);
  const lines = text.split("\n");
  const codeLines = code.split("\n");
  const at = (pattern: RegExp, index: number) => {
    pattern.lastIndex = index;
    return pattern.exec(code);
  };
  return [...code.matchAll(KEYWORD)].flatMap(({ index }) => {
    const lineStart = code.lastIndexOf("\n", index - 1) + 1;
    const line = code.slice(0, lineStart).split("\n").length;
    if (insideString(codeLines[line - 1] ?? "", index - lineStart)) return [];
    const match = at(STATIC, index) ?? at(CALL, index);
    if (match === null) return [];
    const target = match[2];
    // A parameter list is not a call: `import(text: string)` declares a method.
    if (target === undefined && PARAMETERS.test(code.slice(index + match[0].length))) return [];
    // An escape or a percent-encoding can spell a path the text does not show,
    // and a template can compute one.
    const plain = target !== undefined && !/[\\%]|\$\{/.test(target);
    return [{ line, value: plain ? target : null, text: lines[line - 1]?.trim() ?? match[0] }];
  });
}

function packageOf(specifier: string): string {
  return specifier.split("/").slice(0, 2).join("/");
}

function mayNot(row: Row, target: string): string {
  const allowed = row.mayDependOn.length > 0 ? row.mayDependOn.join(", ") : "nothing";
  return `${target}, which ${row.name} may not depend on (it may depend on: ${allowed})`;
}

function manifestViolations(file: string, row: Row): Violation[] {
  const text = readFileSync(file, "utf8");
  const manifest: unknown = JSON.parse(text);
  if (!isRecord(manifest)) throw new Error("it is not a JSON object");
  const lines = text.split("\n");
  const violations: Violation[] = [];

  if (manifest.name !== row.name) {
    const line = lines.findIndex((candidate) => /^\s*"name"\s*:/.test(candidate));
    violations.push({
      file,
      line: line === -1 ? null : line + 1,
      problem: `the package in this folder must be named ${row.name}`,
      text: `"name": ${JSON.stringify(manifest.name)}`,
    });
  }

  for (const field of DEPENDENCY_FIELDS) {
    const declared = manifest[field];
    if (!isRecord(declared)) continue;
    for (const [key, range] of Object.entries(declared)) {
      if (LOCAL_PATH_RANGE.test(String(range))) {
        const line = lines.findIndex((candidate) => candidate.includes(`${JSON.stringify(key)}:`));
        violations.push({
          file,
          line: line === -1 ? null : line + 1,
          problem: `${field} declares a folder, which cannot be checked against the table`,
          text: `${JSON.stringify(key)}: ${JSON.stringify(range)}`,
        });
        continue;
      }
      // The range is read too, because an alias names its target there:
      // "store": "workspace:@rally/db@*".
      const targets = `${key} ${String(range)}`.match(WORKSPACE_NAME) ?? [];
      for (const target of new Set(targets)) {
        if (row.mayDependOn.includes(target)) continue;
        const line = lines.findIndex((candidate) => candidate.includes(`${JSON.stringify(key)}:`));
        violations.push({
          file,
          line: line === -1 ? null : line + 1,
          problem: `${field} declares ${mayNot(row, target)}`,
          text: `${JSON.stringify(key)}: ${JSON.stringify(range)}`,
        });
      }
    }
  }
  return violations;
}

function sourceViolations(file: string, packageFolder: string, row: Row): Violation[] {
  const violations: Violation[] = [];
  for (const { line, value, text } of specifiersIn(readFileSync(file, "utf8"))) {
    const report = (problem: string) => violations.push({ file, line, problem, text });

    if (value === null) {
      report("an import or require of anything but a plain string, which cannot be checked");
    } else if (value.startsWith("@rally/")) {
      const target = packageOf(value);
      if (!row.mayDependOn.includes(target)) report(`imports ${mayNot(row, target)}`);
    } else if (/^\.\.?(?:\/|$)/.test(value)) {
      const target = resolve(dirname(file), value);
      if (target !== packageFolder && !target.startsWith(packageFolder + sep)) {
        report(`a relative import that leaves ${row.name}`);
      }
    }
  }
  return violations;
}

function packageViolations(root: string, folder: string): Violation[] {
  const packageFolder = join(root, folder);
  const manifestFile = join(packageFolder, "package.json");
  const row = DIRECTION.get(folder);
  if (row === undefined) {
    return [
      {
        file: manifestFile,
        line: null,
        problem: `${folder} is not in the table of packages`,
        text: "add its row to DIRECTION in scripts/check-dependency-direction.ts, with a decision entry",
      },
    ];
  }
  return [
    ...manifestViolations(manifestFile, row),
    ...sourceFiles(packageFolder).flatMap((file) => sourceViolations(file, packageFolder, row)),
  ];
}

const args = process.argv.slice(2);
if (args.length > 1) badInvocation("it takes one folder at most");
const root = resolve(args[0] ?? join(import.meta.dirname, ".."));
if (!isFolder(root)) badInvocation(`no such directory: ${root}`);
const folders = workspaceFolders(root);
if (folders.length === 0) badInvocation(`no package under packages/ or apps/ in ${root}`);

let violations: Violation[];
try {
  violations = folders.flatMap((folder) => packageViolations(root, folder));
} catch (error) {
  // An unreadable package proves nothing either way, so it is not a rejection.
  badInvocation(`cannot read a package in ${root}: ${String(error)}`);
}

const shown = relative(process.cwd(), root) || ".";
if (violations.length > 0) {
  for (const { file, line, problem, text } of violations) {
    const where = relative(process.cwd(), file) + (line === null ? "" : `:${line}`);
    console.error(`  ${where}: ${problem}\n      ${text}`);
  }
  console.error(`\ndependency-direction: FAILED for ${shown}`);
  console.error(
    "This is boundary 12 in docs/ARCHITECTURE.md, decided in D36 in docs/DECISIONS.md. Do not add an exception here.",
  );
  console.error("Move the code to the package that may import what it needs, or pass it in.");
  process.exit(1);
}
console.log(`dependency-direction: clean (${shown}, ${folders.length} packages)`);
